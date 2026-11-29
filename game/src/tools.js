// RUNTUH — alat uji: gempa, bola penghancur, angin, truk beban, dan bom.
// Setiap alat mengubah dunia lewat fisika yang sama (bukan skrip animasi),
// jadi hasilnya adil: struktur kuat bertahan, yang rapuh runtuh.
import { addPoint, addConstraint, addCircle, applyExplosion } from './physics.js';
import { addWheel } from './parts.js';

/** Gempa: guncangan horizontal berdurasi `duration` detik, kekuatan 1–10. */
export function startQuake(state, power) {
  state.quake = { t: 0, duration: 10, power: Math.max(1, Math.min(10, power)) };
  state.status = `GEMPA kekuatan ${state.quake.power}! Tahan strukturnya!`;
  state.sfx('quake');
}

/** Bola penghancur: bandul besar di kiri atas, diayun ke struktur. */
export function spawnWreckingBall(state) {
  const world = state.world;
  const anchorX = 180;
  const anchorY = 60;
  const anchor = addPoint(world, anchorX, anchorY, 1, true);
  const ball = addPoint(world, 420, 320, 30, false);
  addCircle(world, ball, 42, 'ball', 'baja');
  addConstraint(world, anchor, ball, 'rope', 'tali', 0.5);
  // Ayunan awal: dorong ke kanan.
  const bp = world.points[ball];
  bp.px = bp.x - 260;
  state.ball = { anchor, ball, t: 0 };
  world.parts.push({ kind: 'wreckball', material: 'baja', a: anchor, b: ball });
  state.status = 'Bola penghancur dilepas! Ayunkan dengan mouse (seret bolanya).';
  state.sfx('ball');
  return state.ball;
}

/** Angin: dorongan horizontal konstan selama `duration` detik. */
export function startWind(state, dir, power) {
  state.wind = { t: 0, duration: 8, dir: dir >= 0 ? 1 : -1, power };
  state.status = dir >= 0 ? 'Angin kencang dari kiri!' : 'Angin kencang dari kanan!';
  state.sfx('wind');
}

/** Truk beban: kendaraan 2 roda + bak yang melaju dari kiri ke kanan. */
export function spawnTruck(state) {
  const world = state.world;
  const y = 560;
  const w1 = addWheel(world, 120, y, 22);
  const w2 = addWheel(world, 210, y, 22);
  const body1 = addPoint(world, 110, y - 34, 4, false);
  const body2 = addPoint(world, 220, y - 34, 4, false);
  const top1 = addPoint(world, 120, y - 78, 3, false);
  const top2 = addPoint(world, 210, y - 78, 3, false);
  const links = [
    [w1, body1], [w2, body2], [body1, body2], [body1, top1],
    [body2, top2], [top1, top2], [w1, body2], [w2, body1],
    // Diagonal rangka atas: tanpa ini persegi panjang atas melipat jadi
    // jajaran genjang dan sudut kanan atas jatuh (bodi jadi segitiga).
    [body1, top2],
  ];
  for (const [a, b] of links) addConstraint(world, a, b, 'beam', 'baja', 0.3);
  state.truck = { wheels: [w1, w2], body: [body1, body2, top1, top2], t: 0, done: false, speed: 55 };
  world.parts.push({ kind: 'truck', material: 'baja', pts: [w1, w2, body1, body2, top1, top2] });
  state.status = 'Truk beban berangkat dari kiri!';
  state.sfx('truck');
  return state.truck;
}

/** Truk maju tiap langkah; selesai saat roda depan melewati x=1150. */
export function updateTruck(state, dt) {
  const truck = state.truck;
  if (!truck || truck.done) return;
  truck.t += dt;
  // Target = gerak horizontal per sub-langkah (2 sub-langkah per stepWorld).
  const target = truck.speed * (dt / 2) * 0.9;
  for (const wi of truck.wheels) {
    const p = state.world.points[wi];
    // Motor: roda dipaksa ke kecepatan target (tapi tidak lebih).
    if (p) p.px = p.x - target;
  }
  // Bodi JUGA dibatasi ke target: tanpa ini bodi menumpuk kecepatan dari
  // tarikan roda lalu menyeret roda makin cepat (runaway sampai 1000+ px/dtk).
  for (const bi of truck.body) {
    const p = state.world.points[bi];
    if (!p) continue;
    const vx = p.x - p.px;
    if (vx > target) p.px = p.x - target;
    if (vx < -target) p.px = p.x + target;
  }
  const front = state.world.points[truck.wheels[1]];
  if (front && front.x > 1150) {
    truck.done = true;
    state.status = 'Truk sampai di seberang!';
  }
  if (truck.t > 25) truck.done = true; // macet terlalu lama = selesai (dinilai misi)
}

/** Bom: ledakan lokal di titik klik — dorong radial + putuskan batang dekat. */
export function detonateBomb(state, x, y) {
  const world = state.world;
  applyExplosion(world, x, y, 190, 26);
  // Batang sangat dekat pusat ledakan putus (stress sesaat).
  for (const c of world.constraints) {
    if (c.broken) continue;
    const a = world.points[c.a];
    const b = world.points[c.b];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (Math.hypot(mx - x, my - y) < 70) {
      c.broken = true;
      world.breaks += 1;
    }
  }
  state.bombs.push({ x, y, t: 0, r: 10 });
  state.particles.push({ x, y, n: 26, kind: 'boom' });
  state.status = 'BOOM! Ledakan lokal — struktur di sekitarnya kena.';
  state.sfx('bomb');
}

/** Target ketapel: lingkaran merah di tanah (x=1050) + bola yang diluncurkan. */
export function spawnCatapultBall(state, x, y, vx) {
  const world = state.world;
  const p = addPoint(world, x, y, 3, false);
  addCircle(world, p, 16, 'ball', 'baja');
  const pt = world.points[p];
  pt.px = pt.x - vx;
  state.catapultBall = p;
  state.sfx('launch');
  return p;
}

export function targetHit(state) {
  if (state.catapultBall === null || state.catapultBall === undefined) return false;
  const p = state.world.points[state.catapultBall];
  if (!p) return false;
  return Math.hypot(p.x - 1050, p.y - 600) < 55;
}
