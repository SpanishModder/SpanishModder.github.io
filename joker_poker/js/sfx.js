/* =========================================================
   EFECTOS DE SONIDO sintetizados con WebAudio (sin archivos)
   ========================================================= */

const SFX = (() => {
  let ac = null, master = null;
  // volumen 0..10 (0 = silencio). 7 equivale al volumen de antes.
  let vol = Number.isInteger(+localStorage.jpVol) && localStorage.jpVol !== "" ? Math.max(0, Math.min(10, +localStorage.jpVol))
    : localStorage.jpMute === "1" ? 0 : 7;
  let muted = vol === 0;
  const gainOf = v => (v / 10) * 0.7;

  function ctx() {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      ac = new A();
      master = ac.createGain();
      master.gain.value = gainOf(vol);
      master.connect(ac.destination);
    }
    if (ac.state === "suspended") ac.resume();
    return ac;
  }
  // desbloquear audio con el primer gesto del usuario
  ["pointerdown", "keydown"].forEach(e => addEventListener(e, ctx, { once: false, passive: true }));

  function tone(freq, dur, { type = "square", vol = 0.2, at = 0, slide = 0, attack = 0.005 } = {}) {
    const a = ctx(); if (!a || muted) return;
    const t = a.currentTime + at;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, { vol = 0.2, at = 0, freq = 2000, q = 1, type = "bandpass" } = {}) {
    const a = ctx(); if (!a || muted) return;
    const t = a.currentTime + at;
    const len = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = a.createBufferSource(); s.buffer = buf;
    const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = a.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t);
  }

  const S = {
    deal(at = 0) { noise(0.07, { at, freq: 3200, q: 0.8, vol: 0.35 }); tone(900, 0.04, { at, type: "triangle", vol: 0.05, slide: 0.6 }); },
    flip(at = 0) { noise(0.05, { at, freq: 4500, q: 1.2, vol: 0.3 }); tone(600, 0.06, { at, type: "triangle", vol: 0.08, slide: 1.8 }); },
    chip(at = 0) {
      const f = 2400 + Math.random() * 900;
      tone(f, 0.08, { at, type: "sine", vol: 0.12 });
      tone(f * 1.48, 0.06, { at: at + 0.012, type: "sine", vol: 0.07 });
      noise(0.03, { at, freq: 6000, q: 2, vol: 0.12 });
    },
    chips(n = 4) { for (let i = 0; i < n; i++) S.chip(i * 0.045 + Math.random() * 0.02); },
    click() { tone(520, 0.05, { type: "square", vol: 0.07, slide: 1.5 }); },
    hover() { tone(880, 0.025, { type: "triangle", vol: 0.03 }); },
    check() { noise(0.05, { freq: 300, type: "lowpass", vol: 0.5 }); noise(0.05, { at: 0.11, freq: 300, type: "lowpass", vol: 0.5 }); },
    fold() { noise(0.18, { freq: 1500, q: 0.5, vol: 0.25 }); tone(300, 0.15, { type: "triangle", vol: 0.06, slide: 0.5 }); },
    turn() { [660, 880].forEach((f, i) => tone(f, 0.12, { at: i * 0.09, type: "triangle", vol: 0.15 })); },
    tick() { tone(1200, 0.03, { type: "square", vol: 0.05 }); },
    allin() { tone(110, 0.5, { type: "sawtooth", vol: 0.12, slide: 2.5 }); S.chips(8); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, { at: i * 0.075, type: "square", vol: 0.09 })); setTimeout(() => S.chips(6), 250); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.22, { at: i * 0.12, type: "triangle", vol: 0.12 })); },
    pop() { tone(300, 0.08, { type: "square", vol: 0.08, slide: 3 }); },
    mult() { tone(200, 0.25, { type: "sawtooth", vol: 0.08, slide: 4 }); }
  };

  return {
    ...S,
    get muted() { return muted; },
    get volume() { return vol; },
    setVolume(v) {
      vol = Math.max(0, Math.min(10, Math.round(v)));
      muted = vol === 0;
      localStorage.jpVol = vol;
      localStorage.removeItem("jpMute");
      if (master) master.gain.value = gainOf(vol);
      return vol;
    }
  };
})();
