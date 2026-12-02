// Controles em primeira pessoa com física e colisão contra voxels.
import * as THREE from 'three';
import { B, BLOCKS } from './blocks.js';
import { S } from './config.js';

const f = (v) => Math.floor(v / S); // metros -> índice de bloco

const HALF_W = 0.3;
const HEIGHT = 1.8;
const EYE = 1.62;
const GRAVITY = 28;
const JUMP = 8.6;

export class Player {
  constructor(camera, world, dom) {
    this.camera = camera;
    this.world = world;
    this.dom = dom;
    this.pos = new THREE.Vector3(8, 100, 8);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.flying = false;
    this.inWater = false;
    this.headInWater = false;
    this.keys = new Set();
    this.locked = false;
    this.bob = 0;
    this.baseFov = camera.fov;
    this.stepOffset = 0; // suaviza a câmera ao subir degraus

    document.addEventListener('keydown', (e) => {
      if (!this.locked) return;
      this.keys.add(e.code);
      if (e.code === 'KeyF') { this.flying = !this.flying; this.vel.y = 0; }
      if (e.code === 'Space') e.preventDefault();
    });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || !document.pointerLockElement) return;
      const s = 0.0022;
      this.yaw -= e.movementX * s;
      this.pitch -= e.movementY * s;
      this.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.pitch));
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
      if (!this.locked) this.keys.clear();
    });
  }

  spawn() {
    const h = this.world.heightAt(0, 0);
    this.pos.set(0.5 * S, (Math.max(h, 40 / S) + 2) * S, 0.5 * S);
    this.vel.set(0, 0, 0);
  }

  collides(p) {
    const x0 = f(p.x - HALF_W), x1 = f(p.x + HALF_W);
    const y0 = f(p.y), y1 = f(p.y + HEIGHT);
    const z0 = f(p.z - HALF_W), z1 = f(p.z + HALF_W);
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++)
          if (BLOCKS[this.world.getBlock(x, y, z)].solid) return true;
    return false;
  }

  intersectsBlock(bx, by, bz) {
    const p = this.pos;
    bx *= S; by *= S; bz *= S;
    return p.x + HALF_W > bx && p.x - HALF_W < bx + S &&
      p.y + HEIGHT > by && p.y < by + S &&
      p.z + HALF_W > bz && p.z - HALF_W < bz + S;
  }

  moveAxis(axis, amount) {
    if (amount === 0) return false;
    const step = Math.sign(amount) * Math.min(Math.abs(amount), S * 0.8);
    let remaining = amount;
    while (Math.abs(remaining) > 1e-6) {
      const d = Math.abs(remaining) < Math.abs(step) ? remaining : step;
      this.pos[axis] += d;
      if (this.collides(this.pos)) {
        this.pos[axis] -= d;
        // aproxima até encostar
        let lo = 0, hi = d;
        for (let i = 0; i < 8; i++) {
          const mid = (lo + hi) / 2;
          this.pos[axis] += mid;
          if (this.collides(this.pos)) hi = mid; else lo = mid;
          this.pos[axis] -= mid;
        }
        this.pos[axis] += lo;
        return true;
      }
      remaining -= d;
    }
    return false;
  }

  // movimento horizontal que sobe degraus de até meio metro sozinho
  moveStep(axis, amount) {
    const before = this.pos[axis];
    if (!this.moveAxis(axis, amount)) return false;
    if (!(this.onGround || this.inWater) || this.flying) return true;
    const maxStep = 0.51;
    const save = this.pos.clone();
    const rest = amount - (this.pos[axis] - before);
    for (let up = S; up <= maxStep; up += S) {
      this.pos.y = save.y + up + 0.001;
      if (this.collides(this.pos)) break;
      if (!this.moveAxis(axis, rest)) {
        this.stepOffset -= up;
        return false;
      }
      this.pos.copy(save);
    }
    this.pos.copy(save);
    return true;
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    const k = this.keys;
    const w = this.world;
    const feet = w.getBlock(f(this.pos.x), f(this.pos.y + 0.4), f(this.pos.z));
    this.inWater = !!BLOCKS[feet].liquid;
    const eyeY = this.pos.y + EYE;
    this.headInWater = !!BLOCKS[w.getBlock(f(this.pos.x), f(eyeY + 0.1), f(this.pos.z))].liquid;

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const wish = new THREE.Vector3();
    if (k.has('KeyW')) wish.add(forward);
    if (k.has('KeyS')) wish.sub(forward);
    if (k.has('KeyD')) wish.add(right);
    if (k.has('KeyA')) wish.sub(right);
    // joystick de toque: analógico (empurrar pouco = andar devagar)
    const tm = this.touchMove;
    if (tm && (tm.x || tm.y)) { wish.addScaledVector(forward, -tm.y); wish.addScaledVector(right, tm.x); }
    if (wish.lengthSq() > 1) wish.normalize();
    const sprint = (k.has('ShiftLeft') || this.sprintToggle) && !this.flying && this.canSprint !== false;
    this.sprinting = sprint;

    let speed = this.flying ? 18 : sprint ? 7.0 : 4.5;
    if (this.inWater && !this.flying) speed *= 0.55;

    const accel = this.onGround || this.flying ? 14 : this.inWater ? 6 : 3;
    this.vel.x += (wish.x * speed - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (wish.z * speed - this.vel.z) * Math.min(1, accel * dt);

    if (this.flying) {
      let vy = 0;
      if (k.has('Space')) vy += speed;
      if (k.has('ShiftLeft')) vy -= speed;
      this.vel.y += (vy - this.vel.y) * Math.min(1, 10 * dt);
    } else if (this.inWater) {
      this.vel.y -= GRAVITY * 0.25 * dt;
      if (k.has('Space')) this.vel.y += 22 * dt;
      this.vel.y *= Math.pow(0.15, dt);
      this.vel.y = Math.max(this.vel.y, -4);
    } else {
      this.vel.y -= GRAVITY * dt;
      if (k.has('Space') && this.onGround) this.vel.y = JUMP;
      this.vel.y = Math.max(this.vel.y, -55);
    }

    // se o chunk ainda não carregou, segura o jogador no lugar
    const cx = Math.floor(f(this.pos.x) / 16), cz = Math.floor(f(this.pos.z) / 16);
    const c = w.getChunk(cx, cz);
    if (!c || !c.mesh) { this.vel.set(0, 0, 0); this.updateCamera(dt, 0); return; }

    // se ficou preso dentro de blocos (nascimento, bloco colocado etc.), sobe até ficar livre
    if (this.collides(this.pos)) {
      for (let i = 0; i < 64 && this.collides(this.pos); i++) this.pos.y += S;
      this.vel.y = 0;
    }

    const hitX = this.moveStep('x', this.vel.x * dt);
    const hitZ = this.moveStep('z', this.vel.z * dt);
    const hitY = this.moveAxis('y', this.vel.y * dt);
    if (hitX) {
      // subir automaticamente ao sair da água para a borda
      if (this.inWater) this.vel.y = 6;
      this.vel.x = 0;
    }
    if (hitZ) { if (this.inWater) this.vel.y = 6; this.vel.z = 0; }
    this.onGround = hitY && this.vel.y < 0;
    if (hitY) this.vel.y = 0;

    if (this.pos.y < -20) this.spawn();

    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.updateCamera(dt, this.onGround ? hSpeed : 0);
  }

  updateCamera(dt, hSpeed) {
    this.bob += dt * hSpeed * 2.2;
    const bobAmt = Math.min(1, hSpeed / 5) * 0.045;
    const by = Math.abs(Math.sin(this.bob)) * bobAmt;
    const bx = Math.cos(this.bob) * bobAmt * 0.5;
    const cam = this.camera;
    this.stepOffset *= Math.pow(0.0001, dt);
    cam.position.set(this.pos.x, this.pos.y + EYE + by + this.stepOffset, this.pos.z);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw;
    cam.rotation.x = this.pitch;
    cam.rotation.z = bx * 0.3;
    if (bx) cam.translateX(bx);
    const sprinting = this.sprinting && hSpeed > 5.5;
    const target = this.baseFov + (sprinting || this.flying && hSpeed > 10 ? 8 : 0);
    cam.fov += (target - cam.fov) * Math.min(1, dt * 8);
    cam.updateProjectionMatrix();
  }

  lookDir() {
    return new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }
}
