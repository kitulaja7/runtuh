// RUNTUH — mesin fisika verlet, ditulis dari nol (tanpa library luar).
// Titik bermassa + constraint jarak (batang/tali) + lingkaran, gravitasi,
// tabrakan terhadap segmen tanah dan antar lingkaran, gesekan, dan putus
// saat tegangan melewati kekuatan material. Semua langkah deterministik
// untuk seed yang sama: tidak ada Math.random di dalam step().
export const GRAVITY = 1500; // px/s^2, dunia 1280x720
export const MAX_SPEED = 2400;

/** Satu titik bermassa. px/py = posisi langkah sebelumnya (verlet). */
export function makePoint(x, y, mass, pinned) {
  return { x, y, px: x, py: y, mass, inv: pinned ? 0 : 1 / mass, pinned: !!pinned, r: 3 };
}

/** Constraint jarak antara dua titik. kind: 'beam' | 'rope' | 'rod'. */
export function makeConstraint(a, b, rest, kind, material, strength) {
  return { a, b, rest, kind, material, strength, broken: false, stress: 0 };
}

export function createWorld(room) {
  return {
    room,
    points: [],
    constraints: [],
    circles: [], // { p: pointIndex, r, kind: 'wheel'|'ball'|'weight'|'balloon', material }
    parts: [], // { kind, material, ... } — daftar bagian untuk render + biaya + misi
    ground: room.ground.slice(),
    time: 0,
    breaks: 0, // jumlah constraint yang putus sejak reset
    impacts: [], // {x, y, mag} benturan keras langkah ini (untuk suara/partikel)
  };
}

export function addPoint(world, x, y, mass, pinned) {
  world.points.push(makePoint(x, y, mass, pinned));
  return world.points.length - 1;
}

export function addConstraint(world, a, b, kind, material, strength) {
  const pa = world.points[a];
  const pb = world.points[b];
  const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  if (rest < 1) return -1;
  world.constraints.push(makeConstraint(a, b, rest, kind, material, strength));
  return world.constraints.length - 1;
}

/** Lingkaran fisik yang menempel pada satu titik (roda, bola, pemberat, balon). */
export function addCircle(world, pointIndex, radius, kind, material) {
  world.circles.push({ p: pointIndex, r: radius, kind, material });
  return world.circles.length - 1;
}

function clampSpeed(p) {
  const vx = p.x - p.px;
  const vy = p.y - p.py;
  const sp2 = vx * vx + vy * vy;
  if (sp2 > MAX_SPEED * MAX_SPEED) {
    const s = MAX_SPEED / Math.sqrt(sp2);
    p.px = p.x - vx * s;
    p.py = p.y - vy * s;
  }
}

/** Satu langkah simulasi dt (detik). opts: { wind, quake, lift } gaya luar. */
export function stepWorld(world, dt, opts) {
  const o = opts || {};
  const wind = o.wind || 0;
  const quake = o.quake || 0;
  const steps = 2;
  const h = dt / steps;
  for (let s = 0; s < steps; s += 1) {
    integrate(world, h, wind, quake);
    for (let i = 0; i < 4; i += 1) satisfyConstraints(world);
    collideGround(world);
    collideCircles(world);
  }
  world.time += dt;
  breakOverstressed(world);
}

function integrate(world, h, wind, quake) {
  const g = GRAVITY * h * h;
  for (const p of world.points) {
    if (p.pinned) { p.px = p.x; p.py = p.y; continue; }
    const vx = (p.x - p.px) * 0.999;
    const vy = (p.y - p.py) * 0.999;
    p.px = p.x; p.py = p.y;
    p.x += vx + wind * h * h * 60;
    p.y += vy + g;
    // Gempa: goyangan horizontal dengan fase beda per ketinggian — dasar
    // dan puncak bergerak tidak seirama, jadi batang menahan geser (yang
    // lemah putus, yang kuat bertahan). Amplitudo dijaga supaya menara
    // berkaki lebar tidak roboh, menara sempit roboh.
    if (quake > 0) p.x += (quake * h * h * 3200) * Math.sin(world.time * 19 + p.y * 0.02);
    clampSpeed(p);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { p.x = p.px; p.y = p.py; }
  }
  // Balon: gaya angkat ke atas pada titik yang terikat balon.
  for (const c of world.circles) {
    if (c.kind !== 'balloon') continue;
    const p = world.points[c.p];
    if (!p || p.pinned) continue;
    p.y -= 1500 * h * h * 0.9;
  }
}

function satisfyConstraints(world) {
  for (const c of world.constraints) {
    if (c.broken) continue;
    const a = world.points[c.a];
    const b = world.points[c.b];
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    // Tali hanya menahan saat teregang (tidak mendorong saat kendur).
    if (c.kind === 'rope' && dist <= c.rest) continue;
    const diff = (dist - c.rest) / dist;
    c.stress = Math.abs(dist - c.rest) / c.rest;
    const wa = a.inv;
    const wb = b.inv;
    const sum = wa + wb;
    if (sum === 0) continue;
    dx *= diff; dy *= diff;
    a.x += dx * (wa / sum);
    a.y += dy * (wa / sum);
    b.x -= dx * (wb / sum);
    b.y -= dy * (wb / sum);
  }
}

/** Constraint putus kalau tegangan melewati kekuatan materialnya. */
export function breakOverstressed(world) {
  for (const c of world.constraints) {
    if (c.broken) continue;
    if (c.stress > c.strength) {
      c.broken = true;
      world.breaks += 1;
      const a = world.points[c.a];
      const b = world.points[c.b];
      world.impacts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, mag: 1 });
    }
  }
}

/** Tabrakan titik dengan segmen tanah (gesekan 0.8, pantul 0.1). */
export function collideGround(world) {
  for (const p of world.points) {
    if (p.pinned) continue;
    for (const seg of world.ground) {
      const r = collidePointSegment(p, seg);
      if (r.hit) {
        // Gesekan: redam gerak sepanjang tanah.
        const vx = p.x - p.px;
        p.px = p.x - vx * 0.8;
        if (r.impact > 90) world.impacts.push({ x: p.x, y: p.y, mag: Math.min(1, r.impact / 400) });
      }
    }
  }
  for (const c of world.circles) {
    const p = world.points[c.p];
    if (!p || p.pinned) continue;
    for (const seg of world.ground) {
      collideCircleSegment(p, c.r, seg);
    }
  }
  collideBeams(world);
}

/**
 * Lingkaran (roda, bola penghancur, bola ketapel, pemberat) bertabrakan
 * dengan BATANG — bukan cuma tanah. Tanpa ini, roda truk jatuh menembus
 * jembatan yang dibangun pemain dan misi truk tidak bisa dimainkan.
 * Hanya constraint beam/rod yang utuh; constraint yang memakai titik
 * lingkaran itu sendiri dilewati (roda tidak menabrak sasisnya sendiri).
 */
export function collideBeams(world) {
  // Titik yang ditempeli lingkaran (roda/bola): batang yang memakai titik
  // itu adalah bagian kendaraan itu sendiri — jangan ditabrak.
  const circlePoints = new Set(world.circles.map((c) => c.p));
  for (const c of world.circles) {
    const p = world.points[c.p];
    if (!p || p.pinned) continue;
    for (const con of world.constraints) {
      if (con.broken || (con.kind !== 'beam' && con.kind !== 'rod')) continue;
      if (circlePoints.has(con.a) || circlePoints.has(con.b)) continue;
      const a = world.points[con.a];
      const b = world.points[con.b];
      if (!a || !b) continue;
      collideCircleSegment(p, c.r, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  }
}

function collidePointSegment(p, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy || 1;
  const len = Math.sqrt(len2);
  const tRaw = ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / len2;
  const t = Math.max(0, Math.min(1, tRaw));
  const cx = seg.x1 + dx * t;
  const cy = seg.y1 + dy * t;
  const ox = p.x - cx;
  const oy = p.y - cy;
  const d = Math.hypot(ox, oy);
  const min = p.r + 1;
  const impact = Math.abs((p.y - p.py) * 60);
  // Normal segmen + sisi datang titik (untuk dorongan saat bersentuhan).
  const nx = -dy / len;
  const ny = dx / len;
  const prevSide = (p.px - cx) * nx + (p.py - cy) * ny;
  const newSide = ox * nx + oy * ny;
  const interior = tRaw > 0 && tRaw < 1; // titik terdekat ada DI segmen, bukan di ujung
  if (d < min) {
    if (interior) {
      // Dorong ke sisi tempat titik datang — BUKAN searah (p - closest),
      // karena titik yang sudah menyeberang akan terdorong makin jauh.
      // Kalau titik tepat DI garis (prevSide 0) lalu turun sedikit,
      // dorong kembali ke atas (s=-1): fallback newSide akan mendorongnya
      // makin ke bawah dan titik merayap menembus tanah.
      const s = prevSide !== 0 ? Math.sign(prevSide) : -1;
      p.x = cx + nx * s * min;
      p.y = cy + ny * s * min;
    } else if (d > 0.001) {
      // Dekat sudut segmen: dorong radial menjauhi sudutnya.
      p.x = cx + (ox / d) * min;
      p.y = cy + (oy / d) * min;
    } else {
      p.y = cy - min;
    }
    return { hit: true, impact };
  }
  // Tunneling: titik cepat bisa melompati zona 4px dalam satu langkah.
  // Hanya bila titik terdekat ada di DALAM segmen: kalau titik menyeberangi
  // garis segmen dalam langkah ini, kembalikan ke permukaan di sisi datang.
  // (Di luar ujung segmen, garisnya hanya perpanjangan imajiner — abaikan.)
  if (interior && prevSide !== 0 && newSide !== 0 && Math.sign(prevSide) !== Math.sign(newSide)) {
    const s = Math.sign(prevSide);
    p.x = cx + nx * s * min;
    p.y = cy + ny * s * min;
    return { hit: true, impact };
  }
  return { hit: false, impact: 0 };
}

function collideCircleSegment(p, r, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy || 1;
  const len = Math.sqrt(len2);
  const tRaw = ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / len2;
  const t = Math.max(0, Math.min(1, tRaw));
  const cx = seg.x1 + dx * t;
  const cy = seg.y1 + dy * t;
  const ox = p.x - cx;
  const oy = p.y - cy;
  const d = Math.hypot(ox, oy);
  const nx = -dy / len;
  const ny = dx / len;
  const prevSide = (p.px - cx) * nx + (p.py - cy) * ny;
  const newSide = ox * nx + oy * ny;
  const interior = tRaw > 0 && tRaw < 1;
  if (d < r) {
    if (interior) {
      // Dorong ke sisi datang (lihat collidePointSegment): titik tepat di
      // garis didorong kembali ke atas, bukan mengikuti newSide.
      const s = prevSide !== 0 ? Math.sign(prevSide) : -1;
      p.x = cx + nx * s * r;
      p.y = cy + ny * s * r;
    } else if (d > 0.001) {
      p.x = cx + (ox / d) * r;
      p.y = cy + (oy / d) * r;
    } else {
      p.y = cy - r;
    }
    return;
  }
  // Swept hanya bila titik terdekat ada di dalam segmen (lihat atas).
  if (interior && prevSide !== 0 && newSide !== 0 && Math.sign(prevSide) !== Math.sign(newSide)) {
    const s = Math.sign(prevSide);
    p.x = cx + nx * s * r;
    p.y = cy + ny * s * r;
  }
}

/** Tabrakan antar lingkaran (roda/bola/pemberat saling dorong). */
export function collideCircles(world) {
  const cs = world.circles;
  for (let i = 0; i < cs.length; i += 1) {
    for (let j = i + 1; j < cs.length; j += 1) {
      const a = world.points[cs[i].p];
      const b = world.points[cs[j].p];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const min = cs[i].r + cs[j].r;
      if (dist >= min) continue;
      const push = (min - dist) / dist * 0.5;
      const wa = a.inv;
      const wb = b.inv;
      const sum = wa + wb;
      if (sum === 0) continue;
      a.x -= dx * push * (wa / sum) * 2 * 0.5;
      a.y -= dy * push * (wa / sum) * 2 * 0.5;
      b.x += dx * push * (wb / sum) * 2 * 0.5;
      b.y += dy * push * (wb / sum) * 2 * 0.5;
    }
  }
}

/** Ledakan lokal: dorong semua titik menjauh dari pusat (jatuh cepat). */
export function applyExplosion(world, x, y, radius, power) {
  for (const p of world.points) {
    if (p.pinned) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > radius) continue;
    const f = (1 - d / radius) * power;
    p.px -= (dx / d) * f;
    p.py -= (dy / d) * f * 0.8;
  }
}

/** Kecepatan titik (px/s) — dipakai skor "runtuh" dan deteksi diam. */
export function pointSpeed(p) {
  return Math.hypot(p.x - p.px, p.y - p.py) * 60;
}

export function worldSettled(world, threshold) {
  for (const p of world.points) {
    if (!p.pinned && pointSpeed(p) > threshold) return false;
  }
  return true;
}

/** Tinggi struktur tertinggi di atas tanah (px → meter, 40px = 1m). */
export function structureHeight(world) {
  let top = Infinity;
  let groundY = 0;
  for (const seg of world.ground) groundY = Math.max(groundY, seg.y1, seg.y2);
  for (const p of world.points) {
    if (!p.pinned) top = Math.min(top, p.y);
  }
  if (top === Infinity) return 0;
  return Math.max(0, (groundY - top) / 40);
}
