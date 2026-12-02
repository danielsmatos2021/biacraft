// Corpo do jogador para a visão em terceira pessoa: formas arredondadas, andar animado,
// cabeça seguindo a mira e o item da mão direita.
import * as THREE from 'three';
import { fabricTexture } from './hand.js';
import { BLOCKS } from './blocks.js';
import { ITEMS } from './items.js';
import { makeTextureSet } from './textures.js';
import { blockIcon } from './icons.js';

const cap = (r, len) => new THREE.CapsuleGeometry(r, len, 4, 14);
const sph = (r, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 20, 16); g.scale(sx, sy, sz); return g; };

// aparência padrão e opções do menu "Seu personagem"
export const DEFAULT_LOOK = { shirt: '#33507a', pants: '#3b3328', skin: '#d9a383', hair: '#3a2618', hairStyle: 'short', hat: 'none' };
export const LOOK_OPTIONS = {
  skin: ['#f3d2bb', '#e8b896', '#d9a383', '#b97f5c', '#8d5a3b', '#5e3a26'],
  hair: ['#1c140e', '#3a2618', '#7a4a22', '#c8913f', '#e8d08a', '#b0402a', '#9a9a9a', '#5a3d8a'],
  hairStyle: [['short', 'Curto'], ['long', 'Comprido'], ['ponytail', 'Rabo de cavalo'], ['curly', 'Cacheado'], ['bald', 'Careca']],
  hat: [['none', 'Nenhum'], ['cap', 'Boné'], ['straw', 'Chapéu de palha'], ['crown', 'Coroa'], ['flower', 'Flor no cabelo']],
};
export const normLook = (l) => {
  const o = { ...DEFAULT_LOOK };
  if (l && typeof l === 'object') for (const k of Object.keys(DEFAULT_LOOK)) if (typeof l[k] === 'string' && l[k].length < 20) o[k] = l[k];
  return o;
};

export class Character {
  constructor(scene, look = null) {
    const shirt = this.shirtMat = new THREE.MeshStandardMaterial({ map: fabricTexture(true), roughness: 0.95 });
    const pants = this.pantsMat = new THREE.MeshStandardMaterial({ color: 0x3b3328, roughness: 0.9 });
    const skin = this.skinMat = new THREE.MeshPhysicalMaterial({ color: 0xd9a383, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffc0a0) });
    const hair = this.hairMat = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.8 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.3 });
    const belt = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.5 });

    const add = (p, g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true; mesh.receiveShadow = true;
      p.add(mesh); return mesh;
    };

    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    // tronco
    add(this.body, cap(0.17, 0.36), shirt, 0, 1.25, 0).scale.set(1.15, 1, 0.72);
    add(this.body, sph(0.16, 1.2, 0.55, 0.8), pants, 0, 0.95, 0);
    add(this.body, new THREE.TorusGeometry(0.17, 0.02, 8, 24), belt, 0, 1.0, 0, Math.PI / 2).scale.set(1.12, 0.72, 1);
    // pescoço e cabeça
    add(this.body, cap(0.055, 0.06), skin, 0, 1.55, 0);
    this.head = new THREE.Group();
    this.head.position.set(0, 1.6, 0);
    this.body.add(this.head);
    add(this.head, sph(0.115, 0.92, 1.08, 1.0), skin, 0, 0.1, 0);
    this.hairTop = add(this.head, sph(0.122, 0.96, 0.8, 1.04), hair, 0, 0.15, -0.012);
    this.hairBack = add(this.head, sph(0.118, 0.97, 0.95, 0.92), hair, 0, 0.085, -0.03);   // nuca
    this.extras = new THREE.Group(); // penteado e chapéu
    this.head.add(this.extras);
    this.add = add;
    add(this.head, sph(0.016), dark, 0.04, 0.115, 0.1); add(this.head, sph(0.016), dark, -0.04, 0.115, 0.1);
    add(this.head, sph(0.02, 0.8, 1.2, 1), skin, 0, 0.085, 0.112);           // nariz
    add(this.head, sph(0.025, 0.5, 1, 0.8), skin, 0.105, 0.1, 0); add(this.head, sph(0.025, 0.5, 1, 0.8), skin, -0.105, 0.1, 0);

    const limb = (x, y, upperMat, r, len, endGeo, endMat, endY) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      this.body.add(pivot);
      add(pivot, cap(r, len), upperMat, 0, -len / 2 - r * 0.3, 0);
      if (endGeo) add(pivot, endGeo, endMat, 0, endY, 0.02);
      return pivot;
    };
    this.armR = limb(-0.235, 1.45, shirt, 0.052, 0.5, sph(0.05, 0.9, 1.1, 0.9), skin, -0.66);
    this.armL = limb(0.235, 1.45, shirt, 0.052, 0.5, sph(0.05, 0.9, 1.1, 0.9), skin, -0.66);
    this.legR = limb(-0.095, 0.95, pants, 0.075, 0.72, sph(0.07, 0.9, 0.6, 1.6), shoe, -0.92);
    this.legL = limb(0.095, 0.95, pants, 0.075, 0.72, sph(0.07, 0.9, 0.6, 1.6), shoe, -0.92);
    this.legR.children[1].position.z = 0.05; this.legL.children[1].position.z = 0.05;

    // item na mão direita
    this.holder = new THREE.Group();
    this.holder.position.set(0, -0.68, 0.04);
    this.armR.add(this.holder);
    this.heldId = undefined;

    // armadura: colete por cima da camisa
    this.armorMat = new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.35, metalness: 0.6 });
    this.armor = add(this.body, cap(0.185, 0.34), this.armorMat, 0, 1.26, 0);
    this.armor.scale.set(1.17, 1, 0.78);
    this.armor.visible = false;

    this.yaw = 0;
    this.emote = null; this.emoteT = 0; // 'wave' | 'dance'
    this.root.visible = false;
    scene.add(this.root);
    this.setLook(look || DEFAULT_LOOK);
  }

  setArmor(id) {
    const it = id && ITEMS[id];
    this.armor.visible = !!(it && it.armor);
    if (!this.armor.visible) return;
    this.armorMat.color.set(it.color);
    this.armorMat.metalness = it.armor === 'leather' ? 0 : 0.7;
    this.armorMat.roughness = it.armor === 'leather' ? 0.85 : 0.3;
    this.armorMat.emissive.set(it.armor === 'crystal' ? 0x0c4a50 : 0x000000);
  }

  setLook(look) {
    const l = normLook(look);
    this.look = l;
    this.shirtMat.color.set(l.shirt);
    this.pantsMat.color.set(l.pants);
    this.skinMat.color.set(l.skin);
    this.hairMat.color.set(l.hair);
    this.extras.clear();
    const bald = l.hairStyle === 'bald';
    this.hairTop.visible = this.hairBack.visible = !bald;
    const add = (g, m, x, y, z, rx = 0, ry = 0, rz = 0) => this.add(this.extras, g, m, x, y, z, rx, ry, rz);
    if (l.hairStyle === 'long') {
      add(sph(0.12, 1.0, 1.6, 0.55), this.hairMat, 0, -0.02, -0.07);
      add(sph(0.05, 0.6, 1.8, 0.8), this.hairMat, 0.1, 0.0, -0.01); add(sph(0.05, 0.6, 1.8, 0.8), this.hairMat, -0.1, 0.0, -0.01);
    } else if (l.hairStyle === 'ponytail') {
      add(sph(0.045), this.hairMat, 0, 0.17, -0.12);
      add(cap(0.035, 0.16), this.hairMat, 0, 0.05, -0.15, 0.3);
    } else if (l.hairStyle === 'curly') {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2, r = 0.11;
        add(sph(0.045), this.hairMat, Math.cos(a) * r, 0.16 + Math.sin(i * 2.3) * 0.02, Math.sin(a) * r * 0.9 - 0.02);
      }
      add(sph(0.1, 1, 0.7, 1), this.hairMat, 0, 0.21, -0.01);
    }
    const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });
    if (l.hat === 'cap') {
      const m = mat(l.shirt === '#c0392b' ? '#2c3e50' : '#c0392b');
      add(sph(0.127, 1, 0.6, 1.04), m, 0, 0.17, -0.005);
      add(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 20, 1, false, 0, Math.PI), m, 0, 0.15, 0.08, 0, Math.PI / 2, 0).scale.set(1, 1, 1.2);
    } else if (l.hat === 'straw') {
      const m = mat('#d9b45a', { roughness: 0.95 });
      add(new THREE.CylinderGeometry(0.24, 0.25, 0.012, 28), m, 0, 0.19, 0);
      add(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 22), m, 0, 0.24, 0);
      add(new THREE.CylinderGeometry(0.121, 0.121, 0.025, 22), mat('#8a2a1e'), 0, 0.205, 0);
    } else if (l.hat === 'crown') {
      const m = mat('#f2c230', { metalness: 0.9, roughness: 0.25 });
      add(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 20, 1, true), m, 0, 0.23, 0);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(new THREE.ConeGeometry(0.022, 0.06, 6), m, Math.cos(a) * 0.105, 0.28, Math.sin(a) * 0.105); }
      add(sph(0.015), mat('#d0203a', { roughness: 0.2 }), 0, 0.235, 0.112);
    } else if (l.hat === 'flower') {
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; add(sph(0.022, 1, 0.5, 1), mat('#f36fa5'), 0.1 + Math.cos(a) * 0.022, 0.2 + Math.sin(a) * 0.022, 0.02); }
      add(sph(0.016), mat('#f7d23a'), 0.1, 0.2, 0.03);
    }
  }

  // gestos: 'wave' (acenar) ou 'dance' (dançar)
  playEmote(kind) { this.emote = kind; this.emoteT = 0; }

  setHeld(id, hand) {
    if (id === this.heldId) return;
    this.heldId = id;
    this.holder.clear();
    if (!id) return;
    let obj;
    const it = ITEMS[id], def = BLOCKS[id];
    if (it && !it.icon) {
      obj = hand._buildTool(id);
      obj.rotation.set(Math.PI / 2 - 0.2, 0, 0);
      obj.position.set(0, 0, 0.02);
      obj.scale.setScalar(1.6);
    } else if (it || def.cross) {
      const tex = it ? new THREE.TextureLoader().load(blockIcon(id)) : makeTextureSet(def.faces[0]).map;
      if (it) tex.colorSpace = THREE.SRGBColorSpace;
      obj = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide }));
      obj.position.set(0, 0, 0.1);
      obj.rotation.y = Math.PI / 2;
    } else {
      const mats = def.faces.map((k) => { const t = makeTextureSet(k); return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap }); });
      obj = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), mats);
      obj.position.set(0, -0.02, 0.1);
    }
    obj.traverse((o) => { o.castShadow = true; });
    this.holder.add(obj);
  }

  // swing: 0..1 (fase do golpe da mão)
  update(dt, player, visible, swing) {
    const wasVisible = this.root.visible;
    this.root.visible = visible;
    if (!visible) return;
    if (!wasVisible) this.yaw = player.yaw + Math.PI; // ao trocar de câmera, já começa alinhado
    const p = player.pos;
    this.root.position.set(p.x, p.y, p.z);
    // corpo segue a direção do olhar com atraso; a cabeça vira o resto
    const target = player.yaw + Math.PI;
    let d = target - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const hs = Math.hypot(player.vel.x, player.vel.z);
    if (Math.abs(d) > 0.6 || hs > 0.5) this.yaw += d * Math.min(1, dt * (hs > 0.5 ? 10 : 4));
    this.root.rotation.y = this.yaw;
    let hd = target - this.yaw; hd = Math.atan2(Math.sin(hd), Math.cos(hd));
    this.head.rotation.set(-player.pitch * 0.8, hd, 0, 'YXZ');

    const walk = player.onGround ? Math.min(1, hs / 4.5) : 0;
    const ph = player.bob;
    const sw = Math.sin(ph) * 0.75 * walk;
    this.legR.rotation.x = sw; this.legL.rotation.x = -sw;
    this.armL.rotation.x = sw * 0.8;
    const s = Math.sin(swing * Math.PI);
    this.armR.rotation.x = -sw * 0.8 - s * 1.6 - (this.heldId ? 0.25 : 0);
    this.armR.rotation.z = -0.06 - s * 0.2;
    this.armL.rotation.z = 0.06;
    // no ar: pernas abertas; voando: corpo inclinado
    if (!player.onGround && !player.inWater) {
      const k = player.flying ? 0.1 : 0.35;
      this.legR.rotation.x = k; this.legL.rotation.x = -k;
    }
    this.body.rotation.x = player.flying ? Math.min(0.5, hs / 30) : walk * 0.06;
    this.body.position.y = -Math.abs(Math.cos(ph)) * 0.03 * walk;
    this.body.rotation.y = 0;
    // gestos (param ao andar)
    if (this.emote) {
      this.emoteT += dt;
      if (hs > 1 || this.emoteT > 3.2) { this.emote = null; return; }
      const t = this.emoteT;
      if (this.emote === 'wave') {
        this.armR.rotation.x = -2.9; this.armR.rotation.z = -0.25 + Math.sin(t * 12) * 0.35;
      } else if (this.emote === 'dance') {
        const b = Math.sin(t * 9);
        this.body.position.y = -Math.abs(b) * 0.06;
        this.body.rotation.y = Math.sin(t * 4.5) * 0.4;
        this.armR.rotation.x = -2.4 + b * 0.5; this.armL.rotation.x = -2.4 - b * 0.5;
        this.armR.rotation.z = -0.3; this.armL.rotation.z = 0.3;
        this.legR.rotation.x = Math.max(0, b) * 0.5; this.legL.rotation.x = Math.max(0, -b) * 0.5;
      }
    }
  }
}
