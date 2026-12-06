// Cliente multijogador: conexão WebSocket e jogadores remotos (corpo animado + nome).
import * as THREE from 'three';
import { Character } from './character.js';

export class Net {
  constructor(url, name) {
    this.url = url;
    this.name = name;
    this.handlers = {};
    this.id = 0;
  }

  on(type, fn) { this.handlers[type] = fn; }

  // resolve com a mensagem 'welcome' do servidor
  connect() {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url); } catch (e) { reject(e); return; }
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('sem resposta do servidor')), 10000);
      ws.onopen = () => this.send({ t: 'hello', name: this.name, look: this.look || null, token: this.token || null });
      ws.onerror = () => { clearTimeout(timer); reject(new Error('não foi possível conectar a ' + this.url)); };
      ws.onclose = () => { if (this.handlers.close) this.handlers.close(); };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'welcome') { clearTimeout(timer); this.id = m.id; resolve(m); return; }
        if (m.t === 'denied') { clearTimeout(timer); reject(new Error(m.why || 'acesso negado')); return; }
        const h = this.handlers[m.t];
        if (h) h(m);
      };
    });
  }

  send(msg) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
}

// etiqueta com o nome e a barra de vida sobre a cabeça
const HP_MAX = 20;
function drawTag(c, text, hp) {
  const ctx = c.getContext('2d');
  ctx.font = '600 36px system-ui, sans-serif';
  const w = Math.max(200, Math.ceil(ctx.measureText(text).width) + 28);
  c.width = w; c.height = 76;
  ctx.font = '600 36px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.roundRect(0, 0, w, 76, 10); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(text, w / 2, 27);
  // barra de vida
  const bw = w - 28, k = Math.max(0, Math.min(1, hp / HP_MAX));
  ctx.fillStyle = 'rgba(40,0,0,0.8)'; ctx.fillRect(14, 54, bw, 11);
  ctx.fillStyle = k > 0.5 ? '#4cd34c' : k > 0.25 ? '#e5c22e' : '#e5392e'; ctx.fillRect(14, 54, bw * k, 11);
  return w;
}
function nameTag(text, hp = HP_MAX) {
  const c = document.createElement('canvas');
  const w = drawTag(c, text, hp);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(w / 76 * 0.38, 0.38, 1);
  s.userData = { c, tex, text, hp };
  return s;
}
function setTagHp(s, hp) {
  const u = s.userData;
  if (u.hp === hp) return;
  u.hp = hp;
  drawTag(u.c, u.text, hp);
  u.tex.needsUpdate = true;
}

// Jogadores remotos. Estado recebido: [x, y, z, yaw, pitch, held, flags, swing, vida, armadura]
// flags: 1 = voando, 2 = na água
export class RemotePlayers {
  constructor(scene, hand) {
    this.scene = scene;
    this.hand = hand;
    this.list = new Map();
  }

  add(id, name, s, look = null) {
    if (this.list.has(id)) return;
    const char = new Character(this.scene, look);
    const tag = nameTag(name);
    this.scene.add(tag);
    const p = {
      char, tag, name,
      // objeto no formato que Character.update espera
      body: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: true, inWater: false, flying: false, bob: 0 },
      target: null, swingN: 0, swingT: 1,
    };
    this.list.set(id, p);
    if (s) this.state(id, s, true);
  }

  setLook(id, look) { const p = this.list.get(id); if (p) p.char.setLook(look); }
  emote(id, kind) { const p = this.list.get(id); if (p) p.char.playEmote(kind); }
  byName(name) {
    const n = String(name).toLowerCase();
    for (const [id, p] of this.list) if (p.name.toLowerCase() === n) return [id, p];
    for (const [id, p] of this.list) if (p.name.toLowerCase().startsWith(n)) return [id, p];
    return null;
  }
  // raio contra o corpo dos jogadores (para o PvP); retorna { id, dist }
  raycast(o, d, maxDist) {
    let best = null;
    for (const [id, p] of this.list) {
      if (!p.target) continue;
      const b = p.body.pos;
      const mn = [b.x - 0.35, b.y, b.z - 0.35], mx = [b.x + 0.35, b.y + 1.85, b.z + 0.35];
      const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
      let t0 = 0, t1 = maxDist, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < mn[k] || oo[k] > mx[k]) ok = false; continue; }
        let a = (mn[k] - oo[k]) / dd[k], c = (mx[k] - oo[k]) / dd[k];
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
        if (t0 > t1) ok = false;
      }
      if (ok && (!best || t0 < best.dist)) best = { id, dist: t0 };
    }
    return best;
  }

  remove(id) {
    const p = this.list.get(id);
    if (!p) return;
    this.scene.remove(p.char.root, p.tag);
    this.list.delete(id);
  }

  state(id, s, snap = false) {
    const p = this.list.get(id);
    if (!p || !s) return;
    p.target = s;
    if (snap) p.body.pos.set(s[0], s[1], s[2]);
    if (s[7] !== p.swingN) { p.swingN = s[7]; p.swingT = 0; }
  }

  update(dt) {
    for (const p of this.list.values()) {
      const s = p.target;
      if (!s) { p.char.root.visible = false; p.tag.visible = false; continue; }
      const b = p.body;
      const prev = b.pos.clone();
      // interpolação suave até a última posição recebida
      const k = Math.min(1, dt * 12);
      b.pos.x += (s[0] - b.pos.x) * k; b.pos.y += (s[1] - b.pos.y) * k; b.pos.z += (s[2] - b.pos.z) * k;
      if (b.pos.distanceTo(new THREE.Vector3(s[0], s[1], s[2])) > 8) b.pos.set(s[0], s[1], s[2]);
      b.vel.copy(b.pos).sub(prev).divideScalar(Math.max(dt, 1e-3));
      let dy = s[3] - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      b.yaw += dy * k; b.pitch += (s[4] - b.pitch) * k;
      b.flying = !!(s[6] & 1); b.inWater = !!(s[6] & 2);
      b.onGround = !b.flying && Math.abs(b.vel.y) < 1.5;
      b.bob += dt * Math.hypot(b.vel.x, b.vel.z) * 2.2;
      p.swingT = Math.min(1, p.swingT + dt / 0.28);
      p.char.setHeld(s[5] || null, this.hand);
      if (s[9] !== p.armor) { p.armor = s[9]; p.char.setArmor(s[9] || 0); }
      p.char.update(dt, b, true, p.swingT < 1 ? p.swingT : 0);
      p.tag.visible = true;
      if (Number.isFinite(s[8])) setTagHp(p.tag, s[8]);
      p.tag.position.set(b.pos.x, b.pos.y + 2.1, b.pos.z);
    }
  }
}
