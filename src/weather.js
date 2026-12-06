// Clima: céu limpo, chuva ou tempestade (com relâmpagos). Neve nas montanhas altas; no deserto não chove.
// As gotas param no primeiro bloco de cima (não chove dentro de casa).
// No multijogador o servidor decide o clima; sozinho, o próprio jogo sorteia.
import * as THREE from 'three';
import { BLOCKS } from './blocks.js';
import { S } from './config.js';

const N = 1600;        // gotas
const R = 16;          // raio da área com chuva (m)
const SNOW_Y = 78;     // acima disso (m) cai neve
const rnd = (a, b) => a + Math.random() * (b - a);

export const WEATHER_NAMES = { clear: 'Céu limpo', rain: 'Chuva', storm: 'Tempestade' };

export class Weather {
  constructor(scene, world, env, audio) {
    this.scene = scene; this.world = world; this.env = env; this.audio = audio;
    this.state = 'clear';
    this.k = 0;           // intensidade atual 0..1 (vai suavemente até o alvo)
    this.auto = true;     // sozinho: sorteia; multijogador: o servidor manda
    this.timer = rnd(240, 600);
    this.thunderT = rnd(6, 15);
    this.onChange = null;

    // chuva: riscos; neve: flocos
    const pos = new Float32Array(N * 2 * 3);
    this.drops = new Float32Array(N * 5); // x, y, z, chão, velocidade
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.45, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false }));
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    scene.add(this.snow);
    this.ready = false;
    this.cols = new Map(); // coluna -> altura do primeiro bloco (cache curto)
  }

  set(state) {
    if (!WEATHER_NAMES[state] || state === this.state) return;
    // a chuva parou: arco-íris por um minuto e meio (aparece só de dia, do lado oposto ao sol)
    if (state === 'clear' && this.state !== 'clear') this.rainbowT = 90;
    this.state = state;
    if (this.onChange) this.onChange(state);
  }
  get target() { return this.state === 'storm' ? 1 : this.state === 'rain' ? 0.65 : 0; }
  // escuro o bastante para monstros aparecerem de dia?
  get dark() { return this.state === 'storm' && this.k > 0.8; }

  // arco-íris: meia-lua colorida longe, oposta ao sol, que some devagar
  _rainbow(dt, cam) {
    if (!this.rainbow) {
      const g = new THREE.RingGeometry(70, 82, 64, 6, 0, Math.PI);
      const cols = [[0.9, 0.2, 0.2], [0.98, 0.55, 0.15], [0.98, 0.9, 0.2], [0.3, 0.8, 0.3], [0.25, 0.5, 0.95], [0.55, 0.3, 0.85]];
      const pos = g.attributes.position, c = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getY(i));
        const k = Math.min(5, Math.max(0, Math.floor(((82 - r) / 12) * 6)));
        c.set(cols[k], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      this.rainbow = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      this.rainbow.frustumCulled = false; this.rainbow.renderOrder = -1;
      this.scene.add(this.rainbow);
    }
    const sd = this.env.sunDir;
    const day = sd && sd.y > 0.05;
    this.rainbowT = Math.max(0, (this.rainbowT || 0) - dt);
    const want = this.rainbowT > 0 && day && this.state === 'clear' ? Math.min(1, this.rainbowT / 15) * 0.42 : 0;
    const m = this.rainbow.material;
    m.opacity += (want - m.opacity) * Math.min(1, dt * 0.8);
    this.rainbow.visible = m.opacity > 0.01;
    if (this.rainbow.visible) {
      const dx = -(sd?.x || 1), dz = -(sd?.z || 0), l = Math.hypot(dx, dz) || 1;
      this.rainbow.position.set(cam.x + (dx / l) * 160, cam.y - 20, cam.z + (dz / l) * 160);
      this.rainbow.lookAt(cam.x, cam.y - 20, cam.z);
    }
  }

  // altura (m) do primeiro bloco que segura a chuva na coluna
  ceiling(x, z, fromY) {
    const bx = Math.floor(x / S), bz = Math.floor(z / S);
    const key = bx * 73856093 ^ bz;
    const c = this.cols.get(key);
    if (c !== undefined) return c;
    let top = -1e9;
    const y0 = Math.floor((fromY + 22) / S), y1 = Math.floor((fromY - 30) / S);
    for (let y = y0; y > y1; y--) {
      const b = this.world.getBlock(bx, y, bz);
      if (b && (BLOCKS[b].solid || BLOCKS[b].liquid)) { top = (y + 1) * S; break; }
    }
    this.cols.set(key, top);
    return top;
  }

  respawn(i, cam, high) {
    const d = this.drops;
    const x = cam.x + rnd(-R, R), z = cam.z + rnd(-R, R);
    const y = cam.y + rnd(high ? 4 : 8, 20);
    d[i * 5] = x; d[i * 5 + 1] = y; d[i * 5 + 2] = z;
    d[i * 5 + 3] = this.ceiling(x, z, cam.y);
    d[i * 5 + 4] = rnd(0.85, 1.15);
  }

  update(dt, cam, biome) {
    // sorteio sozinho: limpo 5–12 min, chuva 2–5 min (1 em 4 vira tempestade)
    if (this.auto) {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (this.state === 'clear') { this.set(Math.random() < 0.25 ? 'storm' : 'rain'); this.timer = rnd(120, 300); }
        else { this.set('clear'); this.timer = rnd(300, 720); }
      }
    }
    this.k += (this.target - this.k) * Math.min(1, dt * 0.25);
    const desert = biome === 'desert';
    const snowy = cam.y > SNOW_Y;
    // deserto: só nublado, sem chuva
    this.env.weather = this.k * (desert ? 0.4 : 1);
    const amount = desert ? 0 : this.k;
    this.cols.clear(); // o mundo muda; recalcula as colunas a cada quadro (só as usadas)

    const showRain = amount > 0.02 && !snowy, showSnow = amount > 0.02 && snowy;
    // para o resto do jogo: está chovendo / nevando forte aqui?
    this.raining = showRain && amount > 0.3; this.snowing = showSnow && amount > 0.3;
    this._rainbow(dt, cam);
    this.rain.visible = showRain; this.snow.visible = showSnow;
    const active = Math.floor(N * Math.min(1, amount));
    if (showRain || showSnow) {
      if (!this.ready) { for (let i = 0; i < N; i++) this.respawn(i, cam, false); this.ready = true; }
      const d = this.drops;
      const rp = this.rain.geometry.attributes.position.array;
      const sp = this.snow.geometry.attributes.position.array;
      const fall = showSnow ? 1.3 : 16;
      const len = 0.45;
      for (let i = 0; i < N; i++) {
        const o = i * 5;
        if (i >= active) { rp.fill(0, i * 6, i * 6 + 6); sp[i * 3 + 1] = -1e5; continue; }
        d[o + 1] -= fall * d[o + 4] * dt;
        if (showSnow) { d[o] += Math.sin(d[o + 1] * 1.3 + i) * dt * 0.4; }
        // passou do chão ou saiu da área: nasce de novo lá em cima
        if (d[o + 1] < d[o + 3] || d[o + 1] < cam.y - 12 || Math.abs(d[o] - cam.x) > R || Math.abs(d[o + 2] - cam.z) > R) this.respawn(i, cam, true);
        if (showRain) {
          rp[i * 6] = d[o]; rp[i * 6 + 1] = d[o + 1]; rp[i * 6 + 2] = d[o + 2];
          rp[i * 6 + 3] = d[o] + 0.03; rp[i * 6 + 4] = d[o + 1] + len; rp[i * 6 + 5] = d[o + 2];
        } else { sp[i * 3] = d[o]; sp[i * 3 + 1] = d[o + 1]; sp[i * 3 + 2] = d[o + 2]; }
      }
      (showRain ? this.rain : this.snow).geometry.attributes.position.needsUpdate = true;
    } else this.ready = false;

    // som: chuva (abafada embaixo de um teto)
    const covered = this.ceiling(cam.x, cam.z, cam.y) > cam.y;
    this.audio.setRain(showRain ? amount : 0, covered);
    this.cols.clear();

    // tempestade: relâmpagos
    if (this.state === 'storm' && this.k > 0.6 && !desert) {
      this.thunderT -= dt;
      if (this.thunderT <= 0) {
        this.thunderT = rnd(7, 22);
        const dist = Math.random();
        this.env.flash = 1 - dist * 0.7;
        this.audio.thunder(dist);
      }
    }
  }
}
