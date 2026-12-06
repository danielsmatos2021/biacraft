// Controles em primeira pessoa com física e colisão contra voxels.
import * as THREE from 'three';
import { B, BLOCKS } from './blocks.js';
import { S } from './config.js';
import { hitBoxes, maskAt, TALL_EXTRA } from './shapes.js';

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
    this.halfW = HALF_W; // meia largura; fica mais fino na escada de mão para passar por buraco de 1 bloco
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

  collides(p, hw = this.halfW) {
    const x0 = f(p.x - hw), x1 = f(p.x + hw);
    const y0 = f(p.y), y1 = f(p.y + HEIGHT);
    const z0 = f(p.z - hw), z1 = f(p.z + hw);
    const get = (x, y, z) => this.world.getBlock(x, y, z);
    // (cercas e portões seguram acima da própria célula: olha algumas células abaixo dos pés também)
    for (let y = y0 - TALL_EXTRA; y <= y1; y++)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++)
        {
          const b = this.world.getBlock(x, y, z);
          if (!BLOCKS[b].solid || (y < y0 && !BLOCKS[b].tall)) continue;
          // escada, laje, porta, cerca…: só as caixas da peça contam
          const hb = BLOCKS[b].shape && hitBoxes(b, maskAt(get, x, y, z, b));
          if (!hb) return true;
          for (const [a0, b0, c0, a1, b1, c1] of hb) {
            if (p.x + hw > (x + a0) * S && p.x - hw < (x + a1) * S && p.y + HEIGHT > (y + b0) * S && p.y < (y + b1) * S &&
              p.z + hw > (z + c0) * S && p.z - hw < (z + c1) * S) return true;
          }
        }
    return false;
  }

  intersectsBlock(bx, by, bz) {
    const p = this.pos, hw = this.halfW;
    bx *= S; by *= S; bz *= S;
    return p.x + hw > bx && p.x - hw < bx + S &&
      p.y + HEIGHT > by && p.y < by + S &&
      p.z + hw > bz && p.z - hw < bz + S;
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
    for (let up = S / 2; up <= maxStep; up += S / 2) {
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

    // montado num barco ou carrinho: o veículo leva o jogador; frente/trás comandam; pular ou Shift desce
    if (this.riding) {
      const tmr = this.touchMove;
      this.rideInput = { fwd: Math.max(-1, Math.min(1, (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + (tmr ? -tmr.y : 0))), yaw: this.yaw };
      if (k.has('Space') || k.has('ShiftLeft') || this.flying) {
        const v = this.riding;
        this.riding = null;
        if (this.onDismount) this.onDismount(v); else this.pos.y += 0.8;
        this.vel.set(0, 0, 0);
        k.delete('Space');
      } else {
        this.pos.copy(this.rideSeat(this.riding)); this.vel.set(0, 0, 0); this.onGround = true;
        this.updateCamera(dt, 0);
        return;
      }
    }
    // sentado (cadeira/sofá): fica parado até andar ou pular
    if (this.seat) {
      const tm0 = this.touchMove;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((c) => k.has(c)) || (tm0 && (tm0.x || tm0.y)) || this.flying) {
        this.pos.y = this.seat.standY; this.seat = null;
      } else {
        this.pos.copy(this.seat.pos); this.vel.set(0, 0, 0); this.onGround = true;
        this.updateCamera(dt, 0);
        return;
      }
    }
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
      if (k.has('Space') && this.onGround) this.vel.y = this.onBounce ? JUMP * 1.7 : JUMP;
      this.vel.y = Math.max(this.vel.y, -55);
      // escada de mão: andando para a frente ou pulando, sobe; Shift desce; parado, escorrega devagar
      const lad = (yy) => BLOCKS[w.getBlock(f(this.pos.x), f(yy), f(this.pos.z))].ladder;
      const fwd = k.has('KeyW') || k.has('Space') || (tm && tm.y < -0.3);
      const onIt = lad(this.pos.y + 0.1) || lad(this.pos.y + 0.9);
      // no topo: segurando para subir, ainda sobe um pouco além da escada (passa a espessura do piso de cima)
      this.onLadder = onIt || (fwd && lad(this.pos.y - (S + 0.15)));
      if (this.onLadder) {
        this.vel.y = fwd ? 3.2 : k.has('ShiftLeft') ? -3.2 : Math.max(this.vel.y, -1.2);
        // na escada fica mais fino e vai para o meio dela: assim passa pelo buraco do teto sem enroscar
        this.halfW = Math.min(HALF_W, S * 0.42);
        if (onIt && (fwd || k.has('ShiftLeft')) && !this.onGround) {
          const cxm = (f(this.pos.x) + 0.5) * S, czm = (f(this.pos.z) + 0.5) * S, a = Math.min(1, 10 * dt);
          const nx = this.pos.x + (cxm - this.pos.x) * a, nz = this.pos.z + (czm - this.pos.z) * a;
          if (!this.collides({ x: nx, y: this.pos.y, z: nz })) { this.pos.x = nx; this.pos.z = nz; }
        }
      }
    }
    // saiu da escada: volta ao tamanho normal assim que couber
    if ((!this.onLadder || this.flying || this.inWater) && this.halfW < HALF_W && !this.collides(this.pos, HALF_W)) this.halfW = HALF_W;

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
    // bloco saltitante: devolve a queda como pulo (sem dano). Parado em cima, o pulo também fica mais alto.
    if (this.onGround && !this.flying) {
      const under = this.world.getBlock(Math.floor(this.pos.x / S), Math.floor((this.pos.y - 0.05) / S), Math.floor(this.pos.z / S));
      this.onBounce = !!BLOCKS[under]?.bounce;
      if (this.onBounce && this.vel.y < -3) {
        this.vel.y = Math.min(24, -this.vel.y * 0.92);
        this.onGround = false;
        this.bounced = true; // main.js: toca um som e não conta como queda
      }
    } else if (!this.onGround) this.onBounce = false;
    if (hitY && !this.bounced) this.vel.y = 0;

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
