// Itens no chão: ao quebrar blocos e matar bichos, os itens pulam para fora, quicam e giram.
// Chegando perto, são puxados até você e vão para o inventário. Somem depois de 5 minutos.
import * as THREE from 'three';
import { BLOCKS } from './blocks.js';
import { ITEMS } from './items.js';
import { S } from './config.js';
import { makeTextureSet } from './textures.js';
import { blockIcon } from './icons.js';

const LIFE = 300;
const PICK_R = 0.7, PULL_R = 2.2;

export class ItemDrops {
  // pickup(id, n) => quantos sobraram (inventário cheio)
  constructor(scene, world, pickup, onPick) {
    this.scene = scene; this.world = world; this.pickup = pickup; this.onPick = onPick;
    this.list = [];
    this.mats = new Map();
    this.boxGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    this.planeGeo = new THREE.PlaneGeometry(0.32, 0.32);
  }

  _mesh(id) {
    const def = BLOCKS[id];
    if (ITEMS[id] || def.cross || def.custom || def.shape) {
      let m = this.mats.get(id);
      if (!m) {
        let map;
        if (ITEMS[id] || def.custom || def.shape) { map = new THREE.TextureLoader().load(blockIcon(id)); map.colorSpace = THREE.SRGBColorSpace; }
        else map = makeTextureSet(def.faces[0]).map;
        m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 });
        this.mats.set(id, m);
      }
      return new THREE.Mesh(this.planeGeo, m);
    }
    let mats = this.mats.get(id);
    if (!mats) {
      mats = def.faces.map((k) => { const t = makeTextureSet(k); return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: 0.9, ...(def.tint ? { color: new THREE.Color(...def.tint) } : {}) }); });
      this.mats.set(id, mats);
    }
    return new THREE.Mesh(this.boxGeo, mats);
  }

  // pos em metros; pula numa direção aleatória
  spawn(id, n, pos, delay = 0.35) {
    if (!id || n <= 0) return;
    // junta com um igual que já está ali perto
    for (const d of this.list) if (d.id === id && d.pos.distanceTo(pos) < 0.6) { d.n += n; return; }
    const mesh = this._mesh(id);
    mesh.castShadow = true;
    const g = new THREE.Group(); g.add(mesh);
    this.scene.add(g);
    const a = Math.random() * Math.PI * 2;
    this.list.push({
      id, n, g, mesh, pos: pos.clone(),
      vel: new THREE.Vector3(Math.cos(a) * 1.6, 3.2 + Math.random() * 1.2, Math.sin(a) * 1.6),
      t: 0, delay, spin: Math.random() * 6,
    });
  }

  solidAt(x, y, z) { return this.world.isSolid(x / S, y / S, z / S); }

  update(dt, player) {
    const P = player.pos;
    const center = new THREE.Vector3(P.x, P.y + 0.6, P.z);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.t += dt;
      if (d.t > LIFE) { this.remove(i); continue; }
      const dist = d.pos.distanceTo(center);
      if (d.t > d.delay && dist < PULL_R) {
        // puxado até o jogador
        const dir = center.clone().sub(d.pos).normalize();
        d.vel.lerp(dir.multiplyScalar(7), Math.min(1, dt * 8));
        d.pos.addScaledVector(d.vel, dt);
        if (dist < PICK_R) {
          const left = this.pickup(d.id, d.n);
          if (left < d.n && this.onPick) this.onPick(d.id);
          if (left <= 0) { this.remove(i); continue; }
          d.n = left; d.delay = d.t + 2; // inventário cheio: espera um pouco
        }
      } else {
        d.vel.y -= 18 * dt;
        const ny = d.pos.y + d.vel.y * dt;
        if (d.vel.y < 0 && this.solidAt(d.pos.x, ny, d.pos.z)) {
          d.pos.y = (Math.floor(ny / S) + 1) * S;
          d.vel.y = Math.abs(d.vel.y) > 2 ? -d.vel.y * 0.3 : 0;
          d.vel.x *= 0.5; d.vel.z *= 0.5;
        } else d.pos.y = ny;
        const nx = d.pos.x + d.vel.x * dt, nz = d.pos.z + d.vel.z * dt;
        if (!this.solidAt(nx, d.pos.y + 0.05, d.pos.z)) d.pos.x = nx; else d.vel.x = 0;
        if (!this.solidAt(d.pos.x, d.pos.y + 0.05, nz)) d.pos.z = nz; else d.vel.z = 0;
        // preso dentro de um bloco: sobe
        if (this.solidAt(d.pos.x, d.pos.y + 0.05, d.pos.z)) d.pos.y = (Math.floor((d.pos.y + 0.05) / S) + 1) * S;
        const f = Math.pow(0.2, dt); d.vel.x *= f; d.vel.z *= f;
      }
      d.g.position.set(d.pos.x, d.pos.y + 0.16 + Math.sin(d.t * 2.5 + d.spin) * 0.04, d.pos.z);
      d.mesh.rotation.y = d.t * 1.6 + d.spin;
      // piscando antes de sumir
      d.g.visible = d.t < LIFE - 10 || Math.floor(d.t * 6) % 2 === 0;
    }
  }

  remove(i) {
    const d = this.list[i];
    this.scene.remove(d.g);
    this.list.splice(i, 1);
  }
}
