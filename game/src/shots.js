// RUNTUH — adegan screenshot (?shot=cover|build|test|result).
// Setiap adegan membangun struktur sungguhan dengan API build yang sama
// seperti pemain, lalu memajukan fisika nyata sejumlah langkah tetap —
// jadi frame-nya adalah apa yang benar-benar dimainkan game, bukan mockup.
import { stepWorld } from './physics.js';
import { addBeam, addBox } from './parts.js';
import { missionById } from './missions.js';
import { startQuake, spawnTruck, updateTruck } from './tools.js';

const STEP = 1 / 60;

/** Menara kisi: dua kolom + diagonal, tinggi `floors` lantai @52px. */
export function buildTower(world, cx, baseY, floors, mats) {
  const w = 90;
  const fh = 52;
  let prevTopL = null;
  let prevTopR = null;
  for (let f = 0; f < floors; f += 1) {
    const y0 = baseY - f * fh;
    const y1 = baseY - (f + 1) * fh;
    const mat = mats[f % mats.length];
    addBeam(world, cx - w / 2, y0, cx - w / 2, y1, mat, false);
    addBeam(world, cx + w / 2, y0, cx + w / 2, y1, mat, false);
    addBeam(world, cx - w / 2, y1, cx + w / 2, y1, mat, false);
    addBeam(world, cx - w / 2, y0, cx + w / 2, y1, 'kayu', false);
    if (f > 0 && prevTopL !== null) {
      addBeam(world, cx - w / 2, y0, cx + w / 2, y0, mat, false);
    }
    prevTopL = [cx - w / 2, y1];
    prevTopR = [cx + w / 2, y1];
  }
  return { topL: prevTopL, topR: prevTopR };
}

/** Jembatan penuh di atas jurang 460–820: dek + truss DI BAWAH dek.
 * Truss di bawah supaya jalan di atas dek bersih untuk truk (diagonal yang
 * naik ke atas dek akan menjepit roda). Chord bawah apex-ke-apex.
 * Apex di y=666 — 34px di atas lantai jurang (700). */
export function buildBridge(world) {
  const deckY = 620;
  const apexY = 666;
  const x0 = 420;
  const x1 = 860;
  for (let x = x0; x < x1; x += 44) {
    addBeam(world, x, deckY, x + 44, deckY, 'baja', false);
    addBeam(world, x, deckY, x + 22, apexY, 'baja', false);
    addBeam(world, x + 44, deckY, x + 22, apexY, 'baja', false);
    // Chord bawah apex-ke-apex (bukan ke titik menggantung).
    if (x + 66 <= x1) addBeam(world, x + 22, apexY, x + 66, apexY, 'baja', false);
  }
  // Penopang miring dari tepi jurang ke apex bawah.
  addBeam(world, 460, 620, 520, 666, 'beton', false);
  addBeam(world, 820, 620, 750, 666, 'beton', false);
}

/** Jembatan setengah jadi: dek kiri + rangka segitiga di bawah, ujung menggantung. */
export function buildHalfBridge(world) {
  const deckY = 620;
  const apexY = 666;
  for (let x = 420; x < 620; x += 44) {
    addBeam(world, x, deckY, x + 44, deckY, 'baja', false);
    addBeam(world, x, deckY, x + 22, apexY, 'baja', false);
    addBeam(world, x + 44, deckY, x + 22, apexY, 'baja', false);
    if (x + 66 <= 620) addBeam(world, x + 22, apexY, x + 66, apexY, 'baja', false);
  }
  addBeam(world, 460, 620, 520, 666, 'beton', false);
  addBox(world, 300, 590, 60, 'beton');
}

function setMission(state, id) {
  state.missionId = id;
  state.mission = id ? missionById(id) : null;
  state.missionName = state.mission ? state.mission.name : 'Sandbox Bebas';
}

function stepN(state, seconds, opts) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i += 1) stepWorld(state.world, STEP, opts || {});
}

/** Tata adegan `name` pada state; dipanggil sekali sebelum melukis. */
export function stageShot(state, name, hooks) {
  const showBanner = hooks && hooks.showBanner ? hooks.showBanner : () => {};
  if (name === 'build') {
    state.resetRoom('jembatan');
    setMission(state, null);
    state.mode = 'build';
    state.material = 'baja';
    state.buildTool = 'beam';
    // Rapat ke jembatan: rangka + jurang memenuhi frame (dulu zoom 1.3,
    // jembatan cuma ~120px di dasar frame). Tanah jurang (700) di dasar stage.
    state.camera = { x: 296, y: 374, zoom: 2.2 };
    buildHalfBridge(state.world);
    // Pratinjau batang yang sedang diseret pemain (garis putus-putus kuning):
    // diagonal berikutnya ke apex bawah.
    state.drag = { x1: 620, y1: 620, x2: 664, y2: 666, active: true };
    state.score = 0;
    state.cost = 0;
    return;
  }
  if (name === 'test') {
    state.resetRoom('jembatan');
    setMission(state, 'jembatan-truk');
    state.mode = 'test';
    // Rapat ke truk + jembatan (dulu tanpa kamera: truk cuma ~100px).
    // Lantai jurang (700) di dasar stage; label JURANG di bawah truss.
    state.camera = { x: 375, y: 405, zoom: 2.4 };
    buildBridge(state.world);
    spawnTruck(state);
    // Truk maju sampai TENGAH jurang (x ~700) — momen paling dramatis,
    // bukan setelah selesai menyeberang.
    for (let i = 0; i < Math.round(14 / STEP); i += 1) {
      stepWorld(state.world, STEP, {});
      updateTruck(state, STEP);
      const front = state.world.points[state.truck.wheels[1]];
      if ((state.truck && state.truck.done) || (front && front.x > 700)) break;
    }
    state.score = 450;
    return;
  }
  if (name === 'result') {
    state.resetRoom('lapangan');
    setMission(state, 'menara-gempa');
    state.mode = 'test';
    // Rapat ke dua menara berdiri (dulu tanpa kamera: menara ~220px).
    // Tanah (620) di dasar stage; puncak menara 8 lantai di bawah HUD.
    state.camera = { x: 190, y: 120, zoom: 1.4 };
    buildTower(state.world, 640, 620, 8, ['baja', 'beton']);
    buildTower(state.world, 380, 620, 5, ['kayu', 'baja']);
    addBox(state.world, 950, 590, 60, 'beton');
    stepN(state, 1.2, {});
    state.score = 2100;
    state.testElapsed = 10;
    showBanner('<h3>★ LULUS! ★</h3><div class="stars">★★★</div><p>Menara 10,4 m bertahan!</p><p><b>+1.250 poin</b> — total skor 2.100</p><p>Menara Tahan Gempa</p>', false);
    return;
  }
  // cover (default): menara kayu tinggi di tengah runtuh kena gempa.
  state.resetRoom('lapangan');
  setMission(state, 'menara-gempa');
  state.mode = 'test';
  // Rapat ke area runtuhan; gempa 0,9 detik: menara TERTANGKAP di tengah
  // roboh — masih tinggi dan miring — bukan puing rata di tanah.
  // Di 1,5 detik menara sudah rata (bbox y0=428, cuma ~190px dunia).
  state.camera = { x: 148, y: 157, zoom: 1.5 };
  buildTower(state.world, 640, 620, 9, ['kayu', 'baja', 'kayu']);
  buildTower(state.world, 380, 620, 4, ['kayu']);
  buildTower(state.world, 920, 620, 5, ['baja', 'kayu']);
  addBox(state.world, 180, 590, 60, 'beton');
  startQuake(state, 8);
  // Gempa 0,9 detik: menara miring dan mulai patah, puing beterbangan.
  for (let i = 0; i < Math.round(0.9 / STEP); i += 1) {
    stepWorld(state.world, STEP, { quake: 8 * 0.6 });
  }
  state.quake = { t: 0.9, duration: 10, power: 8 };
  state.score = 1250;
  state.testElapsed = 0.9;
}
