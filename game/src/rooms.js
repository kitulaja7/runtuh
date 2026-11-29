// RUNTUH — data room/arena. Menambah room baru = tambah satu objek di sini:
// tanah (segmen), rintangan, titik spawn, dan target misi yang cocok.
// Dunia 1280x720; tanah utama di y=620 (40px = 1 meter).
export const ROOMS = [
  {
    id: 'lapangan',
    name: 'Lapangan',
    desc: 'Tanah datar luas. Bebas membangun menara, ketapel, dan mesin apa pun.',
    ground: [
      { x1: 0, y1: 620, x2: 1280, y2: 620 },
    ],
    obstacles: [],
    spawn: { x: 640, y: 300 },
    sky: ['#7ec8e3', '#dff3fb'],
    groundColor: '#6b8e4e',
    missions: ['menara-gempa', 'menara-tinggi', 'ketapel', 'gantung-beban'],
  },
  {
    id: 'jembatan',
    name: 'Jembatan',
    desc: 'Jurang 360px di tengah. Bangun jembatan yang kuat sampai truk lewat.',
    ground: [
      { x1: 0, y1: 620, x2: 460, y2: 620 },
      { x1: 820, y1: 620, x2: 1280, y2: 620 },
      { x1: 460, y1: 620, x2: 460, y2: 700 },
      { x1: 820, y1: 620, x2: 820, y2: 700 },
      { x1: 460, y1: 700, x2: 820, y2: 700 },
    ],
    obstacles: [
      { kind: 'gap', x1: 460, x2: 820, y: 620, label: 'JURANG 9 m' },
      { kind: 'sign', x: 120, y: 560, label: 'TRUK LEWAT →' },
    ],
    spawn: { x: 640, y: 300 },
    sky: ['#f7b733', '#fdeec9'],
    groundColor: '#8a6d4b',
    missions: ['jembatan-truk', 'menara-tinggi'],
  },
  {
    id: 'menara',
    name: 'Menara',
    desc: 'Menara musuh berdiri di kanan. Runtuhkan dengan satu bola — hemat!',
    ground: [
      { x1: 0, y1: 620, x2: 1280, y2: 620 },
    ],
    obstacles: [
      { kind: 'sign', x: 90, y: 560, label: 'AREA TEMBAK' },
      { kind: 'sign', x: 1010, y: 560, label: 'MENARA MUSUH' },
    ],
    // Menara musuh: dibangun otomatis saat room dimuat (baja + kayu).
    enemyTower: { x: 1060, y: 620, floors: 5, width: 90, floorH: 52 },
    spawn: { x: 320, y: 300 },
    sky: ['#e88a7a', '#ffe3d6'],
    groundColor: '#7a6a8a',
    missions: ['runtuhkan-musuh', 'menara-gempa', 'ketapel'],
  },
];

export function roomById(id) {
  return ROOMS.find((r) => r.id === id) || ROOMS[0];
}

/** Menara musuh untuk room Menara: kotak-kotak bertumpuk (baja + kayu). */
export function buildEnemyTower(world, tower) {
  const { x, y, floors, width, floorH } = tower;
  for (let f = 0; f < floors; f += 1) {
    const cy = y - floorH / 2 - f * floorH;
    const mat = f % 2 === 0 ? 'baja' : 'kayu';
    // Dua kolom + balok penghubung per lantai.
    addTowerBeam(world, x - width / 2, cy + floorH / 2, x - width / 2, cy - floorH / 2, mat);
    addTowerBeam(world, x + width / 2, cy + floorH / 2, x + width / 2, cy - floorH / 2, mat);
    addTowerBeam(world, x - width / 2, cy - floorH / 2, x + width / 2, cy - floorH / 2, mat);
    addTowerBeam(world, x - width / 2, cy + floorH / 2, x + width / 2, cy - floorH / 2, 'kayu');
  }
  return floors;
}

import { addBeam } from './parts.js';
function addTowerBeam(world, x1, y1, x2, y2, material) {
  // Menara musuh TIDAK terkunci ke tanah (pinGround=false): bola
  // penghancur harus bisa merobohkannya sampai rata.
  return addBeam(world, x1, y1, x2, y2, material, false, false);
}
