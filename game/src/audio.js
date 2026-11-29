// RUNTUH — suara WebAudio yang disintesis (tanpa file audio).
// Denting batang, gemuruh runtuh, ledakan, dan bunyi lulus — semua dari
// osilator + noise buffer yang dibuat di tempat. AudioContext dibuat
// malas (butuh gestur pengguna), jadi tidak ada suara sebelum interaksi.
export function createAudio() {
  let ctx = null;
  let enabled = true;
  let noiseBuf = null;

  function ensure() {
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
        const len = ctx.sampleRate * 0.5;
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c || !enabled) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(vol || 0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, vol, lowpass) {
    const c = ensure();
    if (!c || !enabled || !noiseBuf) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass || 1200;
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol || 0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  return {
    /** name: 'place' | 'break' | 'quake' | 'bomb' | 'pass' | 'fail' | 'ball' | 'wind' | 'truck' | 'launch' | 'click' */
    play(name, mag) {
      if (!enabled) return;
      const m = Math.max(0.2, Math.min(1, mag || 0.6));
      if (name === 'place') tone(520, 0.09, 'triangle', 0.12);
      else if (name === 'break') { noise(0.25, 0.25 * m, 900); tone(180, 0.2, 'square', 0.08, 60); }
      else if (name === 'quake') { noise(0.9, 0.3, 500); tone(55, 0.9, 'sine', 0.25, 38); }
      else if (name === 'bomb') { noise(0.7, 0.5, 3000); tone(90, 0.6, 'sine', 0.4, 30); }
      else if (name === 'pass') { tone(523, 0.16, 'sine', 0.18); setTimeout(() => tone(659, 0.16, 'sine', 0.18), 140); setTimeout(() => tone(784, 0.3, 'sine', 0.2), 280); }
      else if (name === 'fail') { tone(220, 0.3, 'sawtooth', 0.12, 110); }
      else if (name === 'ball') tone(140, 0.25, 'sine', 0.2, 90);
      else if (name === 'wind') noise(0.8, 0.15, 2500);
      else if (name === 'truck') tone(110, 0.2, 'square', 0.1, 130);
      else if (name === 'launch') { noise(0.2, 0.2, 1800); tone(300, 0.25, 'sine', 0.15, 700); }
      else if (name === 'click') tone(700, 0.05, 'triangle', 0.08);
    },
    toggle() { enabled = !enabled; return enabled; },
    isEnabled() { return enabled; },
    unlock() { ensure(); },
  };
}
