// RUNTUH — boot + loop utama + state game.
// Mode BANGUN: dunia diam, pemain memasang bagian. Mode UJI: simulasi
// berjalan (fixed 1/60 s), alat uji aktif, misi dinilai tiap frame.
// ?shot=cover|build|test|result menata adegan deterministik lalu
// melukisnya dan menandai window.__shotReady untuk driver screenshot.
import { createWorld, stepWorld, structureHeight, worldSettled } from './physics.js';
import { MATERIALS, totalCost } from './parts.js';
import { ROOMS, roomById, buildEnemyTower } from './rooms.js';
import { MISSIONS, missionById, missionScore } from './missions.js';
import { startQuake, spawnWreckingBall, startWind, spawnTruck, updateTruck, detonateBomb, spawnCatapultBall, targetHit } from './tools.js';
import { createRenderer, drawGame } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const BUDGET = 1000;
const BEST_KEY = 'runtuh-best';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1;

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const statusSr = document.getElementById('status-sr');
const bannerEl = document.getElementById('banner');
const toastEl = document.getElementById('toast');

const audio = createAudio();

/** Satu state untuk seluruh game (juga dibaca renderer + shots). */
export function createState(roomId) {
  const room = roomById(roomId);
  const world = createWorld(room);
  if (room.enemyTower) buildEnemyTower(world, room.enemyTower);
  return {
    world, room, roomId: room.id,
    missionId: null, mission: null, missionName: 'Sandbox Bebas',
    mode: 'build', buildTool: 'beam', material: 'kayu', testTool: null,
    score: 0, cost: 0, budget: BUDGET,
    camera: { x: 0, y: 0, zoom: 1 },
    snap: true, showGrid: true,
    quake: null, wind: null, ball: null, truck: null,
    bombs: [], particles: [], catapultBall: null,
    drag: null, testElapsed: 0, testActive: false, missionResult: null,
    undoStack: [], redoStack: [],
    status: 'Siap. Pilih material, lalu seret di kanvas untuk membangun.',
    sfx(name, mag) { audio.play(name, mag); },
  };
}

const state = createState('lapangan');
const renderer = createRenderer(canvas);

function announce(msg) {
  state.status = msg;
  statusEl.textContent = msg;
  statusSr.textContent = msg;
}

function showToast(msg, ms) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  window.clearTimeout(showToast._t);
  showToast._t = window.setTimeout(() => toastEl.classList.add('hidden'), ms || 2600);
}

function showBanner(html, fail) {
  bannerEl.innerHTML = html;
  bannerEl.classList.toggle('fail', !!fail);
  bannerEl.classList.remove('hidden');
}

function hideBanner() { bannerEl.classList.add('hidden'); }

/** Snapshot dunia untuk undo/redo (JSON — kecil, dunia < 300 titik). */
function snapshot(world) {
  return JSON.stringify({
    points: world.points, constraints: world.constraints,
    circles: world.circles, parts: world.parts,
    breaks: world.breaks, time: world.time,
  });
}

function restore(world, snap) {
  const s = JSON.parse(snap);
  world.points = s.points;
  world.constraints = s.constraints;
  world.circles = s.circles;
  world.parts = s.parts;
  world.breaks = s.breaks;
  world.time = s.time;
  world.impacts = [];
}

state.pushUndo = function pushUndo() {
  state.undoStack.push(snapshot(state.world));
  if (state.undoStack.length > 60) state.undoStack.shift();
  state.redoStack.length = 0;
};
state.undo = function undo() {
  if (state.undoStack.length === 0) return;
  state.redoStack.push(snapshot(state.world));
  restore(state.world, state.undoStack.pop());
  refreshCost();
  announce('Urungkan (undo).');
};
state.redo = function redo() {
  if (state.redoStack.length === 0) return;
  state.undoStack.push(snapshot(state.world));
  restore(state.world, state.redoStack.pop());
  refreshCost();
  announce('Ulangi (redo).');
};
state.afterBuild = function afterBuild(msg) {
  refreshCost();
  audio.play('place', 0.5);
  announce(msg);
  if (state.cost > state.budget) showToast(`Anggaran lewat! Biaya Rp ${state.cost} dari Rp ${state.budget}.`, 3000);
};

function refreshCost() {
  state.cost = totalCost(state.world);
  updateHud();
}

state.setMaterial = function setMaterial(id) {
  state.material = id;
  document.querySelectorAll('#material-list .tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.mat === id));
  const hint = document.getElementById('material-hint');
  if (hint) hint.textContent = MATERIALS[id].hint;
  announce(`${MATERIALS[id].name} dipilih. ${MATERIALS[id].hint}`);
  audio.play('click', 0.4);
};

state.setMode = function setMode(mode) {
  if (mode === state.mode) return;
  if (mode === 'test') startTest();
  else stopTest();
};

state.toggleMode = function toggleMode() {
  state.setMode(state.mode === 'build' ? 'test' : 'build');
};

state.toggleSound = function toggleSound() {
  const on = audio.toggle();
  document.getElementById('btn-sound').textContent = on ? '♪ SUARA' : '♪ BISU';
  announce(on ? 'Suara hidup.' : 'Suara mati.');
};

state.resetRoom = function resetRoom(roomId) {
  const keepScore = state.score;
  const next = createState(roomId || state.roomId);
  Object.assign(state, next);
  state.score = keepScore;
  hideBanner();
  buildToolbar();
  selectMission(state.room.missions[0] || null);
  refreshCost();
  announce(`Room ${state.room.name}: ${state.room.desc}`);
};

// ---- misi ----
function selectMission(id) {
  state.missionId = id;
  state.mission = id ? missionById(id) : null;
  state.missionName = state.mission ? state.mission.name : 'Sandbox Bebas';
  document.querySelectorAll('#mission-list .tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.mission === id));
  const desc = document.getElementById('mission-desc');
  if (desc) desc.textContent = state.mission ? state.mission.desc : 'Bebas membangun tanpa target — coba runtuhkan apa pun!';
  hideBanner();
  updateHud();
  if (state.mission) announce(`Misi: ${state.mission.name}. ${state.mission.target}`);
}

function missionContext() {
  const world = state.world;
  const beams = world.parts.filter((p) => p.kind === 'beam').length;
  let enemyHeight = 0;
  if (state.room.enemyTower) {
    let top = Infinity;
    for (const p of world.points) {
      if (!p.pinned && p.x > 950) top = Math.min(top, p.y);
    }
    enemyHeight = top === Infinity ? 0 : Math.max(0, (620 - top) / 40);
  }
  const weight = world.parts.find((p) => p.kind === 'weight');
  let weightHung = false;
  if (weight) {
    const p = world.points[weight.p];
    const tied = world.constraints.some((c) => !c.broken && (c.a === weight.p || c.b === weight.p));
    weightHung = !!p && p.y < 600 && tied;
  }
  return {
    height: structureHeight(world),
    beams,
    broken: world.breaks - (state.breaksAtTest || 0),
    cost: state.cost,
    elapsed: state.testElapsed,
    truckDone: !!(state.truck && state.truck.done),
    targetHit: targetHit(state),
    enemyHeight,
    weightHung,
  };
}

function startTest() {
  state.mode = 'test';
  state.testElapsed = 0;
  state.testActive = true;
  state.missionResult = null;
  state.breaksAtTest = state.world.breaks;
  hideBanner();
  audio.unlock();
  const m = state.mission;
  if (m) {
    if (m.test === 'quake') startQuake(state, Number(document.getElementById('quake-power').value || 5));
    else if (m.test === 'truck') spawnTruck(state);
    else if (m.test === 'wreck') spawnWreckingBall(state);
    announce(`UJI dimulai — ${m.name}: ${m.target}`);
  } else {
    announce('Mode UJI — simulasi berjalan. Klik untuk bom, seret bola/bagian.');
  }
  updateHud();
}

function stopTest() {
  state.mode = 'build';
  state.testActive = false;
  state.quake = null;
  state.wind = null;
  hideBanner();
  announce('Mode BANGUN — perbaiki strukturmu, lalu uji lagi.');
  updateHud();
}

function finishMission(result, note) {
  if (!state.mission || state.missionResult) return;
  const ctx = missionContext();
  if (result === 'pass') {
    const { score, stars } = missionScore(state.mission, ctx);
    state.score += score;
    state.missionResult = 'pass';
    state.testActive = false;
    audio.play('pass', 0.8);
    showBanner(`<h3>★ LULUS! ★</h3><div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div><p>${note}</p><p><b>+${score} poin</b> — total skor ${state.score}</p><p>${state.mission.name}</p>`, false);
    announce(`LULUS! ${note} +${score} poin.`);
  } else {
    state.missionResult = 'fail';
    state.testActive = false;
    audio.play('fail', 0.7);
    showBanner(`<h3>GAGAL</h3><p>${note}</p><p>Coba lagi: tekan BANGUN, perbaiki, lalu UJI.</p>`, true);
    announce(`Gagal: ${note}`);
  }
  updateHud();
}

// ---- toolbar (DOM) ----
function buildToolbar() {
  const roomList = document.getElementById('room-list');
  roomList.innerHTML = '';
  for (const r of ROOMS) {
    const b = document.createElement('button');
    b.className = 'tool-btn' + (r.id === state.roomId ? ' active' : '');
    b.textContent = r.name;
    b.addEventListener('click', () => { state.resetRoom(r.id); });
    roomList.appendChild(b);
  }
  const matList = document.getElementById('material-list');
  matList.innerHTML = '';
  for (const id of ['kayu', 'baja', 'beton', 'tali']) {
    const m = MATERIALS[id];
    const b = document.createElement('button');
    b.className = 'tool-btn' + (id === state.material ? ' active' : '');
    b.dataset.mat = id;
    b.textContent = `${m.name} — Rp ${m.cost}`;
    b.addEventListener('click', () => state.setMaterial(id));
    matList.appendChild(b);
  }
  const misList = document.getElementById('mission-list');
  misList.innerHTML = '';
  const free = document.createElement('button');
  free.className = 'tool-btn' + (!state.missionId ? ' active' : '');
  free.dataset.mission = '';
  free.textContent = 'Sandbox Bebas';
  free.addEventListener('click', () => selectMission(null));
  misList.appendChild(free);
  for (const id of state.room.missions) {
    const m = missionById(id);
    if (!m) continue;
    const b = document.createElement('button');
    b.className = 'tool-btn' + (id === state.missionId ? ' active' : '');
    b.dataset.mission = id;
    b.textContent = `${m.name} (+${m.reward})`;
    b.addEventListener('click', () => selectMission(id));
    misList.appendChild(b);
  }
  document.querySelectorAll('[data-build]').forEach((b) => {
    b.classList.toggle('active', b.dataset.build === state.buildTool);
    b.addEventListener('click', () => {
      state.buildTool = b.dataset.build;
      document.querySelectorAll('[data-build]').forEach((x) => x.classList.toggle('active', x === b));
      announce(`Alat: ${b.textContent.trim()}.`);
      audio.play('click', 0.4);
    });
  });
}

function updateHud() {
  document.getElementById('hud-score').textContent = state.score;
  document.getElementById('hud-budget').textContent = `Rp ${state.budget - state.cost > 0 ? state.budget - state.cost : 0} sisa`;
  document.getElementById('hud-mission').textContent = state.missionName;
  const t = state.testActive ? state.testElapsed : 0;
  document.getElementById('hud-time').textContent = state.testActive
    ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
    : '--:--';
}

// ---- tombol atas + alat uji ----
document.getElementById('btn-play').addEventListener('click', () => state.setMode('test'));
document.getElementById('btn-build').addEventListener('click', () => state.setMode('build'));
document.getElementById('btn-reset').addEventListener('click', () => state.resetRoom());
document.getElementById('btn-sound').addEventListener('click', () => state.toggleSound());
document.getElementById('chk-snap').addEventListener('change', (e) => { state.snap = e.target.checked; });
document.getElementById('chk-grid').addEventListener('change', (e) => { state.showGrid = e.target.checked; });
document.getElementById('quake-power').addEventListener('input', (e) => {
  document.getElementById('quake-val').textContent = e.target.value;
});
document.getElementById('test-quake').addEventListener('click', () => {
  if (state.mode !== 'test') state.setMode('test');
  startQuake(state, Number(document.getElementById('quake-power').value || 5));
});
document.getElementById('test-ball').addEventListener('click', () => {
  if (state.mode !== 'test') state.setMode('test');
  spawnWreckingBall(state);
});
document.getElementById('test-wind').addEventListener('click', () => {
  if (state.mode !== 'test') state.setMode('test');
  startWind(state, 1, 500);
});
document.getElementById('test-truck').addEventListener('click', () => {
  if (state.mode !== 'test') state.setMode('test');
  spawnTruck(state);
});
document.getElementById('test-bomb').addEventListener('click', () => {
  if (state.mode !== 'test') state.setMode('test');
  state.testTool = 'bomb';
  announce('Alat BOM aktif — klik di kanvas untuk meledakkan.');
  showToast('BOM aktif: klik di kanvas.', 2000);
});

// ---- loop ----
function stepTest(dt) {
  state.testElapsed += dt;
  const wind = state.wind ? state.wind.dir * state.wind.power : 0;
  const quake = state.quake ? state.quake.power * 0.6 : 0;
  stepWorld(state.world, dt, { wind, quake });
  if (state.quake) {
    state.quake.t += dt;
    if (state.quake.t > state.quake.duration) state.quake = null;
  }
  if (state.wind) {
    state.wind.t += dt;
    if (state.wind.t > state.wind.duration) state.wind = null;
  }
  if (state.truck) updateTruck(state, dt);
  // Partikel + suara dari benturan dan batang putus.
  for (const imp of state.world.impacts) {
    if (imp.mag > 0.25) {
      audio.play('break', imp.mag);
      for (let i = 0; i < 5; i += 1) {
        state.particles.push({
          x: imp.x + (Math.random() - 0.5) * 20, y: imp.y + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 120,
          t: 0, life: 0.9, color: '#8a6d4b',
        });
      }
    }
  }
  state.world.impacts.length = 0;
  for (const pt of state.particles) {
    pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 500 * dt;
  }
  state.particles = state.particles.filter((p) => p.t < p.life);
  for (const b of state.bombs) b.t += dt * 1.4;
  state.bombs = state.bombs.filter((b) => b.t < 1);
  // Misi: nilai tiap frame saat uji aktif.
  if (state.mission && state.testActive) {
    const ctx = missionContext();
    const res = state.mission.check(state.world, ctx);
    if (res.status === 'pass') finishMission('pass', res.note);
    else if (res.status === 'fail') finishMission('fail', res.note);
    else if (state.testElapsed > state.mission.duration + 8) {
      finishMission('fail', 'Waktu habis — misi tidak selesai.');
    }
  }
  updateHud();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - frame._last) / 1000 || 0, MAX_FRAME);
  frame._last = now;
  if (state.mode === 'test') {
    let acc = (frame._acc || 0) + dt;
    while (acc >= STEP) { stepTest(STEP); acc -= STEP; }
    frame._acc = acc;
  }
  drawGame(renderer, state);
}
frame._last = performance.now();

// ---- boot ----
buildToolbar();
selectMission(state.room.missions[0]);
refreshCost();
createInput(canvas, state);
window.__runtuh = state; // untuk driver tes: window.__runtuh

if (shotName) {
  stageShot(state, shotName, { showBanner, announce, updateHud });
  updateHud(); // HUD DOM harus ikut skor/angka adegan (bukan "Skor 0")
  drawGame(renderer, state);
  requestAnimationFrame(() => {
    drawGame(renderer, state);
    window.__shotReady = true;
  });
} else {
  announce('RUNTUH siap. Pilih material, seret di kanvas untuk membangun, lalu tekan UJI.');
  requestAnimationFrame(frame);
}
