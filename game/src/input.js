// RUNTUH — input mouse + keyboard: seret pasang batang, klik pasang bagian,
// scroll zoom, seret kanan geser kamera, undo/redo, dan tombol keyboard.
// Semua posisi diubah ke koordinat dunia lewat kamera (pan/zoom).
import { addBeam, addBox, addRope, addWheel, addBalloon, addWeight, eraseAt } from './parts.js';
import { detonateBomb } from './tools.js';

const GRID = 20;

export function createInput(canvas, state) {
  const input = {
    drag: null, // { x1, y1, x2, y2, active, button }
    pan: null, // { sx, sy, cx, cy }
    hover: { x: 0, y: 0 },
  };

  function toWorld(ev) {
    const rect = canvas.getBoundingClientRect();
    const sx = (ev.clientX - rect.left) * (canvas.width / rect.width);
    const sy = (ev.clientY - rect.top) * (canvas.height / rect.height);
    const cam = state.camera;
    return { x: sx / cam.zoom + cam.x, y: sy / cam.zoom + cam.y };
  }

  function snap(v) {
    return state.snap ? Math.round(v / GRID) * GRID : v;
  }

  function placeAt(x, y) {
    const tool = state.buildTool;
    const mat = state.material;
    if (tool === 'box') {
      state.pushUndo();
      addBox(state.world, snap(x), snap(y), 60, mat === 'tali' ? 'beton' : mat);
      state.afterBuild('Kotak dipasang.');
    } else if (tool === 'wheel') {
      state.pushUndo();
      addWheel(state.world, snap(x), snap(y), 22);
      state.afterBuild('Roda dipasang.');
    } else if (tool === 'balloon') {
      state.pushUndo();
      addBalloon(state.world, snap(x), snap(y));
      state.afterBuild('Balon dipasang — hati-hati, dia menarik ke atas!');
    } else if (tool === 'weight') {
      state.pushUndo();
      addWeight(state.world, snap(x), snap(y));
      state.afterBuild('Pemberat 500 kg dipasang.');
    } else if (tool === 'erase') {
      state.pushUndo();
      const n = eraseAt(state.world, x, y, 40);
      state.afterBuild(n > 0 ? `${n} bagian dihapus.` : 'Tidak ada bagian di situ.');
    }
  }

  canvas.addEventListener('pointerdown', (ev) => {
    canvas.setPointerCapture(ev.pointerId);
    const w = toWorld(ev);
    if (ev.button === 2 || ev.button === 1) {
      input.pan = { sx: ev.clientX, sy: ev.clientY, cx: state.camera.x, cy: state.camera.y };
      return;
    }
    if (state.mode === 'test' && state.buildTool === 'erase') {
      // Bom di mode uji: klik kanan? tidak — klik biasa meledak.
    }
    if (state.mode === 'test') {
      // Di mode uji, klik = bom (alat uji aktif) atau seret bola penghancur.
      if (state.testTool === 'bomb') {
        state.pushUndo();
        detonateBomb(state, w.x, w.y);
        return;
      }
      // Seret titik terdekat (bola penghancur / bagian) untuk interaksi langsung.
      const p = nearestPoint(state.world, w.x, w.y, 60);
      if (p >= 0) input.drag = { point: p, active: true, grab: true };
      return;
    }
    if (state.buildTool === 'beam' || state.buildTool === 'rope') {
      input.drag = { x1: snap(w.x), y1: snap(w.y), x2: snap(w.x), y2: snap(w.y), active: true };
    } else {
      placeAt(w.x, w.y);
    }
  });

  canvas.addEventListener('pointermove', (ev) => {
    const w = toWorld(ev);
    input.hover = w;
    if (input.pan) {
      const rect = canvas.getBoundingClientRect();
      const kx = canvas.width / rect.width;
      const ky = canvas.height / rect.height;
      state.camera.x = input.pan.cx - (ev.clientX - input.pan.sx) * kx / state.camera.zoom;
      state.camera.y = input.pan.cy - (ev.clientY - input.pan.sy) * ky / state.camera.zoom;
      return;
    }
    if (input.drag && input.drag.grab) {
      const p = state.world.points[input.drag.point];
      if (p && !p.pinned) {
        p.x = w.x; p.y = w.y; p.px = w.x; p.py = w.y;
      }
      return;
    }
    if (input.drag && input.drag.active) {
      input.drag.x2 = snap(w.x);
      input.drag.y2 = snap(w.y);
      state.drag = input.drag;
    }
  });

  canvas.addEventListener('pointerup', (ev) => {
    if (input.pan) { input.pan = null; return; }
    if (input.drag && input.drag.grab) { input.drag = null; return; }
    if (input.drag && input.drag.active) {
      const d = input.drag;
      const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
      if (len >= 24) {
        state.pushUndo();
        if (state.buildTool === 'rope') {
          addRope(state.world, d.x1, d.y1, d.x2, d.y2);
          state.afterBuild(`Tali ${(len / 40).toFixed(1)} m dipasang.`);
        } else {
          addBeam(state.world, d.x1, d.y1, d.x2, d.y2, state.material, false);
          state.afterBuild(`Batang ${(len / 40).toFixed(1)} m dipasang.`);
        }
      }
      input.drag = null;
      state.drag = null;
    }
  });

  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const w = toWorld(ev);
    const old = state.camera.zoom;
    const next = Math.max(0.5, Math.min(2.2, old * (ev.deltaY < 0 ? 1.12 : 0.89)));
    state.camera.x = w.x - (w.x - state.camera.x) * (old / next);
    state.camera.y = w.y - (w.y - state.camera.y) * (old / next);
    state.camera.zoom = next;
  }, { passive: false });

  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  window.addEventListener('keydown', (ev) => {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    if (ev.code === 'Space') { ev.preventDefault(); state.toggleMode(); }
    else if (ev.code === 'KeyB') state.setMode('build');
    else if (ev.code === 'KeyR') state.resetRoom();
    else if (ev.code === 'KeyM') state.toggleSound();
    else if (ev.code === 'KeyZ' && (ev.ctrlKey || ev.metaKey) && !ev.shiftKey) { ev.preventDefault(); state.undo(); }
    else if ((ev.code === 'KeyY' && (ev.ctrlKey || ev.metaKey)) || (ev.code === 'KeyZ' && (ev.ctrlKey || ev.metaKey) && ev.shiftKey)) {
      ev.preventDefault(); state.redo();
    } else if (ev.code === 'Digit1') state.setMaterial('kayu');
    else if (ev.code === 'Digit2') state.setMaterial('baja');
    else if (ev.code === 'Digit3') state.setMaterial('beton');
    else if (ev.code === 'Digit4') state.setMaterial('tali');
  });

  return input;
}

function nearestPoint(world, x, y, radius) {
  let best = -1;
  let bestD = radius;
  for (let i = 0; i < world.points.length; i += 1) {
    const p = world.points[i];
    if (p.pinned) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
