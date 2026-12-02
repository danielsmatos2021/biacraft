// Placas de madeira com texto (poste + tábua) e marcadores de lugar (bandeirinhas com nome, vistas de longe
// e no minimapa). O texto das placas fica junto dos baús (Containers, tipo 's'); os marcadores, numa lista.
import * as THREE from 'three';
import { S } from './config.js';
import { makeTextureSet } from './textures.js';

function textCanvas(text, w = 256, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#2a1a0c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  // quebra em até 4 linhas
  const words = String(text || '').split(/\s+/);
  const lines = []; let cur = '';
  g.font = '600 30px system-ui, sans-serif';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (g.measureText(t).width > w - 24 && cur) { lines.push(cur); cur = wd; } else cur = t; }
  if (cur) lines.push(cur);
  const L = lines.slice(0, 4);
  L.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (L.length - 1) / 2) * 30));
  return c;
}

export class Signs {
  constructor(scene) {
    this.scene = scene;
    this.objs = new Map(); // "x,y,z" -> { group, text }
    const t = makeTextureSet('planks');
    this.wood = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: 0.85 });
  }

  // data: { text, rot } ou null (sem placa)
  set(x, y, z, data) {
    const k = `${x},${y},${z}`;
    const cur = this.objs.get(k);
    if (cur && data && cur.text === data.text && cur.rot === data.rot) return;
    if (cur) { this.scene.remove(cur.group); this.objs.delete(k); }
    if (!data) return;
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.06), this.wood);
    post.position.y = 0.3;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.05), this.wood);
    board.position.y = 0.72;
    const tex = new THREE.CanvasTexture(textCanvas(data.text)); tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9 });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.3), face);
    front.position.set(0, 0.72, 0.027);
    const back = front.clone(); back.rotation.y = Math.PI; back.position.z = -0.027;
    for (const m of [post, board]) { m.castShadow = true; m.receiveShadow = true; }
    g.add(post, board, front, back); // medidas em metros
    g.position.set((x + 0.5) * S, y * S, (z + 0.5) * S);
    g.rotation.y = data.rot || 0;
    this.scene.add(g);
    this.objs.set(k, { group: g, text: data.text, rot: data.rot });
  }
}

// marcadores: bandeirinha alta com o nome, sempre de frente para a câmera
export class Markers {
  constructor(scene) {
    this.scene = scene;
    this.list = []; // { name, x, y, z, color, sprite }
  }
  static color(name) {
    let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `hsl(${h % 360}, 80%, 60%)`;
  }
  setAll(arr) {
    for (const m of this.list) this.scene.remove(m.sprite);
    this.list = [];
    for (const m of arr || []) this.add(m);
  }
  add(m) {
    this.remove(m.name);
    const color = m.color || Markers.color(m.name);
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    g.font = '700 34px system-ui, sans-serif';
    const w = Math.ceil(g.measureText(m.name).width) + 70;
    c.width = w; c.height = 120;
    g.font = '700 34px system-ui, sans-serif';
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.roundRect(0, 0, w, 52, 12); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc(26, 26, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(m.name, 48, 28);
    // haste
    g.fillStyle = color; g.fillRect(w / 2 - 3, 52, 6, 68);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sprite.renderOrder = 5;
    sprite.userData.aspect = w / 120;
    this.scene.add(sprite);
    this.list.push({ ...m, color, sprite });
  }
  remove(name) {
    const i = this.list.findIndex((m) => m.name.toLowerCase() === String(name).toLowerCase());
    if (i < 0) return false;
    this.scene.remove(this.list[i].sprite);
    this.list.splice(i, 1);
    return true;
  }
  near(pos, r = 4) { return this.list.find((m) => Math.hypot(m.x - pos.x, m.y - pos.y, m.z - pos.z) < r); }
  data() { return this.list.map(({ name, x, y, z, color }) => ({ name, x, y, z, color })); }
  // tamanho constante na tela (some de muito perto)
  update(cam) {
    for (const m of this.list) {
      const d = Math.hypot(m.x - cam.x, m.y - cam.y, m.z - cam.z);
      const s = Math.max(0.8, d * 0.06);
      m.sprite.scale.set(s * m.sprite.userData.aspect, s, 1);
      m.sprite.position.set(m.x, m.y + 1.2 + s * 0.5, m.z);
      m.sprite.visible = d > 3 && d < 400;
    }
  }
}
