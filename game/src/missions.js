// RUNTUH — logika misi: target jelas, lulus/gagal, dan skor.
// Setiap misi: id, nama, room yang cocok, deskripsi, cara menilai
// (check dipanggil tiap detik saat mode UJI), dan hadiah skor.
export const MISSIONS = [
  {
    id: 'menara-gempa',
    name: 'Menara Tahan Gempa',
    room: 'lapangan',
    desc: 'Bangun menara setinggi 10 m, lalu tahan gempa 10 detik tanpa runtuh.',
    target: 'Menara ≥ 10 m bertahan 10 detik saat gempa.',
    test: 'quake',
    duration: 10,
    reward: 1000,
    check(world, ctx) {
      const h = ctx.height;
      if (h < 10) return { status: 'wait', note: `Menara baru ${h.toFixed(1)} m — butuh 10 m.` };
      if (ctx.elapsed < this.duration) return { status: 'run', note: `Gempa! Bertahan ${ctx.elapsed.toFixed(0)}/${this.duration} dtk…` };
      if (ctx.broken > 2) return { status: 'fail', note: `Runtuh! ${ctx.broken} batang putus.` };
      return { status: 'pass', note: `Menara ${h.toFixed(1)} m bertahan!` };
    },
  },
  {
    id: 'jembatan-truk',
    name: 'Jembatan Tahan Truk',
    room: 'jembatan',
    desc: 'Bangun jembatan di atas jurang. Truk 2 ton harus sampai ke seberang.',
    target: 'Truk sampai ke seberang tanpa jembatan runtuh.',
    test: 'truck',
    duration: 20,
    reward: 1200,
    check(world, ctx) {
      if (!ctx.truckDone) {
        if (ctx.broken > 3) return { status: 'fail', note: `Jembatan runtuh! ${ctx.broken} batang putus.` };
        return { status: 'run', note: 'Truk melintas… tahan!' };
      }
      if (ctx.broken > 3) return { status: 'fail', note: 'Truk sampai, tapi jembatan hancur.' };
      return { status: 'pass', note: 'Truk sampai di seberang. Jembatan kuat!' };
    },
  },
  {
    id: 'ketapel',
    name: 'Ketapel Tepat Sasaran',
    room: 'lapangan',
    desc: 'Bangun ketapel, luncurkan bola ke target merah sejauh 8 m.',
    target: 'Bola kena target merah (radius 40px).',
    test: 'catapult',
    duration: 15,
    reward: 900,
    check(world, ctx) {
      if (ctx.targetHit) return { status: 'pass', note: 'KENA! Tepat sasaran!' };
      if (ctx.elapsed >= this.duration) return { status: 'fail', note: 'Bola tidak kena target.' };
      return { status: 'run', note: 'Luncurkan bolanya!' };
    },
  },
  {
    id: 'menara-tinggi',
    name: 'Menara Tertinggi',
    room: 'lapangan',
    desc: 'Dengan 20 batang saja, bangun menara setinggi mungkin. Tahan 5 detik.',
    target: 'Menara tertinggi dengan maks. 20 batang, bertahan 5 detik.',
    test: 'tall',
    duration: 5,
    reward: 800,
    check(world, ctx) {
      if (ctx.beams > 20) return { status: 'fail', note: `Batang ${ctx.beams}/20 — kebanyakan!` };
      if (ctx.elapsed < this.duration) return { status: 'run', note: `Tahan ${ctx.elapsed.toFixed(0)}/${this.duration} dtk… tinggi ${ctx.height.toFixed(1)} m.` };
      if (ctx.height < 6) return { status: 'fail', note: `Hanya ${ctx.height.toFixed(1)} m — terlalu pendek.` };
      return { status: 'pass', note: `Menara ${ctx.height.toFixed(1)} m dengan ${ctx.beams} batang!` };
    },
  },
  {
    id: 'runtuhkan-musuh',
    name: 'Runtuhkan Menara Musuh',
    room: 'menara',
    desc: 'Runtuhkan menara musuh dengan SATU bola penghancur. Hemat = bintang 3.',
    target: 'Menara musuh runtuh (tinggi tersisa < 2 m) dengan 1 bola.',
    test: 'wreck',
    duration: 20,
    reward: 1100,
    check(world, ctx) {
      if (ctx.enemyHeight < 2) return { status: 'pass', note: 'Menara musuh RATA dengan tanah!' };
      if (ctx.elapsed >= this.duration) return { status: 'fail', note: `Menara musuh masih ${ctx.enemyHeight.toFixed(1)} m.` };
      return { status: 'run', note: `Ayunkan bolanya! Sisa menara ${ctx.enemyHeight.toFixed(1)} m.` };
    },
  },
  {
    id: 'gantung-beban',
    name: 'Gantung Beban 500 kg',
    room: 'lapangan',
    desc: 'Gantung pemberat 500 kg di tali selama 10 detik tanpa putus.',
    target: 'Pemberat menggantung 10 detik, tali tidak putus.',
    test: 'hang',
    duration: 10,
    reward: 1000,
    check(world, ctx) {
      if (!ctx.weightHung) return { status: 'wait', note: 'Gantung pemberatnya dulu (alat Tali + Pemberat).' };
      if (ctx.elapsed < this.duration) return { status: 'run', note: `Menggantung ${ctx.elapsed.toFixed(0)}/${this.duration} dtk…` };
      if (ctx.broken > 0) return { status: 'fail', note: 'Tali putus!' };
      return { status: 'pass', note: '500 kg tergantung stabil 10 detik!' };
    },
  },
];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || null;
}

/** Bintang 1–3 dari skor misi: hemat material + sedikit batang putus. */
export function missionStars(mission, ctx) {
  let stars = 1;
  if (ctx.broken === 0) stars += 1;
  if (ctx.cost <= mission.reward * 0.5) stars += 1;
  return Math.min(3, stars);
}

/** Skor misi: hadiah dasar + bonus hemat (sisa anggaran) + bonus bintang. */
export function missionScore(mission, ctx) {
  const stars = missionStars(mission, ctx);
  const saveBonus = Math.max(0, Math.round((1000 - ctx.cost) * 0.2));
  return { score: mission.reward + saveBonus + stars * 100, stars };
}
