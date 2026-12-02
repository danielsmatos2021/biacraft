// Física de blocos: areia/cascalho caem sem apoio e a água corre.
// Água: fonte (B.WATER, nível 8) e corrente (níveis 7..1). Uma célula corrente vale o maior entre
// "água logo acima" (7) e "vizinho lateral apoiado" (nível dele - 1); se der 0, seca.
import * as THREE from 'three';
import { B, BLOCKS } from './blocks.js';
import { S } from './config.js';

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const H4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const flowId = (k) => 30 + k;
const level = (b) => BLOCKS[b]?.level || 0;
// pode ser ocupado por água ou por um bloco caindo
const replaceable = (b) => b === B.AIR || !!BLOCKS[b].cross;

export class BlockPhysics {
  constructor(world, scene, materials) {
    this.world = world;
    this.scene = scene;
    this.materials = materials;
    this.queue = new Set();     // células a reavaliar
    this.falling = [];          // blocos caindo
    this.tickT = 0;
    this.enabled = true;
  }

  // chamado sempre que um bloco muda: reavalia ele e os vizinhos
  notify(x, y, z) {
    this.queue.add(`${x},${y},${z}`);
    for (const [dx, dy, dz] of N6) this.queue.add(`${x + dx},${y + dy},${z + dz}`);
  }

  set(x, y, z, b) {
    this.world.setBlock(x, y, z, b, false); // remalha em lote (world.update)
  }

  update(dt) {
    this.updateFalling(dt);
    if (!this.enabled) return;
    this.tickT -= dt;
    if (this.tickT > 0 || !this.queue.size) return;
    this.tickT = 0.18; // velocidade da água
    const cells = [...this.queue];
    this.queue.clear();
    let budget = 400;
    for (const k of cells) {
      if (budget-- <= 0) { this.queue.add(k); continue; }
      const [x, y, z] = k.split(',').map(Number);
      this.step(x, y, z);
    }
  }

  step(x, y, z) {
    const w = this.world;
    if (!w.getChunk(Math.floor(x / 16), Math.floor(z / 16))) return;
    const b = w.getBlock(x, y, z);
    // ---- gravidade ----
    if (BLOCKS[b].gravity) {
      const below = w.getBlock(x, y - 1, z);
      if (y > 0 && (replaceable(below) || BLOCKS[below].liquid)) {
        this.set(x, y, z, B.AIR);
        this.spawnFalling(x, y, z, b);
      }
      return;
    }
    // ---- água ----
    const lv = level(b);
    if (lv === 8) {
      // fonte: só alimenta os vizinhos (eles se reavaliam sozinhos)
      return;
    }
    if (!(lv > 0 || replaceable(b))) return;
    let want = 0;
    if (level(w.getBlock(x, y + 1, z)) > 0) want = 7; // caindo de cima
    for (const [dx, dz] of H4) {
      const nb = w.getBlock(x + dx, y, z + dz);
      const nl = level(nb);
      if (nl <= 1) continue;
      // o vizinho só espalha para os lados se estiver apoiado (não pode cair)
      const under = w.getBlock(x + dx, y - 1, z + dz);
      if (replaceable(under) || (level(under) > 0 && level(under) < 8 && nl < 8)) continue;
      want = Math.max(want, nl - 1);
    }
    if (want === lv) return;
    if (want <= 0) { if (lv > 0) this.set(x, y, z, B.AIR); return; }
    this.set(x, y, z, flowId(want));
  }

  // ---- blocos caindo (malha animada) ----
  spawnFalling(x, y, z, b) {
    const def = BLOCKS[b];
    const geo = new THREE.BoxGeometry(S, S, S);
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const mats = def.faces.map((k) => this.materials.list[this.materials.index[k]]);
    // BoxGeometry: +x, -x, +y, -y, +z, -z — mesma ordem das faces dos blocos
    const mesh = new THREE.Mesh(geo, mats);
    mesh.castShadow = true;
    mesh.position.set((x + 0.5) * S, (y + 0.5) * S, (z + 0.5) * S);
    this.scene.add(mesh);
    this.falling.push({ mesh, b, x, z, vy: 0, y: y * S });
  }

  updateFalling(dt) {
    const w = this.world;
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.vy = Math.max(-30, f.vy - 25 * dt);
      const ny = f.y + f.vy * dt;
      // percorre célula por célula (rápido demais pularia o chão)
      let hitCell = null;
      for (let c = Math.floor(f.y / S) - 1; c >= Math.floor(ny / S); c--) {
        const bb = w.getBlock(f.x, c, f.z);
        if (c < 0 || !(replaceable(bb) || BLOCKS[bb].liquid)) { hitCell = c; break; }
      }
      if (hitCell !== null) {
        // pousa na célula de cima do bloco atingido
        const ly = hitCell + 1;
        const cur = w.getBlock(f.x, ly, f.z);
        if (replaceable(cur) || BLOCKS[cur].liquid) w.setBlock(f.x, ly, f.z, f.b);
        this.scene.remove(f.mesh); f.mesh.geometry.dispose();
        this.falling.splice(i, 1);
        if (this.onLand) this.onLand(f.x, ly, f.z, f.b);
        continue;
      }
      f.y = ny;
      f.mesh.position.y = f.y + 0.5 * S;
    }
  }
}
