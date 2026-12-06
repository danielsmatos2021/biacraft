// Sons sintetizados em tempo real com Web Audio (sem arquivos de áudio).
import { B, BLOCKS } from './blocks.js';

// Agrupa blocos por "material sonoro"
const SOUND = {
  [B.GRASS]: 'grass', [B.DIRT]: 'dirt', [B.STONE]: 'stone', [B.SAND]: 'sand', [B.LOG]: 'wood',
  [B.LEAVES]: 'leaves', [B.PLANKS]: 'wood', [B.COBBLE]: 'stone', [B.GLASS]: 'glass', [B.SNOW]: 'snow',
  [B.BRICK]: 'stone', [B.WATER]: 'water', [B.GRAVEL]: 'gravel', [B.TABLE]: 'wood', [B.WOOL]: 'snow', [B.BOOKSHELF]: 'wood', [B.CHEST]: 'wood', [B.TORCH]: 'wood', [B.SANDSTONE]: 'sand', [B.CACTUS]: 'leaves', [B.DEAD_BUSH]: 'leaves',
  [B.TALL_GRASS]: 'leaves', [B.FLOWER_RED]: 'leaves', [B.FLOWER_YELLOW]: 'leaves',
  [B.DARK_PLANKS]: 'wood', [B.LIGHT_PLANKS]: 'wood', [B.NOTE]: 'wood', [B.PUMPKIN]: 'wood', [B.JACK_O_LANTERN]: 'wood', [B.MELON]: 'wood',
  [B.HAY]: 'grass', [B.LAMP]: 'glass', [B.ICE]: 'glass', [B.BOUNCE]: 'snow', [B.RAINBOW]: 'snow',
  [B.MUSHROOM_RED]: 'leaves', [B.MUSHROOM_BROWN]: 'leaves', [B.FLOWER_BLUE]: 'leaves', [B.FLOWER_PINK]: 'leaves', [B.FLOWER_WHITE]: 'leaves',
};
for (let i = 0; i < 10; i++) SOUND[B.WOOL_C + i] = 'snow';
for (let i = 0; i < 6; i++) SOUND[B.GLASS_C + i] = 'glass';
export const soundOf = (block) => SOUND[block] || BLOCKS[block]?.sound || (block >= 31 && block <= 37 ? 'water' : 'stone');

const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = (a, b) => Math.floor(rnd(a, b + 1));

export class Audio {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.underwater = false;
  }

  // precisa ser chamado num gesto do usuário (clique)
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.master.connect(this.muffle).connect(ctx.destination);

    // buffers de ruído
    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0);
    for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const br = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; br[i] = last * 3.5; }

    this._startAmbience();
  }

  // chuva contínua (vol 0..1; abafada sob um teto) e trovão
  setRain(vol, covered = false) {
    if (!this.ctx) return;
    if (!this.rain) {
      const ctx = this.ctx;
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(hp).connect(lp).connect(g).connect(this.master);
      src.start();
      this.rain = { g, lp };
    }
    const t = this.ctx.currentTime;
    this.rain.g.gain.setTargetAtTime(vol * 0.22, t, 0.6);
    this.rain.lp.frequency.setTargetAtTime(covered ? 900 : 3500, t, 0.4);
  }
  thunder(dist = 0.5) {
    if (!this.ctx) return;
    const v = 1 - dist * 0.6, delay = dist * 2.5;
    this._noise({ t: delay, dur: 0.25, type: 'lowpass', freq: 2500 * v, gain: 0.5 * v * (1 - dist), attack: 0.005 });
    for (let i = 0; i < 6; i++) this._noise({ t: delay + 0.1 + i * rnd(0.2, 0.5), dur: rnd(0.8, 1.6), type: 'lowpass', freq: rnd(120, 260), q: 0.7, gain: 0.55 * v, attack: 0.08, buffer: 'brown' });
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  setUnderwater(on) {
    if (!this.ctx || on === this.underwater) return;
    this.underwater = on;
    this.muffle.frequency.setTargetAtTime(on ? 600 : 20000, this.ctx.currentTime, 0.08);
  }

  // ---------- primitivas ----------
  _noise({ t = 0, dur = 0.1, type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.003, buffer = 'white', sweep = 0, pan = 0 }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + t;
    const src = ctx.createBufferSource();
    src.buffer = buffer === 'brown' ? this.brown : this.white;
    src.playbackRate.value = rnd(0.9, 1.1);
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    src.connect(f).connect(g);
    out.connect(this.master);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  _tone({ t = 0, dur = 0.1, freq = 200, end = 0, gain = 0.3, type = 'sine', attack = 0.002 }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + t;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (end) o.frequency.exponentialRampToValueAtTime(end, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  // ---------- passos ----------
  step(mat, loud = 1) {
    if (!this.ctx) return;
    const v = 0.35 * loud * rnd(0.8, 1.1);
    const p = rnd(0.9, 1.12);
    switch (mat) {
      case 'grass':
        this._noise({ dur: 0.13, type: 'bandpass', freq: 2600 * p, q: 0.7, gain: v * 0.7 });
        this._noise({ t: 0.02, dur: 0.1, type: 'highpass', freq: 5000, gain: v * 0.25 });
        this._noise({ dur: 0.06, type: 'lowpass', freq: 300, gain: v * 0.5, buffer: 'brown' });
        break;
      case 'dirt':
        this._noise({ dur: 0.12, type: 'lowpass', freq: 900 * p, q: 1, gain: v * 0.9 });
        this._noise({ dur: 0.07, type: 'bandpass', freq: 2200 * p, q: 1.2, gain: v * 0.3 });
        break;
      case 'gravel':
        for (let i = 0; i < 7; i++) this._noise({ t: rnd(0, 0.08), dur: rnd(0.02, 0.05), type: 'bandpass', freq: rnd(1800, 4200), q: 3, gain: v * 0.45 });
        this._noise({ dur: 0.1, type: 'lowpass', freq: 600, gain: v * 0.6 });
        break;
      case 'sand':
        this._noise({ dur: 0.2, type: 'highpass', freq: 3200 * p, gain: v * 0.35, attack: 0.03 });
        this._noise({ dur: 0.15, type: 'lowpass', freq: 500, gain: v * 0.4, attack: 0.02 });
        break;
      case 'snow':
        for (let i = 0; i < 5; i++) this._noise({ t: rnd(0, 0.1), dur: rnd(0.03, 0.06), type: 'bandpass', freq: rnd(1200, 2400), q: 2, gain: v * 0.45 });
        this._noise({ dur: 0.18, type: 'lowpass', freq: 1200, gain: v * 0.35, attack: 0.02 });
        break;
      case 'wood':
        this._tone({ dur: 0.09, freq: 190 * p, end: 120, gain: v * 0.6 });
        this._noise({ dur: 0.08, type: 'bandpass', freq: 600 * p, q: 5, gain: v * 0.9 });
        this._noise({ dur: 0.03, type: 'highpass', freq: 3000, gain: v * 0.2 });
        break;
      case 'leaves':
        this._noise({ dur: 0.22, type: 'highpass', freq: 2500 * p, gain: v * 0.4, attack: 0.02 });
        break;
      case 'glass':
        this._noise({ dur: 0.04, type: 'highpass', freq: 3500, gain: v * 0.4 });
        this._tone({ dur: 0.12, freq: 2400 * p, gain: v * 0.08 });
        break;
      case 'water':
        this._noise({ dur: 0.3, type: 'lowpass', freq: 1400 * p, sweep: 0.3, gain: v * 0.8, attack: 0.02 });
        this._noise({ t: 0.05, dur: 0.15, type: 'bandpass', freq: 3000, q: 2, gain: v * 0.2 });
        break;
      default: // pedra
        this._tone({ dur: 0.06, freq: 130 * p, end: 70, gain: v * 0.5 });
        this._noise({ dur: 0.05, type: 'bandpass', freq: 1900 * p, q: 1.5, gain: v * 0.7 });
        this._noise({ dur: 0.03, type: 'highpass', freq: 4500, gain: v * 0.2 });
    }
  }

  // ---------- quebrar ----------
  breakBlock(mat) {
    if (!this.ctx) return;
    const v = 0.55;
    switch (mat) {
      case 'glass':
        this._noise({ dur: 0.35, type: 'highpass', freq: 2500, gain: v * 0.6 });
        for (let i = 0; i < 14; i++) this._tone({ t: rnd(0, 0.25), dur: rnd(0.05, 0.2), freq: rnd(2000, 6500), gain: v * 0.06 });
        break;
      case 'wood':
        this._noise({ dur: 0.18, type: 'bandpass', freq: 450, q: 3, gain: v });
        this._tone({ dur: 0.15, freq: 160, end: 80, gain: v * 0.5 });
        for (let i = 0; i < 4; i++) this._noise({ t: rnd(0.02, 0.15), dur: 0.04, type: 'bandpass', freq: rnd(1500, 3000), q: 4, gain: v * 0.3 });
        break;
      case 'leaves':
        this._noise({ dur: 0.35, type: 'highpass', freq: 2000, gain: v * 0.5, attack: 0.01 });
        this._noise({ t: 0.05, dur: 0.25, type: 'bandpass', freq: 4000, q: 1, gain: v * 0.25 });
        break;
      case 'grass': case 'dirt': case 'sand': case 'snow': case 'gravel':
        this.step(mat, 1.6);
        this._noise({ dur: 0.25, type: 'lowpass', freq: 700, gain: v * 0.6, buffer: 'brown', attack: 0.005 });
        for (let i = 0; i < 6; i++) this._noise({ t: rnd(0.03, 0.25), dur: rnd(0.02, 0.05), type: 'bandpass', freq: rnd(800, 2500), q: 2, gain: v * 0.25 });
        break;
      default: // pedra: impacto + desmoronamento
        this._tone({ dur: 0.12, freq: 110, end: 55, gain: v * 0.7 });
        this._noise({ dur: 0.12, type: 'bandpass', freq: 1500, q: 1, gain: v * 0.9 });
        for (let i = 0; i < 9; i++) this._noise({ t: rnd(0.04, 0.35), dur: rnd(0.02, 0.06), type: 'bandpass', freq: rnd(1200, 4000), q: 3, gain: v * rnd(0.15, 0.4) });
    }
  }

  place(mat) {
    if (!this.ctx) return;
    this.step(mat, 1.5);
    this._tone({ dur: 0.07, freq: 120, end: 70, gain: 0.25 });
  }

  // golpe no ar
  whoosh() {
    if (!this.ctx) return;
    this._noise({ dur: 0.18, type: 'bandpass', freq: 900, q: 0.8, sweep: 2.5, gain: 0.08, attack: 0.05 });
  }

  jump(mat) { this.step(mat, 0.8); }
  land(mat, strength) { this.step(mat, 1 + Math.min(1.5, strength)); }

  splash(big = false) {
    if (!this.ctx) return;
    this._noise({ dur: big ? 0.6 : 0.35, type: 'lowpass', freq: 2500, sweep: 0.2, gain: big ? 0.6 : 0.3, attack: 0.01 });
    for (let i = 0; i < (big ? 10 : 4); i++) this._tone({ t: rnd(0.02, 0.3), dur: 0.05, freq: rnd(600, 1600), end: rnd(1800, 3000), gain: 0.04 });
  }

  pickup() {
    if (!this.ctx) return;
    this._tone({ dur: 0.08, freq: 700, end: 1100, gain: 0.08, type: 'triangle' });
  }

  // golpe enquanto minera (mais curto e baixo que a quebra)
  hit(mat) {
    if (!this.ctx) return;
    const v = 0.28;
    switch (mat) {
      case 'wood':
        this._noise({ dur: 0.07, type: 'bandpass', freq: rnd(380, 520), q: 4, gain: v });
        this._tone({ dur: 0.07, freq: rnd(150, 190), end: 100, gain: v * 0.4 });
        break;
      case 'stone': case 'glass':
        this._tone({ dur: 0.05, freq: rnd(900, 1300), end: 600, gain: v * 0.25, type: 'triangle' });
        this._noise({ dur: 0.06, type: 'bandpass', freq: rnd(1800, 2600), q: 2, gain: v * 0.9 });
        break;
      case 'leaves':
        this._noise({ dur: 0.12, type: 'highpass', freq: 2500, gain: v * 0.6 });
        break;
      default:
        this.step(mat, 0.9);
    }
  }
  // voz: oscilador dente-de-serra com vibrato passando por formantes
  _voice({ t = 0, dur = 0.6, f0 = 120, f1 = 0, vib = 0, vibDepth = 0, formants = [[700, 4, 1]], gain = 0.2, attack = 0.05, type = 'sawtooth' }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + t;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    if (vib) {
      const l = ctx.createOscillator(); l.frequency.value = vib;
      const lg = ctx.createGain(); lg.gain.value = vibDepth;
      l.connect(lg).connect(o.frequency); l.start(t0); l.stop(t0 + dur + 0.05);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.setValueAtTime(gain, t0 + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    for (const [f, q, k] of formants) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const fg = ctx.createGain(); fg.gain.value = k;
      o.connect(bp).connect(fg).connect(g);
    }
    g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  // vol: 0..1 (distância); hurt: grito de dor
  animal(type, vol = 1, hurt = false) {
    if (!this.ctx || vol <= 0.02) return;
    const v = vol * (hurt ? 1.2 : 1);
    const p = hurt ? 1.25 : rnd(0.9, 1.1);
    if (type === 'cow') {
      this._voice({ dur: hurt ? 0.5 : 1.3, f0: 115 * p, f1: 85 * p, vib: 5, vibDepth: 2, attack: 0.15,
        formants: [[420, 3, 1.4], [900, 5, 0.6], [2400, 6, 0.15]], gain: 0.35 * v });
    } else if (type === 'pig') {
      const n = hurt ? 1 : rndi(2, 3);
      for (let i = 0; i < n; i++) {
        this._voice({ t: i * 0.2, dur: 0.16, f0: 170 * p, f1: 120 * p, attack: 0.01, formants: [[650, 4, 1.2], [1500, 6, 0.5]], gain: 0.3 * v });
        this._noise({ t: i * 0.2, dur: 0.14, type: 'bandpass', freq: 500, q: 2, gain: 0.25 * v, buffer: 'brown' });
      }
    } else if (type === 'sheep') {
      this._voice({ dur: hurt ? 0.4 : 0.9, f0: 260 * p, f1: 230 * p, vib: 9, vibDepth: 18, attack: 0.05,
        formants: [[750, 4, 1.2], [1250, 6, 0.6], [2700, 8, 0.2]], gain: 0.28 * v });
    } else if (type === 'chicken') {
      const n = hurt ? 2 : rndi(2, 4);
      for (let i = 0; i < n; i++) {
        this._voice({ t: i * rnd(0.11, 0.16), dur: 0.08, f0: 900 * p, f1: 650 * p, attack: 0.005, type: 'square',
          formants: [[1800, 5, 1], [3200, 6, 0.4]], gain: 0.12 * v });
      }
    } else if (type === 'shade') {
      // sussurro grave e arrastado
      this._voice({ dur: hurt ? 0.4 : 1.6, f0: 70 * p, f1: 55 * p, vib: 3, vibDepth: 4, attack: 0.4, formants: [[300, 3, 1.2], [700, 4, 0.5]], gain: 0.22 * v });
      this._noise({ dur: hurt ? 0.4 : 1.4, type: 'bandpass', freq: 900, q: 1, gain: 0.12 * v });
    } else if (type === 'dog') {
      // au-au
      const n = hurt ? 1 : rndi(1, 2);
      for (let i = 0; i < n; i++) {
        this._voice({ t: i * 0.22, dur: 0.13, f0: 330 * p, f1: 210 * p, attack: 0.008, formants: [[700, 4, 1.3], [1600, 6, 0.6]], gain: 0.32 * v });
        this._noise({ t: i * 0.22, dur: 0.06, type: 'bandpass', freq: 1200, q: 2, gain: 0.12 * v });
      }
    } else if (type === 'cat') {
      // miau
      this._voice({ dur: hurt ? 0.3 : 0.6, f0: 520 * p, f1: 420 * p, vib: 6, vibDepth: 25, attack: 0.06, formants: [[900, 5, 1.2], [2200, 7, 0.5]], gain: 0.2 * v });
    } else if (type === 'mud') {
      // "glub" molhado
      for (let i = 0; i < (hurt ? 1 : 2); i++) {
        this._voice({ t: i * 0.18, dur: 0.14, f0: 140 * p, f1: 260 * p, attack: 0.01, type: 'sine', formants: [[400, 3, 1.5]], gain: 0.3 * v });
        this._noise({ t: i * 0.18, dur: 0.1, type: 'lowpass', freq: 600, q: 1, gain: 0.2 * v, buffer: 'brown' });
      }
    }
  }
  // mastigar (uma mordida) e engolir
  bite() {
    if (!this.ctx) return;
    this._noise({ dur: 0.12, type: 'bandpass', freq: rnd(700, 1100), q: 1.5, gain: 0.35, buffer: 'brown' });
    for (let i = 0; i < 3; i++) this._noise({ t: rnd(0, 0.08), dur: 0.03, type: 'bandpass', freq: rnd(1800, 3500), q: 3, gain: 0.15 });
  }
  gulp() {
    if (!this.ctx) return;
    this._tone({ dur: 0.18, freq: 220, end: 120, gain: 0.25 });
    this._tone({ t: 0.12, dur: 0.2, freq: 180, end: 300, gain: 0.12, type: 'triangle' });
  }
  hurt() {
    if (!this.ctx) return;
    this._noise({ dur: 0.25, type: 'lowpass', freq: 500, gain: 0.5, buffer: 'brown' });
    this._tone({ dur: 0.2, freq: 180, end: 110, gain: 0.25, type: 'triangle' });
  }
  toolBreak() {
    if (!this.ctx) return;
    this._noise({ dur: 0.15, type: 'bandpass', freq: 1200, q: 2, gain: 0.5 });
    this._tone({ dur: 0.3, freq: 700, end: 220, gain: 0.12, type: 'triangle' });
    for (let i = 0; i < 5; i++) this._noise({ t: rnd(0.05, 0.3), dur: 0.03, type: 'bandpass', freq: rnd(1500, 4000), q: 4, gain: 0.2 });
  }
  craft() {
    if (!this.ctx) return;
    this._noise({ dur: 0.12, type: 'bandpass', freq: 500, q: 3, gain: 0.25 });
    this._tone({ t: 0.05, dur: 0.12, freq: 600, end: 900, gain: 0.07, type: 'triangle' });
    this._tone({ t: 0.12, dur: 0.15, freq: 900, end: 1300, gain: 0.06, type: 'triangle' });
  }

  // bloco musical: nota da escala de Dó maior; o timbre depende do bloco de baixo
  note(semitones, timbre = 'wood') {
    if (!this.ctx) return;
    const freq = 261.63 * Math.pow(2, semitones / 12);
    if (timbre === 'bell') {
      this._tone({ dur: 1.4, freq, gain: 0.22, type: 'sine' });
      this._tone({ dur: 0.9, freq: freq * 2.01, gain: 0.07, type: 'sine' });
    } else if (timbre === 'stone') {
      this._tone({ dur: 0.35, freq, gain: 0.12, type: 'square', attack: 0.004 });
      this._tone({ dur: 0.25, freq: freq / 2, gain: 0.1, type: 'triangle' });
    } else {
      this._tone({ dur: 0.7, freq, gain: 0.26, type: 'triangle', attack: 0.003 });
      this._tone({ dur: 0.25, freq: freq * 2, gain: 0.05, type: 'sine' });
    }
  }

  // bloco saltitante
  boing() {
    if (!this.ctx) return;
    this._tone({ dur: 0.35, freq: 180, end: 520, gain: 0.18, type: 'sine' });
    this._tone({ t: 0.05, dur: 0.25, freq: 360, end: 900, gain: 0.06, type: 'triangle' });
  }

  click() {
    if (!this.ctx) return;
    this._noise({ dur: 0.03, type: 'bandpass', freq: 2500, q: 2, gain: 0.15 });
  }

  // ---------- ambiente ----------
  _startAmbience() {
    const ctx = this.ctx;
    // vento: ruído marrom filtrado com variação lenta
    const src = ctx.createBufferSource();
    src.buffer = this.brown; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 250;
    lfo.connect(lfoG).connect(f.frequency);
    src.connect(f).connect(this.windGain).connect(this.master);
    src.start(); lfo.start();
    this.birdT = 3;
  }

  // altitude em metros, day 0..1
  updateAmbience(dt, { day, altitude, underwater }) {
    if (!this.ctx) return;
    const wind = 0.03 + Math.min(0.12, Math.max(0, altitude - 50) * 0.003);
    this.windGain.gain.setTargetAtTime(underwater ? 0.01 : wind, this.ctx.currentTime, 0.5);
    this.birdT -= dt;
    if (this.birdT <= 0) {
      this.birdT = rnd(3, 9);
      if (day > 0.6 && !underwater && altitude < 90) this._bird();
      else if (day < 0.2 && !underwater) this._cricket();
    }
  }

  _bird() {
    const base = rnd(2200, 3800), n = 2 + Math.floor(Math.random() * 4);
    let t = 0;
    for (let i = 0; i < n; i++) {
      const d = rnd(0.06, 0.14);
      this._tone({ t, dur: d, freq: base * rnd(0.85, 1.1), end: base * rnd(1.1, 1.5), gain: 0.025 });
      t += d + rnd(0.03, 0.1);
    }
  }

  _cricket() {
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 4; i++) this._tone({ t: k * 0.35 + i * 0.045, dur: 0.03, freq: 4300, gain: 0.012, type: 'triangle' });
  }
}
