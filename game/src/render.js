// RUNTUH — renderer canvas: langit, tanah, grid, material bertekstur,
// tegangan batang (kuning→merah), partikel puing, dan overlay HUD di kanvas
// (skor besar, nama misi, banner kecil) supaya screenshot terbaca sendiri.
import { MATERIALS } from './parts.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  return { ctx, W, H };
}

function skyGradient(ctx, room, W, H) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, room.sky[0]);
  g.addColorStop(1, room.sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Matahari + awan (tetap, murah, memberi kedalaman).
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(1120, 90, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [x, y, s] of [[180, 90, 1], [520, 60, 1.3], [860, 130, 0.8]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 46 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 30 * s, y + 6, 34 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGrid(ctx, cam, show, W, H) {
  if (!show) return;
  ctx.strokeStyle = 'rgba(20,40,70,0.10)';
  ctx.lineWidth = 1;
  const step = 20 * cam.zoom;
  const ox = (-cam.x * cam.zoom) % step;
  const oy = (-cam.y * cam.zoom) % step;
  ctx.beginPath();
  for (let x = ox; x < W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = oy; y < H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
}

function drawGround(ctx, world) {
  for (const seg of world.ground) {
    ctx.strokeStyle = world.room.groundColor;
    ctx.lineWidth = 14;
    ctx.beginPath(); ctx.moveTo(seg.x1, seg.y1); ctx.lineTo(seg.x2, seg.y2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(seg.x1, seg.y1 - 6); ctx.lineTo(seg.x2, seg.y2 - 6); ctx.stroke();
  }
  // Rumput di tepi tanah.
  ctx.strokeStyle = '#4e7a35';
  ctx.lineWidth = 2;
  for (let x = 10; x < 1280; x += 46) {
    const onGround = world.ground.some((s) => x >= Math.min(s.x1, s.x2) && x <= Math.max(s.x1, s.x2) && s.y1 === s.y2);
    if (!onGround) continue;
    ctx.beginPath(); ctx.moveTo(x, 618); ctx.lineTo(x - 4, 604); ctx.moveTo(x + 6, 618); ctx.lineTo(x + 10, 606); ctx.stroke();
  }
  for (const ob of world.room.obstacles || []) {
    if (ob.kind === 'sign') {
      ctx.fillStyle = '#3a2c14';
      ctx.fillRect(ob.x - 2, ob.y, 4, 60);
      ctx.fillStyle = '#fff8dc';
      ctx.strokeStyle = '#3a2c14';
      ctx.lineWidth = 2;
      ctx.fillRect(ob.x - 70, ob.y - 34, 140, 34);
      ctx.strokeRect(ob.x - 70, ob.y - 34, 140, 34);
      ctx.fillStyle = '#3a2c14';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ob.label, ob.x, ob.y - 12);
    }
    // Label jurang TIDAK digambar di sini: digambar setelah bagian-bagian
    // (lihat drawGapLabels di drawGame) supaya tidak tertutup truss.
  }
}

/** Warna batang: makin tegang makin merah (peringatan sebelum putus). */
function beamColor(part, constraint) {
  const mat = MATERIALS[part.material] || MATERIALS.kayu;
  if (!constraint || constraint.broken) return mat.dark;
  const s = Math.min(1, constraint.stress / (constraint.strength * 0.85));
  if (s < 0.45) return mat.color;
  const r = Math.round(176 + (255 - 176) * s);
  const g = Math.round(122 * (1 - s) + 40 * s);
  return `rgb(${r},${g},40)`;
}

function drawBeam(ctx, world, part) {
  const a = world.points[part.a];
  const b = world.points[part.b];
  if (!a || !b) return;
  const c = world.constraints[part.c];
  if (c && c.broken) return; // batang putus tidak digambar (jadi puing)
  ctx.strokeStyle = beamColor(part, c);
  ctx.lineWidth = part.material === 'beton' ? 12 : part.material === 'baja' ? 8 : 9;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  // Tekstur: garis tengah lebih terang + baut di ujung.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.fillStyle = '#2c2118';
  for (const p of [a, b]) { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); }
}

function drawBox(ctx, world, part) {
  const pts = part.pts.map((i) => world.points[i]);
  if (pts.some((p) => !p)) return;
  const mat = MATERIALS[part.material] || MATERIALS.beton;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = mat.color;
  ctx.fill();
  ctx.strokeStyle = mat.dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Bintik beton / serat kayu.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  const cx = (pts[0].x + pts[2].x) / 2;
  const cy = (pts[0].y + pts[2].y) / 2;
  for (const [dx, dy] of [[-10, -8], [8, 6], [0, 12], [-6, 10]]) {
    ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 2.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawCirclePart(ctx, world, part) {
  const p = world.points[part.p];
  if (!p) return;
  if (part.kind === 'wheel') {
    ctx.fillStyle = '#22262e';
    ctx.beginPath(); ctx.arc(p.x, p.y, part.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c8ccd4';
    ctx.beginPath(); ctx.arc(p.x, p.y, part.r * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#22262e';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(p.x - part.r * 0.4, p.y); ctx.lineTo(p.x + part.r * 0.4, p.y); ctx.stroke();
  } else if (part.kind === 'balloon') {
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 24, 30, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(p.x - 8, p.y - 10, 7, 10, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a2a20';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y + 30); ctx.lineTo(p.x, p.y + 44); ctx.stroke();
  } else if (part.kind === 'weight') {
    ctx.fillStyle = '#5d6d7e';
    ctx.beginPath(); ctx.arc(p.x, p.y, part.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2e4053';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('500', p.x, p.y + 4);
  }
}

function drawWreckball(ctx, world, part) {
  const a = world.points[part.a];
  const b = world.points[part.b];
  if (!a || !b) return;
  ctx.strokeStyle = '#8a7a5a';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  const g = ctx.createRadialGradient(b.x - 12, b.y - 12, 6, b.x, b.y, 44);
  g.addColorStop(0, '#9aa5b5');
  g.addColorStop(1, '#3c4450');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(b.x, b.y, 42, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#22262e';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawParticles(ctx, particles) {
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, 1 - pt.t / pt.life);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
  }
  ctx.globalAlpha = 1;
}

function drawTarget(ctx, state) {
  if (state.missionId !== 'ketapel') return;
  ctx.fillStyle = '#e74c3c';
  ctx.beginPath(); ctx.arc(1050, 600, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(1050, 600, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e74c3c';
  ctx.beginPath(); ctx.arc(1050, 600, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a1f14';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TARGET', 1050, 560);
}

/** Teks besar di atas kanvas: judul room + status misi (terbaca di screenshot). */
function drawCanvasHud(ctx, state) {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(12,18,28,0.72)';
  ctx.fillRect(12, 12, 460, 64);
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 30px sans-serif';
  ctx.fillText('RUNTUH', 24, 42);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`${state.room.name} — ${state.missionName}`, 24, 64);
  // Status baris kedua: mode + tegangan.
  ctx.fillStyle = 'rgba(12,18,28,0.72)';
  ctx.fillRect(12, 84, 460, 30);
  ctx.fillStyle = state.mode === 'test' ? '#ff9d5c' : '#8fe388';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(state.mode === 'test' ? '● MODE UJI — simulasi berjalan' : '✎ MODE BANGUN — seret untuk membangun', 24, 104);
  // Skor pojok kanan.
  ctx.fillStyle = 'rgba(12,18,28,0.72)';
  ctx.fillRect(1000, 12, 268, 64);
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 26px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`SKOR ${state.score}`, 1256, 42);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(`Batang putus: ${state.world.breaks}  •  Biaya: Rp ${state.cost}`, 1256, 64);
  ctx.textAlign = 'left';
}

export function drawGame(renderer, state) {
  const { ctx, W, H } = renderer;
  const world = state.world;
  const cam = state.camera;
  skyGradient(ctx, world.room, W, H);
  ctx.save();
  ctx.translate(-cam.x * cam.zoom, -cam.y * cam.zoom);
  ctx.scale(cam.zoom, cam.zoom);
  drawGrid(ctx, cam, state.showGrid, W, H);
  drawGround(ctx, world);
  drawTarget(ctx, state);
  for (const part of world.parts) {
    if (part.kind === 'beam' || part.kind === 'rope') drawBeam(ctx, world, part);
    else if (part.kind === 'box') drawBox(ctx, world, part);
    else if (part.kind === 'wheel' || part.kind === 'balloon' || part.kind === 'weight') drawCirclePart(ctx, world, part);
    else if (part.kind === 'wreckball') drawWreckball(ctx, world, part);
    else if (part.kind === 'truck') {
      // Bak truk digambar dari titik bodi.
      const pts = part.pts.map((i) => world.points[i]);
      if (pts.every(Boolean)) {
        ctx.fillStyle = '#d35400';
        ctx.beginPath();
        ctx.moveTo(pts[2].x, pts[2].y); ctx.lineTo(pts[3].x, pts[3].y);
        ctx.lineTo(pts[5].x, pts[5].y); ctx.lineTo(pts[4].x, pts[4].y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
        // Teks di tepi ATAS bak (pts[4]/pts[5] = sudut atas) supaya tidak
        // tertutup roda; pts[2]/pts[3] adalah sudut bawah.
        ctx.fillText('TRUK 2 TON', (pts[4].x + pts[5].x) / 2, (pts[4].y + pts[5].y) / 2 + 16);
        ctx.textAlign = 'left';
      }
      for (const wi of [part.pts[0], part.pts[1]]) {
        const p = world.points[wi];
        if (!p) continue;
        ctx.fillStyle = '#22262e';
        ctx.beginPath(); ctx.arc(p.x, p.y, 22, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c8ccd4';
        ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  // Label jurang digambar SETELAH bagian-bagian supaya tidak tertutup
  // truss jembatan; pil gelap di belakang teks agar terbaca di atas puing.
  for (const ob of world.room.obstacles || []) {
    if (ob.kind !== 'gap') continue;
    const cx = (ob.x1 + ob.x2) / 2;
    const cy = ob.y + 60;
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(ob.label).width;
    ctx.fillStyle = 'rgba(10, 14, 22, 0.8)';
    ctx.fillRect(cx - w / 2 - 10, cy - 24, w + 20, 32);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(ob.label, cx, cy);
  }
  // Pratinjau batang saat menyeret (garis putus-putus).
  if (state.drag && state.drag.active) {
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(state.drag.x1, state.drag.y1); ctx.lineTo(state.drag.x2, state.drag.y2); ctx.stroke();
    ctx.setLineDash([]);
    // Label panjang di atas pil gelap supaya terbaca (kuning di langit = hilang).
    // Pil digeser 18px ke atas dari ujung seret (bukan 24px) supaya tidak
    // menyentuh pil "JURANG 9 m" di bawahnya: dasar pil ini di y2-22,
    // tepi atas pil JURANG di y=656 (dunia) — jarak 12px di shot build.
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 14px sans-serif';
    const dragLabel = `${Math.round(Math.hypot(state.drag.x2 - state.drag.x1, state.drag.y2 - state.drag.y1) / 40 * 10) / 10} m`;
    const dragLabelW = ctx.measureText(dragLabel).width;
    ctx.fillStyle = 'rgba(10, 14, 22, 0.8)';
    ctx.fillRect(state.drag.x2 + 4, state.drag.y2 - 42, dragLabelW + 10, 20);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(dragLabel, state.drag.x2 + 9, state.drag.y2 - 27);
  }
  drawParticles(ctx, state.particles);
  // Ledakan: cincin membesar.
  for (const b of state.bombs) {
    ctx.strokeStyle = `rgba(255,120,40,${Math.max(0, 1 - b.t)})`;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(b.x, b.y, 20 + b.t * 160, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(255,200,60,${Math.max(0, 0.8 - b.t)})`;
    ctx.beginPath(); ctx.arc(b.x, b.y, 34 - b.t * 20, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  drawCanvasHud(ctx, state);
}
