// Música ambiente gerada na hora: de tempos em tempos toca um trecho calmo (acordes longos + notas soltas
// com eco), e depois fica em silêncio um pouco. De dia é alegre (maior); à noite, mais grave e misteriosa (menor).
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// progressões (notas MIDI dos acordes) e escala das melodias
const DAY = {
  chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67], [65, 69, 72, 76], [62, 65, 69, 72]],
  scale: [72, 74, 76, 79, 81, 84, 86, 88], tempo: 2.6,
};
const NIGHT = {
  chords: [[57, 60, 64, 67], [53, 57, 60, 64], [50, 53, 57, 60], [52, 55, 59, 64], [48, 52, 55, 59]],
  scale: [69, 72, 74, 76, 79, 81, 84], tempo: 3.4,
};

export class Music {
  constructor(audio) {
    this.audio = audio;
    this.volume = 0.5;
    this.wait = rnd(20, 45); // primeiro trecho logo no começo
    this.playing = 0;
  }

  setVolume(v) {
    this.volume = v;
    if (this.out) this.out.gain.setTargetAtTime(v * 0.5, this.audio.ctx.currentTime, 0.3);
  }

  _setup() {
    const ctx = this.audio.ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.volume * 0.5;
    // eco suave (atraso com realimentação)
    const delay = ctx.createDelay(1.5); delay.delayTime.value = 0.42;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    delay.connect(lp).connect(fb).connect(delay);
    this.wet = ctx.createGain(); this.wet.gain.value = 0.45;
    this.wet.connect(delay); lp.connect(this.out);
    this.out.connect(this.audio.master);
  }

  // nota com envelope; pad = acorde longo e macio; pluck = nota curta tipo harpa
  _note(t, f, dur, kind) {
    const ctx = this.audio.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = kind === 'pad' ? 'sine' : 'triangle';
    o.frequency.value = f;
    if (kind === 'pad') o.detune.value = rnd(-6, 6);
    const peak = kind === 'pad' ? 0.05 : 0.09;
    const a = kind === 'pad' ? dur * 0.35 : 0.01;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (kind === 'pad') g.gain.setValueAtTime(peak, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out); g.connect(this.wet);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _piece(night) {
    const ctx = this.audio.ctx;
    const P = night ? NIGHT : DAY;
    const bars = 8 + Math.floor(Math.random() * 6);
    let t = ctx.currentTime + 0.5;
    let last = pick(P.scale);
    for (let b = 0; b < bars; b++) {
      const ch = pick(P.chords);
      const len = P.tempo * (Math.random() < 0.25 ? 2 : 1);
      for (const n of ch) this._note(t, hz(n - 12), len * 1.25, 'pad');
      // algumas notas soltas da escala, andando perto da anterior
      const notes = Math.floor(rnd(1, night ? 3 : 5));
      for (let k = 0; k < notes; k++) {
        if (Math.random() < 0.3) continue;
        const i = Math.max(0, Math.min(P.scale.length - 1, P.scale.indexOf(last) + Math.floor(rnd(-2, 3))));
        last = P.scale[i];
        this._note(t + (k / notes) * len + rnd(0, 0.15), hz(last), rnd(1.2, 2.4), 'pluck');
      }
      t += len;
    }
    return t - ctx.currentTime;
  }

  // night: 0..1 (1 = noite); quiet: debaixo d'água etc.
  update(dt, night, quiet = false) {
    if (!this.audio.ctx || this.volume <= 0.01) return;
    if (!this.out) this._setup();
    if (this.playing > 0) { this.playing -= dt; return; }
    this.wait -= dt;
    if (this.wait > 0 || quiet) return;
    this.playing = this._piece(night > 0.5);
    this.wait = rnd(80, 200); // silêncio entre os trechos
  }
}
