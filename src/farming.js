// Plantação: o trigo plantado em terra arada cresce sozinho em 4 fases (~3 minutos no total).
// Sem terra arada embaixo, a planta solta. No multijogador só o anfitrião faz crescer (e avisa os outros).
import { B, BLOCKS } from './blocks.js';

export class Farming {
  constructor(world) {
    this.world = world;
    this.crops = new Set(); // "x,y,z"
    this.t = 0;
  }
  track(x, y, z, b) {
    const k = `${x},${y},${z}`;
    if (BLOCKS[b]?.crop) this.crops.add(k); else this.crops.delete(k);
  }
  // authority: este computador decide o crescimento
  // rain: chovendo, cresce duas vezes mais rápido
  update(dt, authority, onPop, rain = false) {
    this.t -= dt;
    if (this.t > 0 || !authority) return;
    this.t = 2;
    for (const k of [...this.crops]) {
      const [x, y, z] = k.split(',').map(Number);
      if (!this.world.getChunk(Math.floor(x / 16), Math.floor(z / 16))) continue;
      const b = this.world.getBlock(x, y, z);
      if (!BLOCKS[b]?.crop) { this.crops.delete(k); continue; }
      if (this.world.getBlock(x, y - 1, z) !== B.FARMLAND) { this.world.setBlock(x, y, z, B.AIR); if (onPop) onPop(x, y, z, b); continue; }
      // cada fase leva ~45 s em média
      if (b < B.WHEAT3 && Math.random() < (rain ? 4 : 2) / 45) this.world.setBlock(x, y, z, b + 1);
    }
  }
}
