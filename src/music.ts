// @ts-nocheck
// Ulti arka plan müziği: hazır tarzlar (WebAudio ile üretilir) + kendi dosyaların.
// startMusic(spec, volume, ms) -> { ready, fadeOut(ms), stop(), pause() }
//   spec = "synth:<tarz>"  ya da  bir ses dosyasının URL'si

export const STYLES = [
  { id: "epic", label: "Epik / Sinematik" },
  { id: "trap", label: "Trap / Hip-hop" },
  { id: "synthwave", label: "Synthwave" },
  { id: "rock", label: "Rock / Metal" },
  { id: "tension", label: "Gerilim / Karanlık" },
  { id: "edm", label: "Elektronik / Drop" },
];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const isSynth = (s) => typeof s === "string" && s.startsWith("synth:");

export function musicLabel(spec) {
  if (!spec) return "";
  if (isSynth(spec)) {
    const st = STYLES.find((s) => s.id === spec.slice(6));
    return st ? st.label : spec.slice(6);
  }
  try {
    return decodeURIComponent(spec.split("/").pop()).replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  } catch {
    return spec;
  }
}

/** "Müzik seç" penceresinin içeriği */
export function pickerHtml(files) {
  const row = (attr, label) =>
    `<div class="sound-item"><button class="icon" data-gal="play" ${attr} title="Dinle">▶</button>` +
    `<span>${esc(label)}</span><button data-gal="pick" ${attr}>Seç</button></div>`;
  const synth = STYLES.map((s) => row(`data-synth="${s.id}"`, s.label)).join("");
  const own = files.length
    ? files.map((f) => row(`data-file="${esc(f)}"`, musicLabel(f))).join("")
    : `<div class="empty small">Kendi müziğin için <b>muzikler</b> klasörüne MP3/OGG/WAV koy ve <code>liste.json</code> dosyasına adını ekle.</div>`;
  return `<div class="sound-list"><div class="sec">Hazır tarzlar</div>${synth}<div class="sec">Kendi dosyalarım</div>${own}</div>`;
}

const mid = (m) => 440 * Math.pow(2, (m - 69) / 12);

function engine(ctx, out) {
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i * 2) / 1024 - 1;
    curve[i] = (41 * x) / (1 + 40 * Math.abs(x));
  }

  function envelope(t, dur, vol, a, hold) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + a);
    g.gain.setValueAtTime(Math.max(vol, 0.0002), Math.max(t + a, t + dur * (hold || 0)));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }

  function tone(o) {
    const { t, dur } = o;
    const dets = o.det ? [-o.det, o.det] : [0];
    const env = envelope(t, dur, (o.vol ?? 0.4) / dets.length, o.a ?? 0.004, o.hold);
    let head = env;
    if (o.dist) {
      const sh = ctx.createWaveShaper();
      sh.curve = curve;
      sh.connect(env);
      head = sh;
    }
    if (o.cut) {
      const f = ctx.createBiquadFilter();
      f.type = o.ft || "lowpass";
      f.frequency.setValueAtTime(o.cut, t);
      if (o.cut2) f.frequency.exponentialRampToValueAtTime(o.cut2, t + dur);
      f.connect(head);
      head = f;
    }
    env.connect(out);
    for (const d of dets) {
      const osc = ctx.createOscillator();
      osc.type = o.type || "sine";
      osc.frequency.setValueAtTime(o.f, t);
      if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + dur * (o.glide || 1));
      osc.detune.value = d;
      osc.connect(head);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }

  function noise(o) {
    const { t, dur } = o;
    const src = ctx.createBufferSource();
    src.buffer = nb;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.ft || "highpass";
    f.frequency.setValueAtTime(o.f || 6000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    f.Q.value = o.q || 0.7;
    const env = o.swell
      ? (() => {
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(Math.max(o.vol, 0.0002), t + dur * 0.92);
          g.gain.linearRampToValueAtTime(0, t + dur);
          return g;
        })()
      : envelope(t, dur, o.vol ?? 0.3, o.a ?? 0.002, 0);
    src.connect(f);
    f.connect(env);
    env.connect(out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  const E = {
    tone,
    noise,
    kick: (t, v = 0.9) => {
      tone({ t, dur: 0.3, f: 150, f2: 42, glide: 0.5, vol: v, a: 0.002 });
      noise({ t, dur: 0.02, f: 3000, vol: v * 0.25 });
    },
    snare: (t, v = 0.5) => {
      noise({ t, dur: 0.2, ft: "bandpass", f: 1900, q: 0.9, vol: v });
      tone({ t, dur: 0.12, type: "triangle", f: 200, f2: 120, vol: v * 0.7 });
    },
    clap: (t, v = 0.5) => {
      [0, 0.012, 0.026].forEach((d) => noise({ t: t + d, dur: 0.07, ft: "bandpass", f: 1500, q: 1.2, vol: v * 0.6 }));
      noise({ t: t + 0.03, dur: 0.22, ft: "bandpass", f: 1400, q: 1, vol: v * 0.5 });
    },
    hat: (t, v = 0.2, open = false) => noise({ t, dur: open ? 0.2 : 0.045, f: 7500, vol: v }),
    tom: (t, f = 90, v = 0.7) => tone({ t, dur: 0.38, f, f2: f * 0.55, glide: 0.8, vol: v, a: 0.003 }),
    boom: (t, v = 1) => {
      tone({ t, dur: 1.5, f: 95, f2: 28, glide: 0.9, vol: v, a: 0.003 });
      noise({ t, dur: 1.1, ft: "lowpass", f: 400, f2: 80, vol: v * 0.5 });
    },
    crash: (t, v = 0.3) => noise({ t, dur: 1.7, f: 4500, vol: v, a: 0.003 }),
    riser: (t, len, v = 0.3) => noise({ t, dur: len, ft: "bandpass", f: 300, f2: 6500, q: 1.4, vol: v, swell: true }),
  };
  return E;
}

const chord = (root, minor) => [0, minor ? 3 : 4, 7].map((x) => root + x);

// Her tarz: bpm, init (tek seferlik), step (her 16'lık adım)
const STYLE_FNS = {
  epic: {
    bpm: 96,
    roots: [38, 34, 41, 36],
    init(E, t, total) {
      E.boom(t, 1);
      E.crash(t, 0.32);
      E.tone({ t, dur: total, type: "sawtooth", f: mid(38), det: 7, cut: 420, vol: 0.2, a: 0.5, hold: 0.85 });
      E.tone({ t, dur: total, type: "sawtooth", f: mid(45), det: 7, cut: 380, vol: 0.12, a: 0.7, hold: 0.85 });
      E.riser(t, Math.min(total, 2.2), 0.18);
    },
    step(E, i, t, bar, s, sd) {
      const root = this.roots[bar % 4];
      if (s % 4 === 0) E.tom(t, 72, 0.75);
      if (s === 10 || s === 14) E.tom(t, 100, 0.5);
      if (s === 8) E.clap(t, 0.45);
      if (s === 0) {
        const notes = [root + 12, root + 19, root + 24, root + 27 - (bar % 4 === 0 ? 0 : 1)];
        notes.forEach((n) => E.tone({ t, dur: sd * 6, type: "sawtooth", f: mid(n), det: 9, cut: 1500, cut2: 500, vol: 0.2, a: 0.01, hold: 0.2 }));
      }
      if (s % 2 === 0 && bar >= 0) {
        const sc = [0, 3, 7, 10, 12, 10, 7, 3];
        E.tone({ t, dur: sd * 2.2, type: "triangle", f: mid(root + 36 + sc[(s / 2) % 8]), vol: 0.06, a: 0.005 });
      }
    },
  },
  trap: {
    trim: 0.8,
    bpm: 140,
    roots: [29, 32, 27, 31],
    init(E, t) {
      E.boom(t, 0.9);
      E.crash(t, 0.18);
    },
    step(E, i, t, bar, s, sd) {
      const root = this.roots[bar % 4];
      if (s === 0 || s === 7 || s === 10) E.kick(t, 0.8);
      if (s === 8) E.clap(t, 0.6);
      if (s % 2 === 0) E.hat(t, s === 6 ? 0.1 : 0.22);
      if (s >= 13) E.hat(t, 0.28);
      if (s === 14) E.hat(t, 0.18, true);
      if (s === 0) E.tone({ t, dur: sd * 6, f: mid(root), f2: mid(root) * 0.97, vol: 0.55, a: 0.004, hold: 0.7, dist: true });
      if (s === 10) E.tone({ t, dur: sd * 4, f: mid(root + 12), f2: mid(root + 12) * 0.96, vol: 0.4, a: 0.004, hold: 0.5, dist: true });
      if (s === 3 || s === 11 || s === 14) {
        const sc = [0, 3, 7, 10, 12];
        E.tone({ t, dur: sd * 3, type: "triangle", f: mid(root + 36 + sc[(s + bar) % 5]), vol: 0.14, a: 0.003, cut: 3500 });
      }
    },
  },
  synthwave: {
    bpm: 118,
    roots: [33, 29, 36, 31],
    minor: [true, false, false, false],
    init(E, t) {
      E.boom(t, 0.8);
      E.crash(t, 0.22);
      E.riser(t, 1.2, 0.12);
    },
    step(E, i, t, bar, s, sd) {
      const k = bar % 4;
      const root = this.roots[k];
      if (s % 4 === 0) E.kick(t, 0.75);
      if (s === 4 || s === 12) E.snare(t, 0.5);
      if (s % 4 === 2) E.hat(t, 0.16, true);
      E.tone({ t, dur: sd * 0.95, type: "sawtooth", f: mid(root + (s % 4 === 2 ? 12 : 0)), cut: 700, vol: 0.28, a: 0.003 });
      const c = [0, this.minor[k] ? 3 : 4, 7, 12];
      E.tone({ t, dur: sd * 1.4, type: "sawtooth", f: mid(root + 24 + c[[0, 1, 2, 3, 2, 1, 2, 3][s % 8]]), det: 7, cut: 2600, vol: 0.12, a: 0.004 });
      if (s === 0) chord(root + 24, this.minor[k]).forEach((n) => E.tone({ t, dur: sd * 7, type: "sawtooth", f: mid(n), det: 10, cut: 1800, cut2: 600, vol: 0.14, a: 0.02, hold: 0.3 }));
    },
  },
  rock: {
    trim: 0.55,
    bpm: 152,
    roots: [40, 40, 36, 38],
    init(E, t) {
      E.crash(t, 0.4);
      E.kick(t, 1);
    },
    step(E, i, t, bar, s, sd) {
      const root = this.roots[bar % 4];
      if (s === 0 || s === 2 || s === 8 || s === 10) E.kick(t, 0.85);
      if (s === 4 || s === 12) E.snare(t, 0.7);
      if (s % 2 === 0) E.hat(t, 0.16);
      if (s === 0 && bar % 2 === 0 && i > 0) E.crash(t, 0.25);
      if ([0, 2, 3, 6, 8, 10, 11, 14].includes(s)) {
        const len = s === 0 ? sd * 5 : sd * 1.1;
        [root + 12, root + 19, root + 24].forEach((n) => E.tone({ t, dur: len, type: "sawtooth", f: mid(n), det: 6, cut: 3200, vol: 0.09, a: 0.003, dist: true, hold: 0.6 }));
        E.tone({ t, dur: len, type: "sawtooth", f: mid(root), cut: 500, vol: 0.2, a: 0.003 });
      }
    },
  },
  tension: {
    bpm: 80,
    init(E, t, total) {
      E.boom(t, 1);
      E.tone({ t, dur: total, type: "sawtooth", f: mid(33), det: 5, cut: 180, cut2: 520, vol: 0.28, a: 0.4, hold: 0.9 });
      E.tone({ t, dur: total, type: "sine", f: mid(45), vol: 0.2, a: 0.5, hold: 0.9 });
      E.riser(t, total, 0.3);
    },
    step(E, i, t, bar, s, sd) {
      if (s % 8 === 0) {
        E.kick(t, 0.75);
        E.kick(t + sd * 1.3, 0.5);
      }
      if (s === 0) {
        E.tone({ t, dur: 2.2, f: mid(93), vol: 0.07, a: 0.01 });
        E.tone({ t, dur: 2.2, f: mid(99), vol: 0.05, a: 0.01 });
      }
      if (s % 4 === 2) E.hat(t, 0.07);
      if (s === 12) E.tone({ t, dur: sd * 3, type: "sawtooth", f: mid(45 + (bar % 2) * 1), cut: 700, vol: 0.2, a: 0.01, dist: true });
    },
  },
  edm: {
    bpm: 128,
    roots: [33, 29, 36, 31],
    minor: [true, false, false, false],
    init(E, t, total) {
      E.boom(t, 0.9);
      E.crash(t, 0.3);
      E.riser(t, Math.min(total, 3.4), 0.14);
    },
    step(E, i, t, bar, s, sd) {
      const k = bar % 4;
      const root = this.roots[k];
      if (s % 4 === 0) E.kick(t, 0.95);
      if (s === 4 || s === 12) E.clap(t, 0.55);
      if (s % 4 === 2) E.hat(t, 0.24, true);
      if (s % 4 === 2) {
        E.tone({ t, dur: sd * 3, f: mid(root), vol: 0.55, a: 0.005, hold: 0.6 });
        E.tone({ t, dur: sd * 3, type: "sawtooth", f: mid(root + 12), cut: 600, vol: 0.18, a: 0.005 });
      }
      if ([0, 3, 6, 10].includes(s)) {
        chord(root + 24, this.minor[k]).forEach((n) => E.tone({ t, dur: sd * 1.8, type: "sawtooth", f: mid(n), det: 14, cut: 3800, vol: 0.13, a: 0.004 }));
      }
    },
  },
};

function synth(id, volume, ms) {
  const S = STYLE_FNS[id];
  if (!S) return null;
  let ctx;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    return null;
  }
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(ctx.destination);
  const E = engine(ctx, master);
  const ready = ctx.resume().then(() => ctx.state === "running", () => false);

  const t0 = ctx.currentTime + 0.05;
  master.gain.setValueAtTime(0, t0);
  master.gain.linearRampToValueAtTime(volume * (S.trim || 1), t0 + 0.06);

  const total = ms / 1000;
  const sd = 60 / S.bpm / 4;
  S.init(E, t0, total);
  const steps = Math.ceil(total / sd) + 1;
  for (let i = 0; i < steps; i++) S.step(E, i, t0 + i * sd, Math.floor(i / 16), i % 16, sd);

  let closed = false;
  const ctl = {
    ready,
    fadeOut(msec = 600) {
      if (closed) return;
      const n = ctx.currentTime;
      master.gain.cancelScheduledValues(n);
      master.gain.setValueAtTime(master.gain.value, n);
      master.gain.linearRampToValueAtTime(0, n + msec / 1000);
    },
    stop() {
      if (closed) return;
      closed = true;
      try {
        ctx.close();
      } catch {}
    },
    pause() {
      ctl.fadeOut(120);
      setTimeout(ctl.stop, 160);
    },
  };
  return ctl;
}

function fileMusic(url, volume) {
  const a = new Audio(url);
  a.volume = 0;
  let timer = 0;
  let closed = false;
  const ramp = (to, msec) => {
    clearInterval(timer);
    const from = a.volume;
    const t0 = performance.now();
    timer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / Math.max(1, msec));
      a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k >= 1) clearInterval(timer);
    }, 40);
  };
  const ready = a.play().then(
    () => {
      ramp(volume, 150);
      return true;
    },
    () => false,
  );
  const ctl = {
    ready,
    fadeOut(msec = 600) {
      if (!closed) ramp(0, msec);
    },
    stop() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      a.pause();
    },
    pause() {
      ctl.stop();
    },
  };
  return ctl;
}

export function startMusic(spec, volume = 0.6, ms = 4200) {
  if (!spec || volume <= 0) return null;
  try {
    return isSynth(spec) ? synth(spec.slice(6), volume, ms) : fileMusic(spec, volume);
  } catch (e) {
    console.warn("[Ajan Yetenekleri] müzik başlatılamadı", e);
    return null;
  }
}
