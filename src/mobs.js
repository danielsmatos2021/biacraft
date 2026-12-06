// Animais: vaca, porco, ovelha, galinha, cachorro e gato (que podem virar bichos de estimação). Modelos orgânicos (esferas/cápsulas deformadas),
// física simples contra os voxels, IA de vagar/pastar/fugir e sons.
import * as THREE from 'three';
import { B, BLOCKS } from './blocks.js';
import { I } from './items.js';
import { S } from './config.js';
import { TileNoise } from './noise.js';

const MAX_MOBS = 22;
const tn = new TileNoise(909);

// ---------- texturas ----------
function dataTex(N, fn) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [r, g, b] = fn(x / N, y / N);
    const i = (y * N + x) * 4;
    d[i] = r * 255; d[i + 1] = g * 255; d[i + 2] = b * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
let TEX = null;
function textures() {
  if (TEX) return TEX;
  TEX = {
    // malhado preto e branco com pelo
    cow: dataTex(256, (u, v) => {
      const spot = tn.fbm(u, v, 3, 4, 0.55);
      const hair = 0.9 + tn.fbmA(u, v, 64, 8, 2) * 0.15;
      const k = spot > 0.52 ? 0.09 : 0.86;
      return [k * hair, k * hair * 0.97, k * hair * 0.93];
    }),
    // pele rosada com leve manchado
    pig: dataTex(128, (u, v) => {
      const n = tn.fbm(u, v, 6, 3);
      const k = 0.9 + n * 0.15;
      return [0.93 * k, 0.66 * k, 0.62 * k];
    }),
    // penas brancas
    chicken: dataTex(128, (u, v) => {
      const f = tn.fbmA(u, v, 16, 48, 2);
      const k = 0.85 + f * 0.18;
      return [k, k * 0.98, k * 0.93];
    }),
    wool: dataTex(128, (u, v) => {
      const [f1, f2] = tn.worley(u, v, 10);
      const k = 0.78 + Math.min(1, (f2 - f1) * 3) * 0.12 + tn.fbm(u, v, 32, 2) * 0.1;
      return [k, k * 0.97, k * 0.9];
    }),
  };
  return TEX;
}

// ---------- geometrias ----------
const sphere = (r, sx = 1, sy = 1, sz = 1, seg = 20) => {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));
  g.scale(sx, sy, sz);
  return g;
};
const capsule = (r, len, seg = 12) => new THREE.CapsuleGeometry(r, len, 4, seg);
// esfera "fofa" (lã): desloca os vértices com ruído
function lumpy(r, sx, sy, sz, amt = 0.12, freq = 3) {
  const g = new THREE.IcosahedronGeometry(r, 5);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = tn.fbm((v.x + 1) * 0.5, (v.y + v.z + 2) * 0.25, freq * 2, 3);
    const bump = 1 + (n - 0.5) * amt * 2 + Math.abs(Math.sin(v.x * 9) * Math.sin(v.y * 11) * Math.sin(v.z * 10)) * amt * 0.6;
    p.setXYZ(i, v.x * r * bump * sx, v.y * r * bump * sy, v.z * r * bump * sz);
  }
  g.computeVertexNormals();
  return g;
}

function std(opts) { return new THREE.MeshStandardMaterial({ roughness: 0.85, ...opts }); }

function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
// perna articulada no quadril: o grupo gira, a malha pende para baixo
function leg(parent, mat, x, y, z, r, len, hoofMat = null) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  add(pivot, capsule(r, len), mat, 0, -len / 2 - r * 0.2, 0);
  if (hoofMat) add(pivot, new THREE.CylinderGeometry(r * 1.05, r * 1.15, r * 1.2, 10), hoofMat, 0, -len - r * 0.4, 0);
  parent.userData.legs = parent.userData.legs || [];
  parent.userData.legs.push(pivot);
  return pivot;
}

// Cada modelo devolve { root, body, head, legs[], mats[] }; frente = +Z, pés em y = 0.
const BUILD = {
  cow() {
    const T = textures();
    const hide = std({ map: T.cow, roughness: 0.8 });
    const dark = std({ color: 0x2a2320, roughness: 0.6 });
    const pink = std({ color: 0xd9a3a0, roughness: 0.55 });
    const horn = std({ color: 0xe8dcc0, roughness: 0.4 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    add(body, capsule(0.33, 0.72, 16), hide, 0, 0.98, 0, Math.PI / 2).scale.set(0.92, 1, 1.05);
    add(body, sphere(0.3, 1, 0.95, 1.1), hide, 0, 1.03, -0.42);  // ancas
    add(body, sphere(0.31, 1, 1, 1), hide, 0, 1.0, 0.36);        // peito
    add(body, sphere(0.1, 1.1, 0.7, 1), pink, 0, 0.66, -0.25);   // úbere
    const tail = new THREE.Group(); tail.position.set(0, 1.2, -0.68); body.add(tail);
    add(tail, new THREE.CylinderGeometry(0.018, 0.012, 0.6, 6), hide, 0, -0.3, 0);
    add(tail, sphere(0.045, 1, 1.8, 1), dark, 0, -0.62, 0);
    for (const [x, z] of [[0.19, 0.4], [-0.19, 0.4], [0.19, -0.42], [-0.19, -0.42]]) leg(body, hide, x, 0.84, z, 0.075, 0.6, dark);
    const head = new THREE.Group(); head.position.set(0, 1.18, 0.62); body.add(head);
    add(head, capsule(0.13, 0.18, 12), hide, 0, 0, 0.0, 0.9);     // pescoço
    add(head, sphere(0.17, 0.85, 0.9, 1.35), hide, 0, 0.05, 0.22, 0.5);
    add(head, sphere(0.12, 1.05, 0.85, 0.9), pink, 0, -0.08, 0.42);  // focinho
    add(head, sphere(0.02), dark, 0.045, -0.06, 0.52); add(head, sphere(0.02), dark, -0.045, -0.06, 0.52);
    add(head, sphere(0.022), dark, 0.115, 0.1, 0.28); add(head, sphere(0.022), dark, -0.115, 0.1, 0.28); // olhos
    add(head, sphere(0.07, 1.4, 0.35, 0.8), hide, 0.2, 0.14, 0.12, 0, 0, -0.3);
    add(head, sphere(0.07, 1.4, 0.35, 0.8), hide, -0.2, 0.14, 0.12, 0, 0, 0.3);
    add(head, new THREE.ConeGeometry(0.025, 0.12, 8), horn, 0.1, 0.25, 0.12, 0, 0, -0.6);
    add(head, new THREE.ConeGeometry(0.025, 0.12, 8), horn, -0.1, 0.25, 0.12, 0, 0, 0.6);
    return { root, body, head, tail, legs: body.userData.legs, mats: [hide, pink] };
  },
  pig() {
    const T = textures();
    const skin = std({ map: T.pig, roughness: 0.55 });
    const snoutM = std({ color: 0xd98b8b, roughness: 0.5 });
    const dark = std({ color: 0x241a1a, roughness: 0.5 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    add(body, capsule(0.27, 0.5, 16), skin, 0, 0.52, 0, Math.PI / 2).scale.set(1, 0.95, 1);
    for (const [x, z] of [[0.14, 0.27], [-0.14, 0.27], [0.14, -0.27], [-0.14, -0.27]]) leg(body, skin, x, 0.36, z, 0.06, 0.22, snoutM);
    const tail = new THREE.Group(); tail.position.set(0, 0.6, -0.52); body.add(tail);
    add(tail, new THREE.TorusGeometry(0.04, 0.012, 6, 12, Math.PI * 1.6), skin, 0, 0, -0.02, 0, Math.PI / 2, 0);
    const head = new THREE.Group(); head.position.set(0, 0.6, 0.42); body.add(head);
    add(head, sphere(0.21, 1, 0.95, 0.95), skin, 0, 0, 0.1);
    add(head, new THREE.CylinderGeometry(0.085, 0.09, 0.08, 16), snoutM, 0, -0.04, 0.3, Math.PI / 2);
    add(head, sphere(0.016), dark, 0.03, -0.04, 0.345); add(head, sphere(0.016), dark, -0.03, -0.04, 0.345);
    add(head, sphere(0.02), dark, 0.1, 0.06, 0.25); add(head, sphere(0.02), dark, -0.1, 0.06, 0.25);
    add(head, new THREE.ConeGeometry(0.07, 0.13, 3), skin, 0.12, 0.17, 0.13, 0.7, 0, -0.4);
    add(head, new THREE.ConeGeometry(0.07, 0.13, 3), skin, -0.12, 0.17, 0.13, 0.7, 0, 0.4);
    return { root, body, head, tail, legs: body.userData.legs, mats: [skin, snoutM] };
  },
  sheep() {
    const T = textures();
    const wool = std({ map: T.wool, roughness: 1 });
    const face = std({ color: 0x3b332e, roughness: 0.7 });
    const eye = std({ color: 0xd8c27a, roughness: 0.3 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    add(body, lumpy(0.4, 0.82, 0.78, 1.1, 0.1, 3), wool, 0, 0.78, 0);
    for (const [x, z] of [[0.15, 0.27], [-0.15, 0.27], [0.15, -0.27], [-0.15, -0.27]]) leg(body, face, x, 0.52, z, 0.045, 0.42);
    const tail = new THREE.Group(); tail.position.set(0, 0.85, -0.45); body.add(tail);
    add(tail, lumpy(0.08, 1, 1, 1, 0.15, 4), wool, 0, -0.04, 0);
    const head = new THREE.Group(); head.position.set(0, 0.95, 0.42); body.add(head);
    add(head, sphere(0.13, 0.75, 0.85, 1.35), face, 0, 0, 0.12, 0.45);
    add(head, lumpy(0.12, 1.05, 0.7, 0.9, 0.15, 4), wool, 0, 0.1, 0.02);
    add(head, sphere(0.018), eye, 0.08, 0.04, 0.16); add(head, sphere(0.018), eye, -0.08, 0.04, 0.16);
    add(head, sphere(0.06, 1.5, 0.3, 0.6), face, 0.14, 0.04, 0.06, 0, 0, -0.4);
    add(head, sphere(0.06, 1.5, 0.3, 0.6), face, -0.14, 0.04, 0.06, 0, 0, 0.4);
    return { root, body, head, tail, legs: body.userData.legs, mats: [wool, face] };
  },
  chicken() {
    const T = textures();
    const feat = std({ map: T.chicken, roughness: 0.9 });
    const red = std({ color: 0xc0201c, roughness: 0.5 });
    const beak = std({ color: 0xe0a030, roughness: 0.45 });
    const dark = std({ color: 0x111111, roughness: 0.3 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    add(body, sphere(0.15, 0.85, 0.85, 1.15), feat, 0, 0.32, 0);
    add(body, sphere(0.09, 0.5, 1.1, 1.2), feat, 0.12, 0.33, -0.01, 0.2);  // asas
    add(body, sphere(0.09, 0.5, 1.1, 1.2), feat, -0.12, 0.33, -0.01, 0.2);
    const tail = new THREE.Group(); tail.position.set(0, 0.38, -0.15); body.add(tail);
    add(tail, sphere(0.08, 0.5, 1.3, 0.8), feat, 0, 0.06, -0.02, -0.6);
    for (const x of [0.05, -0.05]) {
      const p = leg(body, beak, x, 0.2, 0.0, 0.012, 0.15);
      add(p, new THREE.BoxGeometry(0.05, 0.01, 0.06), beak, 0, -0.19, 0.02);
    }
    const head = new THREE.Group(); head.position.set(0, 0.46, 0.13); body.add(head);
    add(head, sphere(0.075, 0.9, 1, 1), feat, 0, 0.02, 0.02);
    add(head, new THREE.ConeGeometry(0.022, 0.06, 8), beak, 0, 0.01, 0.11, Math.PI / 2);
    add(head, sphere(0.04, 0.35, 0.9, 1.1), red, 0, 0.1, 0.02);
    add(head, sphere(0.02, 0.6, 1.2, 0.8), red, 0, -0.04, 0.08);
    add(head, sphere(0.011), dark, 0.05, 0.04, 0.05); add(head, sphere(0.011), dark, -0.05, 0.04, 0.05);
    return { root, body, head, tail, legs: body.userData.legs, mats: [feat] };
  },
  // cachorro e gato: cor sorteada; podem ser domados com carne
  dog() {
    const col = [0x8a5a32, 0xc9a165, 0x2a2320, 0xe8e2d6, 0x6b4a33][Math.floor(Math.random() * 5)];
    const fur = std({ color: col, roughness: 0.9 });
    const dark = std({ color: 0x1a1412, roughness: 0.4 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    add(body, capsule(0.15, 0.36, 14), fur, 0, 0.42, 0, Math.PI / 2);
    for (const [x, z] of [[0.09, 0.18], [-0.09, 0.18], [0.09, -0.18], [-0.09, -0.18]]) leg(body, fur, x, 0.34, z, 0.045, 0.24);
    const tail = new THREE.Group(); tail.position.set(0, 0.5, -0.32); body.add(tail);
    add(tail, capsule(0.025, 0.2, 6), fur, 0, 0.08, -0.06, -0.7);
    const head = new THREE.Group(); head.position.set(0, 0.6, 0.3); body.add(head);
    add(head, sphere(0.13, 0.95, 0.9, 1), fur, 0, 0, 0.02);
    add(head, sphere(0.07, 0.9, 0.75, 1.3), fur, 0, -0.04, 0.14);  // focinho
    add(head, sphere(0.025), dark, 0, -0.02, 0.23);                  // nariz
    add(head, sphere(0.018), dark, 0.06, 0.04, 0.1); add(head, sphere(0.018), dark, -0.06, 0.04, 0.1);
    add(head, sphere(0.05, 0.5, 1.3, 0.8), fur, 0.11, 0.02, -0.01, 0, 0, -0.35);  // orelhas caídas
    add(head, sphere(0.05, 0.5, 1.3, 0.8), fur, -0.11, 0.02, -0.01, 0, 0, 0.35);
    return { root, body, head, tail, legs: body.userData.legs, mats: [fur] };
  },
  cat() {
    const col = [0xe08a3c, 0x8a8a90, 0x22201e, 0xf0ece4, 0xb07a4a][Math.floor(Math.random() * 5)];
    const fur = std({ color: col, roughness: 0.9 });
    const dark = std({ color: 0x1a1412, roughness: 0.4 });
    const eye = std({ color: 0x9fdc5a, roughness: 0.2 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    add(body, capsule(0.1, 0.28, 12), fur, 0, 0.3, 0, Math.PI / 2);
    for (const [x, z] of [[0.06, 0.13], [-0.06, 0.13], [0.06, -0.13], [-0.06, -0.13]]) leg(body, fur, x, 0.24, z, 0.03, 0.17);
    const tail = new THREE.Group(); tail.position.set(0, 0.34, -0.22); body.add(tail);
    add(tail, capsule(0.02, 0.3, 6), fur, 0, 0.14, -0.04, -0.3);
    const head = new THREE.Group(); head.position.set(0, 0.42, 0.2); body.add(head);
    add(head, sphere(0.095, 1.05, 0.9, 0.95), fur, 0, 0, 0.02);
    add(head, sphere(0.015), dark, 0, -0.02, 0.11);
    add(head, sphere(0.018), eye, 0.04, 0.02, 0.085); add(head, sphere(0.018), eye, -0.04, 0.02, 0.085);
    add(head, new THREE.ConeGeometry(0.035, 0.07, 4), fur, 0.055, 0.09, 0, 0, 0, -0.25);  // orelhas em pé
    add(head, new THREE.ConeGeometry(0.035, 0.07, 4), fur, -0.055, 0.09, 0, 0, 0, 0.25);
    return { root, body, head, tail, legs: body.userData.legs, mats: [fur] };
  },
  // Sombra: vulto escuro e magro, olhos brilhando; aparece no escuro e se desfaz ao sol
  shade() {
    const dark = std({ color: 0x0c0a14, roughness: 0.55, transparent: true, opacity: 0.9 });
    const eye = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fe8ff, emissiveIntensity: 4 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    for (const x of [0.1, -0.1]) leg(body, dark, x, 0.86, 0, 0.055, 0.76);
    for (const x of [0.27, -0.27]) leg(body, dark, x, 1.5, 0, 0.045, 0.78);
    add(body, lumpy(0.2, 1.05, 1.75, 0.62, 0.16, 4), dark, 0, 1.2, 0);
    const head = new THREE.Group(); head.position.set(0, 1.72, 0.02); body.add(head);
    add(head, lumpy(0.14, 0.95, 1.15, 1, 0.14, 4), dark, 0, 0, 0);
    add(head, sphere(0.022, 1.4, 0.7, 0.6), eye, 0.055, 0.02, 0.125); add(head, sphere(0.022, 1.4, 0.7, 0.6), eye, -0.055, 0.02, 0.125);
    // fiapos de fumaça escura
    const tail = new THREE.Group(); tail.position.set(0, 1.0, -0.12); body.add(tail);
    for (let i = 0; i < 3; i++) add(tail, sphere(0.07 - i * 0.015), dark, (i - 1) * 0.05, -0.1 - i * 0.12, -0.05 * i);
    return { root, body, head, tail, legs: body.userData.legs, mats: [dark] };
  },
  // Lodo: bolha de lama brilhante que anda pulando
  mud() {
    const goo = new THREE.MeshPhysicalMaterial({ color: 0x4a5a22, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.2 });
    const eyeW = std({ color: 0xf4f0d8, roughness: 0.3 });
    const pupil = std({ color: 0x090806, roughness: 0.2 });
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    body.userData.legs = [];
    add(body, lumpy(0.36, 1.1, 0.82, 1.05, 0.09, 3), goo, 0, 0.3, 0);
    const head = new THREE.Group(); head.position.set(0, 0.42, 0.25); body.add(head);
    for (const x of [0.11, -0.11]) { add(head, sphere(0.07), eyeW, x, 0.04, 0.05); add(head, sphere(0.032), pupil, x, 0.045, 0.11); }
    add(head, new THREE.TorusGeometry(0.06, 0.012, 6, 12, Math.PI), pupil, 0, -0.09, 0.08, 0, 0, Math.PI);
    return { root, body, head, tail: null, legs: [], mats: [goo] };
  },
};

const SPECIES = {
  cow: { hp: 10, speed: 1.1, w: 0.45, h: 1.45, legLen: 0.6, weight: 3, herd: [2, 4], drops: () => [[I.LEATHER, rndi(0, 2)], [I.MEAT, rndi(1, 3)]] },
  pig: { hp: 10, speed: 1.2, w: 0.35, h: 0.9, legLen: 0.25, weight: 2, herd: [2, 3], drops: () => [[I.MEAT, rndi(1, 3)]] },
  sheep: { hp: 8, speed: 1.0, w: 0.4, h: 1.15, legLen: 0.45, weight: 3, herd: [2, 4], drops: () => [[B.WOOL, rndi(1, 2)]] },
  chicken: { hp: 4, speed: 0.9, w: 0.2, h: 0.6, legLen: 0.16, weight: 2, herd: [2, 4], drops: () => [[I.FEATHER, rndi(0, 2)]] },
  dog: { hp: 12, speed: 1.6, w: 0.22, h: 0.75, legLen: 0.24, weight: 0.6, herd: [1, 2], pet: true, drops: () => [] },
  cat: { hp: 8, speed: 1.5, w: 0.16, h: 0.52, legLen: 0.17, weight: 0.5, herd: [1, 1], pet: true, drops: () => [] },
  // monstros (weight 0: não nascem em bandos de dia)
  shade: { hp: 14, speed: 2.4, w: 0.28, h: 1.9, legLen: 0.78, weight: 0, herd: [1, 1], hostile: true, dmg: 2, burns: true, drops: () => [[I.COAL, rndi(0, 2)]] },
  mud: { hp: 10, speed: 2.2, w: 0.4, h: 0.72, legLen: 0.3, weight: 0, herd: [1, 1], hostile: true, dmg: 1, hop: true, drops: () => [[I.IRON_INGOT, Math.random() < 0.3 ? 1 : 0], [I.SEEDS, rndi(0, 2)]] },
};
// o que cada animal come (dar comida = ele fica apaixonado; dois apaixonados perto têm um filhote)
const FOODS = { cow: [I.WHEAT], sheep: [I.WHEAT], pig: [I.WHEAT, I.APPLE], chicken: [I.SEEDS], dog: [I.MEAT, I.COOKED_MEAT], cat: [I.MEAT, I.COOKED_MEAT] };
export const likesFood = (type, id) => !!FOODS[type]?.includes(id);
const TYPES = ['cow', 'pig', 'sheep', 'chicken', 'shade', 'mud', 'dog', 'cat']; // ordem fixa: o índice vai pela rede
const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = (a, b) => Math.floor(rnd(a, b + 1));
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

class Mob {
  constructor(type, x, y, z, id = 0) {
    this.id = id;
    this.type = type;
    this.spec = SPECIES[type];
    const m = BUILD[type]();
    Object.assign(this, m);
    this.pos = new THREE.Vector3(x, y, z);
    this.vel = new THREE.Vector3();
    this.heading = Math.random() * Math.PI * 2;
    this.want = this.heading;
    this.hp = this.spec.hp;
    this.state = 'idle'; this.timer = rnd(1, 4);
    this.phase = 0; this.graze = 0; this.hurt = 0; this.dead = 0;
    this.onGround = false; this.stepY = 0;
    this.callT = rnd(4, 20);
    this.scale = this.baseScale = type === 'chicken' ? 1 : rnd(0.92, 1.08);
    this.root.scale.setScalar(this.scale);
    this.grow = 1;     // filhote: 0..1
    this.love = 0;     // segundos apaixonado (depois de comer)
    this.loveCd = 0;   // descanso antes de ter outro filhote
    this.attackT = 0; this.hopT = 0;
  }
}

export class Mobs {
  constructor(scene, world, audio) {
    this.scene = scene; this.world = world; this.audio = audio;
    this.list = [];
    this.spawnT = 2;
    this.onDrop = null; // (id, n) => void
    // multijogador: o anfitrião (authority) simula; os outros recebem as posições
    this.net = null;
    this.authority = true;
    this.nextId = 1;
    this.snapT = 0;
  }

  setNet(net, authority) {
    this.net = net;
    this.setAuthority(authority);
  }
  setAuthority(a) {
    if (a && !this.authority) {
      // virou anfitrião: assume os animais que já estavam na tela
      for (const m of this.list) { m.state = 'idle'; m.timer = rnd(1, 3); m.vel.set(0, 0, 0); m.target = null; }
      this.spawnT = 2;
    }
    this.authority = a;
  }
  newId() { return (this.net ? this.net.id * 100000 : 0) + this.nextId++; }

  // ---- monstros ----
  // darkAt(x, y, z) em metros: true se ali está escuro o bastante (noite ou subterrâneo, longe de tochas)
  spawnHostiles(players) {
    if (this.peaceful || !this.darkAt) return;
    const hostiles = this.list.filter((m) => m.spec.hostile && !m.dead).length;
    if (hostiles >= 5 * Math.min(3, players.length)) return;
    const p = players[Math.floor(Math.random() * players.length)].pos;
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * Math.PI * 2, d = rnd(14, 30);
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (!this.world.getChunk(Math.floor(x / S / 16), Math.floor(z / S / 16))?.mesh) continue;
      // procura um lugar para ficar de pé perto da altura do jogador (inclui cavernas)
      for (let dy = 10; dy >= -14; dy -= S) {
        const y = Math.floor((p.y + dy) / S) * S;
        if (!this.solid(x, y - S * 0.5, z) || this.solid(x, y + 0.1, z) || this.solid(x, y + 1.0, z) || this.solid(x, y + 1.8, z)) continue;
        if (BLOCKS[this.blockAt(x, y + 0.1, z)].liquid) break;
        const under = this.darkAt(x, y, z);
        if (!under) break;
        if (players.some((o) => Math.hypot(o.pos.x - x, o.pos.y - y, o.pos.z - z) < 12)) break;
        const type = under === 'cave' ? (Math.random() < 0.55 ? 'mud' : 'shade') : (Math.random() < 0.7 ? 'shade' : 'mud');
        const mob = new Mob(type, x, y, z, this.newId());
        mob.state = 'idle'; mob.timer = 1;
        this.scene.add(mob.root);
        this.list.push(mob);
        return;
      }
    }
  }

  // dar comida a um animal; retorna true se ele aceitou
  // cachorro/gato: retorna 'tame' (domou), 'try' (comeu mas ainda não confia), 'mp' (no multijogador só o anfitrião)
  feed(mob, itemId) {
    if (mob.dead || mob.spec.hostile || !likesFood(mob.type, itemId)) return false;
    if (mob.spec.pet) {
      if (mob.pet) { mob.hp = mob.spec.hp; mob.love = 3; return true; }
      if (!this.authority) return 'mp';
      mob.love = 2;
      return Math.random() < 0.5 ? 'tame' : 'try';
    }
    if (mob.grow < 1) { mob.grow = Math.min(1, mob.grow + 0.15); return true; } // filhote cresce mais rápido
    if (mob.love > 0 || mob.loveCd > 0) return false;
    if (!this.authority) { if (this.net) this.net.send({ t: 'mobfeed', id: mob.id, item: itemId }); mob.love = 20; return true; }
    mob.love = 20;
    return true;
  }
  // ---- bichos de estimação ----
  tame(m, name) {
    m.pet = true; m.name = name || (m.type === 'dog' ? 'Totó' : 'Mimi'); m.sit = false;
    m.state = 'idle'; m.love = 4;
    this._nameTag(m);
    this.audio.animal(m.type, 1);
    if (this.onPetsChanged) this.onPetsChanged();
  }
  togglePetSit(m) { m.sit = !m.sit; m.vel.x = m.vel.z = 0; if (this.onPetsChanged) this.onPetsChanged(); return m.sit; }
  _nameTag(m) {
    if (m.tag) { this.scene.remove(m.tag); m.tag.material.map.dispose(); }
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(250, g.measureText(m.name).width + 28);
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.roundRect(128 - w / 2, 8, w, 48, 18); g.fill();
    g.fillStyle = '#fff'; g.fillText(m.name, 128, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    m.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
    m.tag.scale.set(1.0, 0.25, 1);
    this.scene.add(m.tag);
  }
  // dados para salvar / recriar
  petsData() {
    const r = (v) => Math.round(v * 100) / 100;
    const live = this.list.filter((m) => m.pet && !m.dead).map((m) => ({ type: m.type, name: m.name, sit: !!m.sit, x: r(m.pos.x), y: r(m.pos.y), z: r(m.pos.z), color: m.mats[0].color.getHex() }));
    return [...live, ...(this.pendingPets || [])];
  }
  loadPets(arr) { this.pendingPets = Array.isArray(arr) ? arr.filter((p) => SPECIES[p.type]?.pet) : []; }
  _spawnPet(p, x, y, z) {
    const m = new Mob(p.type, x, y, z, this.newId());
    if (p.color != null) m.mats[0].color.setHex(p.color);
    m.pet = true; m.name = p.name; m.sit = !!p.sit;
    this._nameTag(m);
    this.scene.add(m.root);
    this.list.push(m);
    return m;
  }
  // chão livre perto de um ponto (metros), ou null
  _standNear(x, y, z) {
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2, d = 1 + Math.random() * 1.5;
      const nx = x + Math.cos(a) * d, nz = z + Math.sin(a) * d;
      for (let dy = 2; dy >= -3; dy -= S) {
        const ny = Math.floor((y + dy) / S) * S;
        if (this.solid(nx, ny - S * 0.5, nz) && !this.solid(nx, ny + 0.1, nz) && !this.solid(nx, ny + 0.6, nz)) return [nx, ny, nz];
      }
    }
    return null;
  }
  _updatePending(player) {
    if (!this.pendingPets?.length || !this.authority) return;
    const loaded = (x, z) => !!this.world.getChunk(Math.floor(x / S / 16), Math.floor(z / S / 16))?.mesh;
    for (let i = this.pendingPets.length - 1; i >= 0; i--) {
      const p = this.pendingPets[i];
      let spot = null;
      if (loaded(p.x, p.z) && Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 80) spot = [p.x, p.y, p.z];
      else if (!p.sit && loaded(player.pos.x, player.pos.z)) spot = this._standNear(player.pos.x, player.pos.y, player.pos.z);
      if (!spot) continue;
      this._spawnPet(p, ...spot);
      this.pendingPets.splice(i, 1);
    }
  }
  // segue o dono; sentado fica parado; o cachorro defende o dono dos monstros
  petThink(m, dt, player) {
    m.attackT -= dt;
    const d = Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z), dy = Math.abs(player.pos.y - m.pos.y);
    m.lookAt = false;
    let speed = 0;
    if (m.sit) { m.state = 'idle'; m.grazing = false; }
    else {
      const foe = m.type === 'dog' && this.list.find((o) => o.spec.hostile && !o.dead && o.pos.distanceTo(player.pos) < 10 && o.pos.distanceTo(m.pos) < 14);
      if (foe) {
        m.state = 'chase';
        m.want = Math.atan2(foe.pos.x - m.pos.x, foe.pos.z - m.pos.z);
        speed = m.spec.speed * 2.6;
        if (foe.pos.distanceTo(m.pos) < 0.9 + foe.spec.w && m.attackT <= 0) { m.attackT = 0.8; this.hit(foe, 4, m.pos); this.audio.animal('dog', 1); }
      } else if (d > 26 || dy > 10) {
        // ficou longe: aparece perto do dono
        const spot = this._standNear(player.pos.x, player.pos.y, player.pos.z);
        if (spot) { m.pos.set(...spot); m.vel.set(0, 0, 0); }
      } else if (d > 3) {
        m.state = 'follow';
        m.want = Math.atan2(player.pos.x - m.pos.x, player.pos.z - m.pos.z);
        speed = m.spec.speed * (d > 7 ? 3.2 : 1.8);
      } else {
        m.timer -= dt;
        if (m.timer <= 0) { m.timer = rnd(2, 5); m.state = Math.random() < 0.3 ? 'walk' : 'idle'; m.want = m.heading + rnd(-1.5, 1.5); }
        if (m.state === 'walk') speed = m.spec.speed * 0.6;
        m.lookAt = m.state === 'idle';
        if (m.lookAt) m.lookYaw = angDiff(m.heading, Math.atan2(player.pos.x - m.pos.x, player.pos.z - m.pos.z));
      }
    }
    m.heading += angDiff(m.heading, m.want) * Math.min(1, dt * 5);
    const tx = Math.sin(m.heading) * speed, tz = Math.cos(m.heading) * speed;
    const acc = m.onGround ? 8 : 1;
    m.vel.x += (tx - m.vel.x) * Math.min(1, dt * acc);
    m.vel.z += (tz - m.vel.z) * Math.min(1, dt * acc);
  }

  _hearts(m) {
    if (!m.heartSprite) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.font = '52px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('❤️', 32, 36);
      const t = new THREE.CanvasTexture(c);
      m.heartSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
      m.heartSprite.scale.setScalar(0.3);
      this.scene.add(m.heartSprite);
    }
    return m.heartSprite;
  }
  breed(m) {
    const mate = this.list.find((o) => o !== m && o.type === m.type && o.love > 0 && !o.dead && o.pos.distanceTo(m.pos) < 3);
    if (!mate) {
      // vai até um par apaixonado
      const far = this.list.find((o) => o !== m && o.type === m.type && o.love > 0 && !o.dead && o.pos.distanceTo(m.pos) < 12);
      if (far) { m.state = 'walk'; m.timer = 1; m.want = Math.atan2(far.pos.x - m.pos.x, far.pos.z - m.pos.z); }
      return;
    }
    m.love = mate.love = 0; m.loveCd = mate.loveCd = 120;
    const baby = new Mob(m.type, (m.pos.x + mate.pos.x) / 2, Math.max(m.pos.y, mate.pos.y), (m.pos.z + mate.pos.z) / 2, this.newId());
    baby.grow = 0; baby.scale = baby.baseScale * 0.5; baby.root.scale.setScalar(baby.scale);
    this.scene.add(baby.root);
    this.list.push(baby);
    this.audio.animal(m.type, 0.8);
    if (this.onBirth) this.onBirth(m.type);
  }

  // ---- rede ----
  snapshot() {
    const r = (v) => Math.round(v * 100) / 100;
    return this.list.map((m) => [
      m.id, TYPES.indexOf(m.type), r(m.pos.x), r(m.pos.y), r(m.pos.z), r(m.heading),
      (m.state === 'idle' && m.grazing ? 1 : 0) | (m.hurt > 0 ? 2 : 0) | (m.dead ? 4 : 0) | (m.lookAt ? 8 : 0) | (m.love > 0 ? 16 : 0),
      r(m.scale), r(m.lookYaw || 0),
    ]);
  }
  applySnapshot(arr) {
    if (this.authority) return;
    const seen = new Set();
    for (const s of arr) {
      const [id, t, x, y, z] = s;
      seen.add(id);
      let m = this.list.find((o) => o.id === id);
      if (!m) {
        if (s[6] & 4) continue; // já morto: não cria
        const type = TYPES[t]; if (!type) continue;
        m = new Mob(type, x, y, z, id);
        m.heading = s[5]; m.scale = s[7]; m.root.scale.setScalar(m.scale);
        this.scene.add(m.root);
        this.list.push(m);
      }
      m.target = s;
    }
    // sumiu da lista do anfitrião: remove (os mortos terminam a animação)
    for (let i = this.list.length - 1; i >= 0; i--) if (!seen.has(this.list[i].id) && !this.list[i].dead) this.remove(i);
  }
  // animal controlado pelo anfitrião: segue as posições recebidas
  puppet(m, dt, dist) {
    const s = m.target;
    if (!s) return;
    const prev = m.pos.clone();
    const k = Math.min(1, dt * 10);
    m.pos.x += (s[2] - m.pos.x) * k; m.pos.y += (s[3] - m.pos.y) * k; m.pos.z += (s[4] - m.pos.z) * k;
    if (Math.hypot(s[2] - m.pos.x, s[3] - m.pos.y, s[4] - m.pos.z) > 4) m.pos.set(s[2], s[3], s[4]);
    const v = m.pos.clone().sub(prev).divideScalar(Math.max(dt, 1e-3));
    m.vel.lerp(v, Math.min(1, dt * 8));
    m.heading += angDiff(m.heading, s[5]) * k;
    const f = s[6];
    m.state = Math.hypot(m.vel.x, m.vel.z) > 0.15 ? 'walk' : 'idle';
    m.grazing = !!(f & 1);
    m.lookAt = !!(f & 8); m.lookYaw = s[8];
    m.love = f & 16 ? 1 : 0;
    if (s[7] && Math.abs(s[7] - m.scale) > 0.01) { m.scale = s[7]; m.root.scale.setScalar(m.scale); }
    const hurt = !!(f & 2);
    if (hurt && !m.wasHurt && m.hurt <= 0) { m.hurt = 0.35; if (dist < 30) this.audio.animal(m.type, Math.max(0.2, 1 - dist / 30), true); }
    m.wasHurt = hurt;
    if (f & 4) m.dead = 0.001;
  }

  solid(x, y, z) { return this.world.isSolid(x / S, y / S, z / S); }
  blockAt(x, y, z) { return this.world.getBlock(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S)); }

  // procura chão de grama livre na coluna (metros); retorna y dos pés ou null
  groundAt(x, z) {
    const bx = Math.floor(x / S), bz = Math.floor(z / S);
    const c = this.world.getChunk(Math.floor(bx / 16), Math.floor(bz / 16));
    if (!c || !c.mesh) return null;
    const top = Math.floor(this.world.heightAt(bx, bz)) + Math.ceil(3 / S);
    for (let y = top; y > 0; y--) {
      const b = this.world.getBlock(bx, y, bz);
      if (b === B.AIR || BLOCKS[b].cross) continue;
      if (b !== B.GRASS) return null;
      for (let k = 1; k <= Math.ceil(1.5 / S); k++) if (BLOCKS[this.world.getBlock(bx, y + k, bz)].solid) return null;
      return (y + 1) * S;
    }
    return null;
  }

  spawnHerd(px, pz, rMin, rMax) {
    const a = Math.random() * Math.PI * 2, d = rnd(rMin, rMax);
    const cx = px + Math.cos(a) * d, cz = pz + Math.sin(a) * d;
    let tot = 0; for (const s of Object.values(SPECIES)) tot += s.weight;
    let r = Math.random() * tot, type = 'cow';
    for (const [k, s] of Object.entries(SPECIES)) { r -= s.weight; if (r <= 0) { type = k; break; } }
    const n = rndi(...SPECIES[type].herd);
    let made = 0;
    for (let i = 0; i < n * 3 && made < n && this.list.length < (this.cap || MAX_MOBS); i++) {
      const x = cx + rnd(-3, 3), z = cz + rnd(-3, 3);
      const y = this.groundAt(x, z);
      if (y == null) continue;
      const mob = new Mob(type, x, y, z, this.newId());
      this.scene.add(mob.root);
      this.list.push(mob);
      made++;
    }
    return made;
  }

  populate(px, pz, tries = 30) {
    for (let i = 0; i < tries && this.list.length < MAX_MOBS * 0.7; i++) this.spawnHerd(px, pz, 8, 45);
  }

  // raio (metros) contra as caixas dos animais
  raycast(o, d, maxDist) {
    let best = null;
    for (const m of this.list) {
      if (m.dead) continue;
      const w = m.spec.w * m.scale, h = m.spec.h * m.scale;
      const mn = [m.pos.x - w, m.pos.y, m.pos.z - w], mx = [m.pos.x + w, m.pos.y + h, m.pos.z + w];
      let t0 = 0, t1 = maxDist;
      const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
      let ok = true;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < mn[k] || oo[k] > mx[k]) { ok = false; break; } continue; }
        let a = (mn[k] - oo[k]) / dd[k], b = (mx[k] - oo[k]) / dd[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && (!best || t0 < best.dist)) best = { mob: m, dist: t0 };
    }
    return best;
  }

  // killer: id do jogador remoto que bateu (recebe os itens pela rede)
  hit(mob, dmg, from, killer = null) {
    if (mob.dead) return;
    if (mob.pet) { mob.love = 2; return; } // bicho de estimação não se machuca
    mob.hurt = 0.35;
    if (!this.authority) {
      // quem decide é o anfitrião; aqui só o retorno imediato
      this.audio.animal(mob.type, 1, true);
      mob.wasHurt = true;
      if (this.net) this.net.send({ t: 'mobhit', id: mob.id, dmg, x: from.x, z: from.z });
      return;
    }
    mob.hp -= dmg;
    const away = new THREE.Vector3(mob.pos.x - from.x, 0, mob.pos.z - from.z).normalize();
    mob.vel.x = away.x * 5; mob.vel.z = away.z * 5;
    if (mob.onGround) mob.vel.y = 4.5;
    if (mob.spec.hostile) { mob.state = 'chase'; mob.timer = 8; }
    else { mob.state = 'flee'; mob.timer = rnd(4, 6); mob.want = Math.atan2(away.x, away.z); }
    this.audio.animal(mob.type, 1, true);
    if (mob.hp <= 0) {
      mob.dead = 0.001;
      if (mob.grow < 1) { /* filhote: sem itens */ } else if (killer != null) { if (this.net) this.net.send({ t: 'mobkill', to: killer, type: mob.type }); }
      else if (this.onDrop) for (const [id, n] of mob.spec.drops()) if (n > 0) this.onDrop(id, n, mob.pos.clone());
      if (this.onKill) this.onKill(mob.type, killer);
    }
  }

  // drops de um animal morto por este jogador (vindo do anfitrião)
  dropsFor(type) {
    if (this.onDrop) for (const [id, n] of SPECIES[type].drops()) if (n > 0) this.onDrop(id, n, null);
    if (this.onKill) this.onKill(type, null);
  }

  // others: posições (metros) dos outros jogadores — o anfitrião cria e mantém animais perto de todos
  update(dt, player, othersIn = []) {
    const px = player.pos.x, pz = player.pos.z;
    const others = othersIn.map((o) => (o.pos ? o.pos : o));
    const players = [{ pos: player.pos, id: null }, ...othersIn.map((o) => (o.pos ? o : { pos: o, id: null }))];
    const all = [player.pos, ...others];
    if (this.authority) {
      this.hostileT = (this.hostileT ?? 2) - dt;
      if (this.hostileT <= 0) { this.hostileT = 2.5; this.spawnHostiles(players); }
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 2.5;
        const p = all[Math.floor(Math.random() * all.length)];
        this.cap = MAX_MOBS * Math.min(2, all.length);
        if (this.list.length < this.cap) this.spawnHerd(p.x, p.z, 30, 60);
      }
    }
    this._updatePending(player);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      const dist = Math.hypot(m.pos.x - px, m.pos.z - pz);
      if (m.pet && this.authority && !m.dead) {
        // sentado e muito longe: guarda para recriar quando o dono voltar
        if (m.sit && dist > 95) { this.pendingPets = this.pendingPets || []; this.pendingPets.push(this.petsData().find((p) => p.name === m.name && p.type === m.type)); this.remove(i); continue; }
        if (m.pos.y < -10) { const sp = this._standNear(player.pos.x, player.pos.y, player.pos.z); if (sp) m.pos.set(...sp); }
      }
      if (m.tag) { m.tag.visible = !m.dead; m.tag.position.set(m.pos.x, m.pos.y + m.spec.h * m.scale + 0.22, m.pos.z); }
      // jogador mais próximo (para olhar e para sumir quando todos se afastam)
      let near = player.pos, nd = dist;
      for (const o of others) { const d = Math.hypot(m.pos.x - o.x, m.pos.z - o.z); if (d < nd) { nd = d; near = o; } }
      if (m.dead > 1.2 || (this.authority && !m.pet && (nd > (m.spec.hostile ? 64 : 95) || m.pos.y < -10))) { this.remove(i); continue; }
      // corações de apaixonado
      if (m.heartSprite || m.love > 0) {
        const hs = this._hearts(m);
        hs.visible = m.love > 0 && !m.dead;
        hs.position.set(m.pos.x, m.pos.y + m.spec.h * m.scale + 0.25 + Math.sin(performance.now() / 300) * 0.05, m.pos.z);
      }
      if (m.love > 0) m.love -= dt;
      if (m.loveCd > 0) m.loveCd -= dt;
      // filhote cresce em ~5 minutos
      if (m.grow < 1) {
        m.grow = Math.min(1, m.grow + dt / 300);
        m.scale = m.baseScale * (0.5 + 0.5 * m.grow);
        m.root.scale.setScalar(m.scale);
      }
      if (m.dead) { this.animateDeath(m, dt); continue; }
      if (!this.authority) {
        this.puppet(m, dt, dist);
        if (!m.dead) this.animate(m, dt);
      } else {
        const c = this.world.getChunk(Math.floor(m.pos.x / S / 16), Math.floor(m.pos.z / S / 16));
        if (!c || !c.mesh) continue;
        if (m.spec.hostile) this.hunt(m, dt, players);
        else if (m.pet) this.petThink(m, dt, player);
        else { this.think(m, dt, { pos: near }, nd); if (m.love > 0) this.breed(m); }
        this.physics(m, dt);
        this.animate(m, dt);
      }
      // sons ambientes
      m.callT -= dt;
      if (m.callT <= 0) {
        m.callT = rnd(8, 25);
        if (dist < 28) this.audio.animal(m.type, Math.max(0, 1 - dist / 28));
      }
    }
    if (this.authority && this.net) {
      this.snapT -= dt;
      if (this.snapT <= 0) { this.snapT = 0.1; this.net.send({ t: 'mobs', l: this.snapshot() }); }
    }
  }

  remove(i) {
    const m = this.list[i];
    this.scene.remove(m.root);
    if (m.tag) { this.scene.remove(m.tag); m.tag.material.map.dispose(); }
    if (m.heartSprite) this.scene.remove(m.heartSprite);
    m.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const mat of m.mats) mat.dispose();
    this.list.splice(i, 1);
  }

  think(m, dt, player, dist) {
    m.timer -= dt;
    if (m.state === 'flee') {
      if (Math.random() < dt * 1.5) m.want += rnd(-0.8, 0.8);
      if (m.timer <= 0) { m.state = 'idle'; m.timer = rnd(1, 3); }
    } else if (m.timer <= 0) {
      if (m.state === 'walk' || Math.random() < 0.4) {
        m.state = 'idle'; m.timer = rnd(2, 6);
        m.grazing = Math.random() < 0.55;
      } else {
        m.state = 'walk'; m.timer = rnd(2, 7);
        m.want = m.heading + rnd(-2, 2);
      }
    }
    // galinhas e animais olham o jogador quando ele chega perto
    m.lookAt = m.state === 'idle' && dist < 7 && !m.grazing;
    if (m.lookAt) m.lookYaw = angDiff(m.heading, Math.atan2(player.pos.x - m.pos.x, player.pos.z - m.pos.z));
    const speed = m.state === 'walk' ? m.spec.speed : m.state === 'flee' ? m.spec.speed * 2.8 : 0;
    m.heading += angDiff(m.heading, m.want) * Math.min(1, dt * (m.state === 'flee' ? 6 : 2.5));
    const tx = Math.sin(m.heading) * speed, tz = Math.cos(m.heading) * speed;
    const acc = m.onGround ? 6 : 1;
    m.vel.x += (tx - m.vel.x) * Math.min(1, dt * acc);
    m.vel.z += (tz - m.vel.z) * Math.min(1, dt * acc);
  }

  // monstro: persegue e ataca o jogador mais próximo; a Sombra se desfaz no sol
  hunt(m, dt, players) {
    let best = null, bd = 1e9;
    for (const p of players) { const d = Math.hypot(p.pos.x - m.pos.x, p.pos.y - m.pos.y, p.pos.z - m.pos.z); if (d < bd) { bd = d; best = p; } }
    m.attackT -= dt; m.hopT -= dt;
    if (m.spec.burns && this.sunAt && this.sunAt(m.pos.x, m.pos.y + 1.6, m.pos.z)) {
      m.burnT = (m.burnT || 0) + dt;
      if (m.burnT > 0.7) { m.burnT = 0; this.hit(m, 3, { x: m.pos.x, z: m.pos.z + 0.01 }); if (this.onBurn) this.onBurn(m.pos); }
    }
    const chasing = best && bd < 24;
    m.state = chasing ? 'chase' : 'walk';
    if (chasing) {
      m.want = Math.atan2(best.pos.x - m.pos.x, best.pos.z - m.pos.z);
      if (bd < 1.35 + m.spec.w && m.attackT <= 0 && Math.abs(best.pos.y - m.pos.y) < 1.6) {
        m.attackT = 1.3;
        if (this.onAttack) this.onAttack(best.id, m.spec.dmg, m);
      }
    } else {
      m.timer -= dt;
      if (m.timer <= 0) { m.timer = rnd(2, 5); m.want = m.heading + rnd(-2, 2); }
    }
    m.lookAt = false;
    m.heading += angDiff(m.heading, m.want) * Math.min(1, dt * 5);
    const speed = (chasing ? m.spec.speed : m.spec.speed * 0.35) * (bd < 1.1 ? 0 : 1);
    const tx = Math.sin(m.heading) * speed, tz = Math.cos(m.heading) * speed;
    if (m.spec.hop) {
      // anda pulando: só se move no ar
      if (m.onGround) { m.vel.x *= 0.5; m.vel.z *= 0.5; if (m.hopT <= 0 && speed > 0) { m.vel.y = 5.2; m.hopT = 0.7; m.vel.x = tx * 1.4; m.vel.z = tz * 1.4; } }
    } else {
      const acc = m.onGround ? 8 : 1;
      m.vel.x += (tx - m.vel.x) * Math.min(1, dt * acc);
      m.vel.z += (tz - m.vel.z) * Math.min(1, dt * acc);
    }
  }

  physics(m, dt) {
    const w = m.spec.w * m.scale, h = m.spec.h * m.scale;
    const inWater = !!BLOCKS[this.blockAt(m.pos.x, m.pos.y + 0.2, m.pos.z)].liquid;
    if (inWater) { m.vel.y = Math.min(m.vel.y + 25 * dt, 1.2); }
    else m.vel.y -= 22 * dt;
    m.vel.y = Math.max(m.vel.y, -30);

    // horizontal: testa a ponta do corpo na direção do movimento
    const hs = Math.hypot(m.vel.x, m.vel.z);
    if (hs > 1e-3) {
      const dx = m.vel.x * dt, dz = m.vel.z * dt;
      const ux = m.vel.x / hs, uz = m.vel.z / hs;
      const nx = m.pos.x + dx, nz = m.pos.z + dz;
      const fx = nx + ux * w, fz = nz + uz * w;
      const y = m.pos.y;
      let move = true;
      if (this.solid(fx, y + 0.05, fz)) {
        const ty = (Math.floor((y + 0.05) / S) + 1) * S; // topo do obstáculo
        const rise = ty - y;
        const free = !this.solid(fx, ty + 0.05, fz) && !this.solid(fx, ty + h * 0.9, fz);
        if (free && rise <= 0.55) { m.pos.y = ty; m.stepY -= rise; }
        else if (free && rise <= 1.1 && m.onGround) { m.vel.y = 7; move = false; }
        else move = false;
      } else if (this.solid(fx, y + h * 0.7, fz)) move = false;
      // evita água e penhascos (a não ser fugindo)
      if (move && m.state !== 'flee' && m.state !== 'chase') {
        const below = this.blockAt(fx, y - 0.05, fz);
        if (BLOCKS[below].liquid || BLOCKS[this.blockAt(fx, y + 0.05, fz)].liquid) move = false;
        else if (!this.solid(fx, y - 0.05, fz) && !this.solid(fx, y - 1.05, fz) && !this.solid(fx, y - 2.05, fz)) move = false;
      }
      if (move) { m.pos.x = nx; m.pos.z = nz; }
      else {
        m.vel.x *= 0.2; m.vel.z *= 0.2;
        if (m.state === 'walk' || m.state === 'flee') m.want = m.heading + Math.PI * rnd(0.5, 1.5);
      }
    }
    // vertical
    const ny = m.pos.y + m.vel.y * dt;
    m.onGround = false;
    if (m.vel.y <= 0 && (this.solid(m.pos.x, ny, m.pos.z) || this.solid(m.pos.x + w * 0.5, ny, m.pos.z) || this.solid(m.pos.x - w * 0.5, ny, m.pos.z))) {
      m.pos.y = Math.max(m.pos.y, (Math.floor(ny / S) + 1) * S);
      if (this.solid(m.pos.x, m.pos.y + 0.01, m.pos.z)) m.pos.y += S;
      m.vel.y = 0; m.onGround = true;
    } else if (m.vel.y > 0 && this.solid(m.pos.x, ny + h, m.pos.z)) {
      m.vel.y = 0;
    } else m.pos.y = ny;
    // bloco colocado dentro do animal: empurra para cima
    if (this.solid(m.pos.x, m.pos.y + 0.05, m.pos.z)) m.pos.y = (Math.floor((m.pos.y + 0.05) / S) + 1) * S;
  }

  animate(m, dt) {
    const hs = Math.hypot(m.vel.x, m.vel.z);
    const gait = Math.min(1, hs / Math.max(0.5, m.spec.speed));
    m.phase += dt * hs * 2.6 / Math.max(0.2, m.spec.legLen);
    const sw = Math.sin(m.phase) * 0.55 * gait;
    const L = m.legs;
    if (L.length === 4) { L[0].rotation.x = sw; L[3].rotation.x = sw; L[1].rotation.x = -sw; L[2].rotation.x = -sw; }
    else if (L.length === 2) { L[0].rotation.x = sw * 1.3; L[1].rotation.x = -sw * 1.3; }
    // lodo: amassa ao pousar e estica no pulo
    if (m.spec.hop) { const k = Math.max(-0.25, Math.min(0.3, m.vel.y * 0.05)); m.body.scale.set(1 - k * 0.5, 1 + k, 1 - k * 0.5); }
    m.stepY *= Math.pow(0.001, dt);
    const bob = Math.abs(Math.cos(m.phase)) * 0.025 * gait * (m.type === 'chicken' ? 1.5 : 1);
    m.root.position.set(m.pos.x, m.pos.y + m.stepY + bob, m.pos.z);
    m.root.rotation.y = m.heading;
    // sentado: corpo inclinado para trás, pernas de trás dobradas
    const sitK = m.sit ? 1 : 0;
    m.sitK = (m.sitK || 0) + (sitK - (m.sitK || 0)) * Math.min(1, dt * 6);
    if (m.spec.pet) {
      m.body.rotation.x = -0.45 * m.sitK;
      m.root.position.y -= m.spec.legLen * 0.35 * m.sitK;
      if (L.length === 4 && m.sitK > 0.01) { L[2].rotation.x = L[3].rotation.x = 1.2 * m.sitK; L[0].rotation.x = L[1].rotation.x = 0.4 * m.sitK; }
      // rabo abanando quando feliz
      if (m.tail && m.pet && !m.sit) m.tail.rotation.y = Math.sin(performance.now() / 90) * 0.5;
    }
    // cabeça: pastar / ciscar / olhar o jogador
    const grazing = m.state === 'idle' && m.grazing;
    m.graze += ((grazing ? 1 : 0) - m.graze) * Math.min(1, dt * 3);
    const t = performance.now() / 1000;
    let hx = m.graze * (m.type === 'chicken' ? 1.1 : 0.95);
    if (grazing) hx += Math.sin(t * (m.type === 'chicken' ? 14 : 5) + m.callT) * 0.06;
    else hx += Math.sin(m.phase * 2) * 0.04 * gait;
    m.head.rotation.x += (hx - m.head.rotation.x) * Math.min(1, dt * 8);
    const hy = m.lookAt ? Math.max(-0.8, Math.min(0.8, m.lookYaw)) : 0;
    m.head.rotation.y += (hy - m.head.rotation.y) * Math.min(1, dt * 4);
    if (m.tail) m.tail.rotation.z = Math.sin(t * 2.3 + m.callT) * 0.25;
    // vermelho ao levar dano
    if (m.hurt > 0) m.hurt -= dt;
    const r = Math.max(0, m.hurt) * 2;
    for (const mat of m.mats) mat.emissive.setRGB(r * 0.6, 0, 0);
  }

  animateDeath(m, dt) {
    m.dead += dt;
    const k = Math.min(1, m.dead / 0.4);
    m.root.rotation.z = k * Math.PI / 2;
    m.root.position.y = m.pos.y + k * m.spec.w * 0.6;
    for (const mat of m.mats) mat.emissive.setRGB(0.5, 0, 0);
    if (m.dead > 0.8) m.root.scale.setScalar(m.scale * Math.max(0.01, 1 - (m.dead - 0.8) / 0.4));
  }
}
