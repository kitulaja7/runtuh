// RUNTUH — definisi material dan bagian bangunan.
// Setiap material punya bobot (massa per titik), harga, dan kekuatan
// (tegangan maksimum sebelum batang putus). Perbedaan ini yang membuat
// pemain berpikir: kayu murah tapi rapuh, baja kuat tapi berat dan mahal.
export const MATERIALS = {
  kayu: {
    id: 'kayu', name: 'Kayu', color: '#b07a3a', dark: '#7d5424', light: '#d9a55f',
    mass: 1.0, cost: 10, strength: 0.06,
    hint: 'Kayu: ringan, murah (Rp 10), lemah — putus saat gempa kuat.',
  },
  baja: {
    id: 'baja', name: 'Baja', color: '#7f8ea3', dark: '#4d5a6e', light: '#aeb9c9',
    mass: 2.2, cost: 30, strength: 0.16,
    hint: 'Baja: berat, kuat (Rp 30) — tulang struktur tinggi.',
  },
  beton: {
    id: 'beton', name: 'Beton', color: '#9a9a92', dark: '#6b6b64', light: '#c4c4bc',
    mass: 3.4, cost: 25, strength: 0.22,
    hint: 'Beton: sangat berat, sangat kuat (Rp 25) — fondasi dan menara.',
  },
  tali: {
    id: 'tali', name: 'Tali', color: '#d8c690', dark: '#a68f56', light: '#f0e2b8',
    mass: 0.3, cost: 5, strength: 0.10,
    hint: 'Tali: hanya menahan tarikan (Rp 5) — gantung beban, bukan tekan.',
  },
};

/** Harga satu batang sepanjang `len` px dari material `mat`. */
export function beamCost(mat, len) {
  return Math.max(1, Math.round(MATERIALS[mat].cost * (len / 120)));
}

/** Batang: dua titik + constraint. Mengembalikan indeks constraint (-1 bila gagal).
 * Ujung yang menempel tanah terkunci (fondasi): bangunan tidak bergeser/
 * roboh dari kakinya; gempa menguji kekuatan batang, bukan gesekan.
 * pinGround=false untuk struktur musuh (harus bisa dirobohkan). */
export function addBeam(world, x1, y1, x2, y2, materialId, pinnedEnds, pinGround) {
  const mat = MATERIALS[materialId] || MATERIALS.kayu;
  const a = addPointRef(world, x1, y1, mat.mass, pinnedEnds, pinGround !== false);
  const b = addPointRef(world, x2, y2, mat.mass, false, pinGround !== false);
  const ci = addConstraintRef(world, a, b, 'beam', materialId, mat.strength);
  world.parts.push({ kind: 'beam', material: materialId, a, b, c: ci });
  return ci;
}

/** Kotak: 4 titik + 4 sisi + 2 diagonal (kaku). */
export function addBox(world, cx, cy, size, materialId) {
  const mat = MATERIALS[materialId] || MATERIALS.beton;
  const h = size / 2;
  const pts = [
    addPointRef(world, cx - h, cy - h, mat.mass, false, true),
    addPointRef(world, cx + h, cy - h, mat.mass, false, true),
    addPointRef(world, cx + h, cy + h, mat.mass, false, true),
    addPointRef(world, cx - h, cy + h, mat.mass, false, true),
  ];
  const cons = [];
  for (let i = 0; i < 4; i += 1) {
    cons.push(addConstraintRef(world, pts[i], pts[(i + 1) % 4], 'beam', materialId, mat.strength));
  }
  cons.push(addConstraintRef(world, pts[0], pts[2], 'rod', materialId, mat.strength));
  cons.push(addConstraintRef(world, pts[1], pts[3], 'rod', materialId, mat.strength));
  world.parts.push({ kind: 'box', material: materialId, pts, cons, size });
  return pts;
}

/** Tali: constraint yang hanya menahan tarik, titik ujung bebas. */
export function addRope(world, x1, y1, x2, y2) {
  const mat = MATERIALS.tali;
  const a = addPointRef(world, x1, y1, mat.mass, false, true);
  const b = addPointRef(world, x2, y2, mat.mass, false, true);
  const ci = addConstraintRef(world, a, b, 'rope', 'tali', mat.strength);
  world.parts.push({ kind: 'rope', material: 'tali', a, b, c: ci });
  return ci;
}

/** Roda: satu titik + lingkaran fisik yang bisa menggelinding. */
export function addWheel(world, x, y, radius) {
  const p = addPointRef(world, x, y, 2.0, false);
  const c = addCircleRef(world, p, radius, 'wheel', 'baja');
  world.parts.push({ kind: 'wheel', material: 'baja', p, c, r: radius });
  return p;
}

/** Balon: lingkaran pengangkat — menarik titiknya ke atas. */
export function addBalloon(world, x, y) {
  const p = addPointRef(world, x, y, 0.4, false);
  const c = addCircleRef(world, p, 26, 'balloon', 'tali');
  world.parts.push({ kind: 'balloon', material: 'tali', p, c, r: 26 });
  return p;
}

/** Pemberat: titik berat 500 kg (untuk misi gantung). */
export function addWeight(world, x, y) {
  const p = addPointRef(world, x, y, 12, false);
  const c = addCircleRef(world, p, 18, 'weight', 'beton');
  world.parts.push({ kind: 'weight', material: 'beton', p, c, r: 18 });
  return p;
}

// ---- jembatan tipis ke physics.js (satu tempat import, mudah dibaca outline) ----
import { addPoint, addConstraint, addCircle } from './physics.js';

/** Jarak dalam px di mana ujung batang menempel pada titik yang sudah ada. */
const JOINT_SNAP = 10;

/** Cari titik yang sudah ada di dekat (x, y) supaya batang berbagi sendi. */
function findJoint(world, x, y) {
  for (let i = 0; i < world.points.length; i += 1) {
    const p = world.points[i];
    if (Math.hypot(p.x - x, p.y - y) <= JOINT_SNAP) return i;
  }
  return -1;
}

function addPointRef(world, x, y, mass, pinned, pinGround) {
  const joint = findJoint(world, x, y);
  if (joint >= 0) return joint; // tempel ke sendi yang sudah ada
  const idx = addPoint(world, x, y, mass, pinned);
  // Fondasi: titik BARU yang menempel tanah datar terkunci (bukan sendi
  // yang ditempel — roda/kendaraan tidak boleh terkunci).
  if (pinGround) pinIfOnGround(world, idx);
  return idx;
}

/** Kunci titik yang menempel tanah datar (fondasi bangunan). */
function pinIfOnGround(world, idx) {
  const p = world.points[idx];
  for (const seg of world.ground) {
    if (seg.y1 !== seg.y2) continue; // hanya tanah datar, bukan dinding jurang
    const minX = Math.min(seg.x1, seg.x2);
    const maxX = Math.max(seg.x1, seg.x2);
    if (p.x >= minX - 2 && p.x <= maxX + 2 && Math.abs(p.y - seg.y1) <= 6) {
      p.pinned = true;
      p.inv = 0;
      p.px = p.x;
      p.py = p.y;
      return true;
    }
  }
  return false;
}
function addConstraintRef(world, a, b, kind, material, strength) {
  return addConstraint(world, a, b, kind, material, strength);
}
function addCircleRef(world, p, r, kind, material) { return addCircle(world, p, r, kind, material); }

/** Hapus semua bagian yang memakai titik `pointIndex` (alat hapus). */
export function eraseAt(world, x, y, radius) {
  let removed = 0;
  const deadPoints = new Set();
  for (const part of world.parts) {
    const pts = part.pts || [part.a, part.b, part.p].filter((v) => v !== undefined);
    for (const pi of pts) {
      const p = world.points[pi];
      if (p && Math.hypot(p.x - x, p.y - y) < radius) deadPoints.add(pi);
    }
  }
  if (deadPoints.size === 0) return 0;
  world.parts = world.parts.filter((part) => {
    const pts = part.pts || [part.a, part.b, part.p].filter((v) => v !== undefined);
    const hit = pts.some((pi) => deadPoints.has(pi));
    if (hit) removed += 1;
    return !hit;
  });
  world.constraints = world.constraints.filter((c) => {
    if (c.broken) return false;
    return !deadPoints.has(c.a) && !deadPoints.has(c.b);
  });
  world.circles = world.circles.filter((c) => !deadPoints.has(c.p));
  return removed;
}

/** Biaya total semua bagian yang sudah dibangun. */
export function totalCost(world) {
  let cost = 0;
  for (const part of world.parts) {
    if (part.kind === 'beam' || part.kind === 'rope') {
      const a = world.points[part.a];
      const b = world.points[part.b];
      if (a && b) cost += beamCost(part.material, Math.hypot(b.x - a.x, b.y - a.y));
    } else if (part.kind === 'box') cost += 40;
    else if (part.kind === 'wheel') cost += 35;
    else if (part.kind === 'balloon') cost += 20;
    else if (part.kind === 'weight') cost += 15;
  }
  return cost;
}
