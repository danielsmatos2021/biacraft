// Mão/braço em primeira pessoa, renderizado numa passada própria (nunca atravessa paredes).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BLOCKS } from './blocks.js';
import { ITEMS } from './items.js';
import { blockIcon } from './icons.js';
import { makeTextureSet } from './textures.js';
import { TileNoise } from './noise.js';

// textura de tecido para a manga
export function fabricTexture(gray = false) {
  const N = 128, tn = new TileNoise(77);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const weave = ((x + y) % 4 < 2 ? 0.94 : 1.0) * ((x - y + 256) % 6 < 3 ? 0.97 : 1.0);
    const n = 0.85 + tn.fbm(u, v, 8, 3) * 0.3;
    const k = weave * n;
    const i = (y * N + x) * 4;
    if (gray) { data[i] = data[i + 1] = data[i + 2] = Math.min(255, k * 255); } else { data[i] = 0.20 * k * 255; data[i + 1] = 0.30 * k * 255; data[i + 2] = 0.42 * k * 255; }
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Hand {
  // aparência escolhida: cor da manga e da pele
  setLook(look) {
    if (!look) return;
    if (!this._grayFabric) this._grayFabric = fabricTexture(true);
    this.sleeveMat.map = this._grayFabric; this.sleeveMat.color.set(look.shirt); this.sleeveMat.needsUpdate = true;
    this.skinMat.color.set(look.skin);
  }

  constructor(aspect) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, aspect, 0.01, 10);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 0.5);
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    const sleeveMat = new THREE.MeshStandardMaterial({ map: fabricTexture(), roughness: 0.95 });
    this.sleeveMat = sleeveMat;
    const skinMat = this.skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9a383, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffc0a0),
    });

    const sleeve = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.15, 0.13, 3, 0.04), sleeveMat); // braço curto: só o punho aparece
    sleeve.position.z = -0.235;
    const cuff = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.16, 0.05, 3, 0.02), sleeveMat);
    cuff.position.z = -0.31;
    const hand = new THREE.Group();
    hand.position.z = -0.40;
    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.115, 0.1, 0.13, 4, 0.035), skinMat);
    const thumb = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.04, 0.08, 3, 0.017), skinMat);
    thumb.position.set(-0.06, 0.02, -0.03);
    thumb.rotation.y = 0.5;
    const fingers = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.06, 0.06, 3, 0.025), skinMat);
    fingers.position.set(0.002, -0.025, -0.075);
    hand.add(palm, thumb, fingers);
    this.arm = new THREE.Group();
    this.arm.add(sleeve, cuff, hand);
    this.arm.scale.setScalar(0.72); // braço/mão menores
    this.pivot.add(this.arm);

    // bloco segurado
    this.blockMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), []);
    this.blockMesh.position.set(-0.005, 0.07, -0.43);
    this.blockMesh.rotation.set(0.15, 0.7, 0.05);
    this.arm.add(this.blockMesh);
    this.blockMats = {};
    // ferramenta segurada (pega pelo cabo, cabeça para cima/frente)
    this.toolHolder = new THREE.Group();
    this.toolHolder.position.set(0.0, 0.0, -0.435);
    this.toolHolder.rotation.set(-0.3, 1.3, 0.06, 'YXZ'); // em pé, cabeça de perfil
    this.toolHolder.scale.setScalar(0.9);
    this.arm.add(this.toolHolder);
    this.tools = {};

    this.swingT = 1;
    this.eatK = 0; // 0..1: mão levando a comida à boca
    this.equipT = 1;
    this.light = 1; // 0 = na sombra
    this.held = null;
    this.time = 0;
  }

  setBlock(block) {
    if (block === this.held) return;
    this.held = block;
    this.equipT = 0;
    this._pending = block;
  }

  _toolMat(key, tint = 0xffffff) {
    const k = key + tint;
    if (!this.blockMats[k]) {
      const t = makeTextureSet(key);
      this.blockMats[k] = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, color: tint });
    }
    return this.blockMats[k];
  }

  _buildTool(id) {
    const it = ITEMS[id];
    const g = new THREE.Group();
    const wood = this._toolMat('planks', 0xc8aa90);
    const head = ['stone', 'iron_block', 'crystal_block'].includes(it.head) ? this._toolMat(it.head) : this._toolMat('planks');
    const box = (w, h, d, mat, x, y, z, rz = 0) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.3), mat);
      m.position.set(x, y, z); m.rotation.z = rz;
      g.add(m);
      return m;
    };
    if (it.tool === 'sword') {
      box(0.024, 0.11, 0.024, wood, 0, -0.03, 0);
      box(0.1, 0.022, 0.034, wood, 0, 0.035, 0);
      box(0.042, 0.33, 0.012, head, 0, 0.21, 0);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.03, 0.05, 4), head);
      tip.position.set(0, 0.4, 0); tip.scale.set(1, 1, 0.3); tip.rotation.y = Math.PI / 4;
      g.add(tip);
      g.traverse((o) => { o.castShadow = false; });
      return g;
    }
    const L = it.tool ? 0.36 : 0.3;
    box(0.024, L, 0.024, wood, 0, L / 2 - 0.08, 0);
    const top = L - 0.08;
    if (it.tool === 'pickaxe') {
      // arco em segmentos
      const n = 9, R = 0.2;
      for (let i = 0; i < n; i++) {
        const a = (i / (n - 1) - 0.5) * 1.5;
        const t = 1 - Math.abs(i / (n - 1) - 0.5) * 1.2;
        box(0.05, 0.034 * t + 0.012, 0.03 * t + 0.008, head, Math.sin(a) * R, top - R + Math.cos(a) * R, 0, -a);
      }
    } else if (it.tool === 'axe') {
      box(0.045, 0.08, 0.028, head, -0.005, top - 0.035, 0);
      const blade = box(0.075, 0.105, 0.012, head, 0.055, top - 0.04, 0);
      blade.scale.set(1, 1, 1);
    } else if (it.tool === 'shovel') {
      box(0.034, 0.03, 0.03, head, 0, top - 0.005, 0);
      box(0.07, 0.1, 0.012, head, 0, top + 0.055, 0);
    }
    g.traverse((o) => { o.castShadow = false; });
    return g;
  }

  // item plano (planta, couro, pena...) segurado na mão
  _plane(map) {
    if (!this.plantMesh) {
      this.plantMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshStandardMaterial({ alphaTest: 0.5, side: THREE.DoubleSide }));
      this.plantMesh.position.set(-0.005, 0.1, -0.43);
      this.plantMesh.rotation.set(0, 0.6, 0);
      this.arm.add(this.plantMesh);
    }
    this.plantMesh.material.map = map; this.plantMesh.material.needsUpdate = true;
    this.plantMesh.visible = true;
    this.blockMesh.visible = false;
  }

  _applyBlock(block) {
    for (const t of Object.values(this.tools)) t.visible = false;
    if (this.plantMesh) this.plantMesh.visible = false;
    if (ITEMS[block]?.icon || BLOCKS[block]?.shape) {
      this._plane(new THREE.TextureLoader().load(blockIcon(block), (t) => { t.colorSpace = THREE.SRGBColorSpace; }));
      return;
    }
    if (ITEMS[block]) {
      if (!this.tools[block]) { this.tools[block] = this._buildTool(block); this.toolHolder.add(this.tools[block]); }
      this.tools[block].visible = true;
      this.blockMesh.visible = false;
      return;
    }
    const def = BLOCKS[block];
    if (!def || !def.faces) { this.blockMesh.visible = false; return; }
    if (def.cross) { this._plane(makeTextureSet(def.faces[0]).map); return; }
    if (this.plantMesh) this.plantMesh.visible = false;
    this.blockMesh.material = def.faces.map((key) => {
      // bloco colorido: material próprio com a cor (a textura é a mesma)
      if (def.tint) {
        const tk = key + '#' + block;
        if (!this.blockMats[tk]) {
          const t = makeTextureSet(key);
          this.blockMats[tk] = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, color: new THREE.Color(...def.tint), transparent: key === 'glass' });
        }
        return this.blockMats[tk];
      }
      if (!this.blockMats[key]) {
        const t = makeTextureSet(key);
        const mat = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap });
        if (key === 'leaves') { mat.alphaTest = 0.5; mat.side = THREE.DoubleSide; }
        if (key === 'glass') { mat.transparent = true; }
        this.blockMats[key] = mat;
      }
      return this.blockMats[key];
    });
    this.blockMesh.visible = true;
  }

  swing() { this.swingT = 0; this.swings = (this.swings || 0) + 1; }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }

  // camQuat: orientação da câmera do mundo; env: Environment; lit: 0..1 (sol bloqueado?)
  update(dt, { camQuat, env, scene, speed, bob, lit, eating = false }) {
    this.time += dt;
    this.swingT = Math.min(1, this.swingT + dt / 0.28);
    this.equipT = Math.min(1, this.equipT + dt / 0.3);
    if (this._pending !== undefined && this.equipT > 0.5) { this._applyBlock(this._pending); this._pending = undefined; }

    // luz: direção do sol no espaço da câmera
    this.light += (lit - this.light) * Math.min(1, dt * 6);
    const inv = camQuat.clone().invert();
    const ld = env.sun.position.clone().sub(env.sun.target.position).normalize().applyQuaternion(inv);
    this.sun.position.copy(ld);
    this.sun.color.copy(env.sun.color);
    this.sun.intensity = env.sun.intensity * (0.15 + 0.85 * this.light);
    this.hemi.color.copy(env.hemi.color);
    this.hemi.groundColor.copy(env.hemi.groundColor);
    this.hemi.intensity = env.hemi.intensity;
    this.scene.environment = scene.environment;
    this.scene.environmentIntensity = scene.environmentIntensity * (0.5 + 0.5 * this.light);
    if (this.scene.environment) {
      this.scene.environmentRotation.setFromQuaternion(inv);
    }

    // animação
    const s = Math.sin(this.swingT * Math.PI);
    const s2 = Math.sin(Math.sqrt(this.swingT) * Math.PI);
    const eq = this.equipT < 0.5 ? this.equipT * 2 : (1 - this.equipT) * 2;
    const walk = Math.min(1, speed / 5);
    const bx = Math.cos(bob) * 0.018 * walk;
    const by = -Math.abs(Math.sin(bob)) * 0.022 * walk;
    const breathe = Math.sin(this.time * 1.6) * 0.004;

    // mais baixo e mais para o canto: aparece só a mão e parte do que ela segura
    this.pivot.position.set(0.38 + bx - s2 * 0.1, -0.27 + by + breathe - eq * 0.35 + s * 0.07, -0.2 - s * 0.10);
    this.pivot.rotation.set(0.22 - s * 0.9 + s2 * 0.2, 0.28 + s2 * 0.35, -0.08 + s * 0.2, 'YXZ');
    // comendo: leva o item para a frente da boca e balança
    this.eatK += ((eating ? 1 : 0) - this.eatK) * Math.min(1, dt * 10);
    if (this.eatK > 0.001) {
      const k = this.eatK, chew = Math.abs(Math.sin(this.time * 14)) * 0.025 * k;
      this.pivot.position.x += (0.17 - this.pivot.position.x) * k;
      this.pivot.position.y += (-0.17 - this.pivot.position.y) * k + chew;
      this.pivot.position.z += (-0.2 - this.pivot.position.z) * k;
      this.pivot.rotation.y += (0.55 - this.pivot.rotation.y) * k;
      this.pivot.rotation.x += (0.3 - this.pivot.rotation.x) * k;
    }
  }
}

// Verifica (barato) se o sol está bloqueado acima do jogador, para escurecer a mão.
export function sunVisible(world, S, eye, sunDir) {
  const o = { x: eye.x / S, y: eye.y / S, z: eye.z / S };
  const d = sunDir;
  const hit = world.raycast(o, d, 40 / S);
  return hit ? 0 : 1;
}

