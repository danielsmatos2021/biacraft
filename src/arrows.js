// Flechas atiradas pelo arco e pela besta: voam com gravidade, acertam animais e monstros e cravam nos blocos.
// Cravada no bloco, a flecha vira item no chão (dá para pegar de volta), a não ser no modo criativo.
import * as THREE from 'three';
import { BLOCKS } from './blocks.js';
import { S } from './config.js';
import { hitBoxes, maskAt } from './shapes.js';

const GRAVITY = 14;
const LIFE = 6;      // segundos voando antes de sumir
const STUCK = 3;     // segundos cravada antes de cair como item

export class Arrows {
  // onMob(mob, dmg, from) · onStuck(pos) — quem usa decide o que acontece
  constructor(scene, world, mobs) {
    this.scene = scene; this.world = world; this.mobs = mobs;
    this.list = [];
    this.onMob = null; this.onStuck = null; this.onHitBlock = null;
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a6a3c, roughness: 0.8 });
    const iron = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.35, metalness: 0.6 });
    const feather = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 1, side: THREE.DoubleSide });
    // modelo apontando para -Z (para usar lookAt)
    this.proto = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.62), wood);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.09, 4), iron);
    head.rotation.x = -Math.PI / 2; head.position.z = -0.34;
    this.proto.add(shaft, head);
    for (const a of [0, Math.PI / 2]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.14), feather);
      f.rotation.set(-Math.PI / 2, 0, 0); f.rotateY(a); f.position.z = 0.25;
      this.proto.add(f);
    }
    this.proto.traverse((o) => { o.castShadow = false; });
  }

  // origem e direção em metros; dmg do tiro
  shoot(origin, dir, speed, dmg, drops = true) {
    const mesh = this.proto.clone();
    this.scene.add(mesh);
    const a = { mesh, pos: origin.clone().addScaledVector(dir, 0.4), vel: dir.clone().multiplyScalar(speed), dmg, life: LIFE, stuck: 0, drops };
    this._orient(a);
    this.list.push(a);
  }

  _orient(a) {
    a.mesh.position.copy(a.pos);
    a.mesh.lookAt(a.pos.clone().sub(a.vel)); // lookAt aponta +Z para o alvo; o modelo aponta para -Z
  }

  // ponto (metros) dentro de algo sólido?
  _solidAt(p) {
    const x = Math.floor(p.x / S), y = Math.floor(p.y / S), z = Math.floor(p.z / S);
    const b = this.world.getBlock(x, y, z);
    const d = BLOCKS[b];
    if (!d || !d.solid) return false;
    const hb = d.shape && hitBoxes(b, maskAt((a, b2, c) => this.world.getBlock(a, b2, c), x, y, z, b));
    if (!hb) return true;
    const lx = p.x / S - x, ly = p.y / S - y, lz = p.z / S - z;
    return hb.some(([a0, b0, c0, a1, b1, c1]) => lx >= a0 && lx <= a1 && ly >= b0 && ly <= b1 && lz >= c0 && lz <= c1);
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      if (a.stuck > 0) {
        a.stuck -= dt;
        if (a.stuck <= 0) { if (a.drops && this.onStuck) this.onStuck(a.pos.clone()); this._remove(i); }
        continue;
      }
      a.life -= dt;
      if (a.life <= 0) { this._remove(i); continue; }
      // passos curtos para não atravessar blocos de 25 cm nem bichos
      const steps = Math.max(1, Math.ceil((a.vel.length() * dt) / (S * 0.4)));
      const h = dt / steps;
      let done = false;
      for (let k = 0; k < steps && !done; k++) {
        a.vel.y -= GRAVITY * h;
        const len = a.vel.length() * h;
        const dir = a.vel.clone().normalize();
        const hit = this.mobs.raycast(a.pos, dir, len);
        if (hit) {
          if (this.onMob) this.onMob(hit.mob, a.dmg, a.pos.clone().addScaledVector(dir, -1));
          this._remove(i); done = true; break;
        }
        const next = a.pos.clone().addScaledVector(dir, len);
        if (this._solidAt(next)) {
          // crava: fica um pouco enfiada no bloco
          a.pos.addScaledVector(dir, len * 0.6);
          if (this.onHitBlock) {
            const bx = Math.floor(next.x / S), by = Math.floor(next.y / S), bz = Math.floor(next.z / S);
            this.onHitBlock(bx, by, bz, this.world.getBlock(bx, by, bz), next.clone(), dir);
          }
          a.stuck = STUCK; done = true;
          this._orient(a);
          break;
        }
        a.pos.copy(next);
      }
      if (!done) this._orient(a);
    }
  }

  _remove(i) {
    const a = this.list[i];
    this.scene.remove(a.mesh);
    this.list.splice(i, 1);
  }
}
