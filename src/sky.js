// Céu procedural com nuvens, sol/lua, estrelas, neblina e iluminação com ciclo dia/noite.
import * as THREE from 'three';

const SHADOW_RANGE = 64;
const SHADOW_RES = 4096;

const skyVert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

const skyFrag = /* glsl */`
  uniform vec3 uSunDir;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform float uTime;
  uniform float uDay;
  uniform float uCloudCover;
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 6; i++) { s += a * noise(p); p = r * p * 2.03; a *= 0.5; }
    return s;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float t = pow(1.0 - clamp(h, 0.0, 1.0), 4.0);
    vec3 col = mix(uZenith, uHorizon, t);
    if (h < 0.0) col = mix(uHorizon, uHorizon * 0.55, clamp(-h * 3.0, 0.0, 1.0));

    float sd = max(dot(d, uSunDir), 0.0);
    // brilho em volta do sol (espalhamento de Mie)
    col += uSunColor * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.5) * (0.4 + 0.6 * t);
    // disco solar (HDR, alimenta o bloom)
    col += uSunColor * smoothstep(0.99955, 0.9998, sd) * 30.0;

    // nuvens projetadas num plano alto
    if (h > 0.0) {
      vec2 uv = d.xz / (h + 0.12) * 0.55 + vec2(uTime * 0.006, uTime * 0.0025);
      float n = fbm(uv);
      float n2 = fbm(uv + uSunDir.xz * 0.06); // amostra deslocada em direção ao sol -> sombreado
      float cov = 1.0 - uCloudCover;
      float c = smoothstep(cov, cov + 0.28, n);
      float shade = clamp((n - n2) * 4.0 + 0.6, 0.0, 1.0);
      vec3 lit = uSunColor * (0.55 + 0.45 * shade) * 1.1 + uZenith * 0.4;
      vec3 dark = mix(uHorizon, uZenith, 0.4) * 0.75;
      vec3 cloud = mix(dark, lit, mix(0.35, 1.0, shade)) * mix(0.08, 1.0, uDay);
      cloud += uSunColor * pow(sd, 12.0) * 0.6 * c; // borda iluminada perto do sol
      float fade = smoothstep(0.0, 0.18, h);
      col = mix(col, cloud, c * fade * 0.92);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const C = (r, g, b) => new THREE.Color(r, g, b);
// paleta (linear) por elevação do sol
const KEYS = [
  { h: -0.35, zen: C(0.003, 0.006, 0.018), hor: C(0.012, 0.02, 0.04), sun: C(0, 0, 0) },
  { h: -0.08, zen: C(0.03, 0.05, 0.13), hor: C(0.16, 0.10, 0.12), sun: C(0.6, 0.2, 0.08) },
  { h: 0.02, zen: C(0.10, 0.18, 0.42), hor: C(0.95, 0.48, 0.24), sun: C(1.4, 0.6, 0.25) },
  { h: 0.18, zen: C(0.10, 0.27, 0.70), hor: C(0.70, 0.66, 0.70), sun: C(1.6, 1.25, 0.9) },
  { h: 0.45, zen: C(0.07, 0.24, 0.72), hor: C(0.55, 0.70, 0.90), sun: C(1.7, 1.55, 1.35) },
  { h: 1.0, zen: C(0.06, 0.22, 0.70), hor: C(0.52, 0.68, 0.90), sun: C(1.7, 1.6, 1.45) },
];

function palette(h, out) {
  let i = 0;
  while (i < KEYS.length - 2 && h > KEYS[i + 1].h) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1);
  out.zen.copy(a.zen).lerp(b.zen, t);
  out.hor.copy(a.hor).lerp(b.hor, t);
  out.sun.copy(a.sun).lerp(b.sun, t);
}

export class Environment {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.time = 0.32; // 0..1 (0.25 = nascer, 0.5 = meio-dia, 0.75 = pôr)
    this.dayLength = 1200; // segundos por dia
    this.paused = false;
    this.clock = 0;
    this.weather = 0; // 0 = céu limpo, 1 = tempestade (escurece e acinzenta)
    this.flash = 0;   // relâmpago

    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uTime: { value: 0 },
      uDay: { value: 1 },
      uCloudCover: { value: 0.5 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: skyVert, fragmentShader: skyFrag,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    const skyGeo = new THREE.SphereGeometry(500, 48, 24);
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    // cena só com o céu, para gerar o mapa de ambiente (reflexos/luz indireta)
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(skyGeo, skyMat));
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.lastEnvSun = new THREE.Vector3(0, -2, 0);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_RES, SHADOW_RES);
    const sc = this.sun.shadow.camera;
    sc.left = -SHADOW_RANGE; sc.right = SHADOW_RANGE; sc.top = SHADOW_RANGE; sc.bottom = -SHADOW_RANGE;
    sc.near = 1; sc.far = 500;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 2;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a35, 0.35);
    scene.add(this.hemi);

    scene.fog = new THREE.Fog(0xbfd2e6, 40, 140);

    this.moon = new THREE.Mesh(
      new THREE.SphereGeometry(7, 24, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.3, 2.6), fog: false }),
    );
    scene.add(this.moon);

    // estrelas
    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 3000; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.multiplyScalar(420);
      pts.push(v.x, v.y, v.z);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xffffff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false,
    }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    this.sunDir = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    this.pal = { zen: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color() };
    this.fogDist = 128;
  }

  setRenderDistance(blocks) {
    this.fogDist = blocks;
    const w = this.weather;
    this.scene.fog.near = blocks * 0.6 * (1 - 0.55 * w);
    this.scene.fog.far = blocks * (1 - 0.4 * w);
  }

  update(dt, playerPos, camera) {
    this.clock += dt;
    if (!this.paused) this.time = (this.time + dt / this.dayLength) % 1;
    const ang = (this.time - 0.25) * Math.PI * 2; // 0 no nascer do sol
    // trajetória inclinada: o sol nunca fica exatamente a pino (sombras mais bonitas)
    this.sunDir.set(Math.cos(ang), Math.sin(ang) * 0.82, 0.42).normalize();
    const sunH = this.sunDir.y;
    palette(sunH, this.pal);

    const u = this.uniforms;
    u.uSunDir.value.copy(this.sunDir);
    u.uZenith.value.copy(this.pal.zen);
    u.uHorizon.value.copy(this.pal.hor);
    u.uSunColor.value.copy(this.pal.sun);
    u.uTime.value = this.clock;
    this.sky.position.copy(camera.position);

    const day = THREE.MathUtils.smoothstep(sunH, -0.1, 0.2);
    u.uDay.value = day;
    const night = 1 - THREE.MathUtils.smoothstep(sunH, -0.25, -0.02);

    // luz direcional: sol de dia, lua à noite
    const useSun = sunH > -0.04;
    this.moonDir.copy(this.sunDir).negate();
    const lightDir = useSun ? this.sunDir : this.moonDir;
    if (useSun) {
      this.sun.color.copy(this.pal.sun).multiplyScalar(1 / Math.max(this.pal.sun.r, 0.001));
      this.sun.intensity = 3.4 * THREE.MathUtils.smoothstep(sunH, -0.04, 0.12);
    } else {
      this.sun.color.setRGB(0.55, 0.65, 1.0);
      this.sun.intensity = 0.45 * THREE.MathUtils.smoothstep(-sunH, 0.04, 0.25);
    }

    // sombras seguem o jogador, encaixadas na grade de texels (evita tremulação)
    const texel = (SHADOW_RANGE * 2) / SHADOW_RES;
    const lightRot = new THREE.Matrix4().lookAt(new THREE.Vector3(), lightDir.clone().negate(), new THREE.Vector3(0, 1, 0));
    const inv = lightRot.clone().invert();
    const center = playerPos.clone().applyMatrix4(inv);
    center.x = Math.round(center.x / texel) * texel;
    center.y = Math.round(center.y / texel) * texel;
    center.applyMatrix4(lightRot);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(lightDir, 200);
    this.sun.target.updateMatrixWorld();

    // luz ambiente
    this.hemi.color.copy(this.pal.zen).lerp(this.pal.hor, 0.5).multiplyScalar(1.6);
    this.hemi.groundColor.setRGB(0.32, 0.26, 0.19).multiplyScalar(0.3 + 0.7 * day);
    this.hemi.intensity = 0.3 + 0.75 * day + night * 0.6;
    this.scene.environmentIntensity = 0.2 + 0.55 * day;

    // neblina = cor do horizonte
    this.scene.fog.color.copy(this.pal.hor);
    this.renderer.toneMappingExposure = 0.95 + 0.4 * (1 - day);

    // tempo fechado: menos sol, luz acinzentada; relâmpago clareia tudo por um instante
    const w = this.weather;
    if (w > 0.001 || this.flash > 0) {
      this.sun.intensity *= 1 - 0.8 * w;
      this.hemi.intensity *= 1 - 0.3 * w;
      const gray = new THREE.Color(0.42, 0.45, 0.5).multiplyScalar(0.25 + 0.75 * day);
      this.scene.fog.color.lerp(gray, w * 0.85);
      this.hemi.color.lerp(gray.multiplyScalar(1.6), w * 0.6);
      u.uCloudCover.value = 0.5 + 0.5 * w;
      u.uZenith.value.lerp(gray, w * 0.8);
      u.uHorizon.value.lerp(gray, w * 0.7);
      if (this.flash > 0) { this.hemi.intensity += this.flash * 3; this.flash = Math.max(0, this.flash - dt * 4); }
    } else u.uCloudCover.value = 0.5;

    this.moon.position.copy(camera.position).addScaledVector(this.moonDir, 400);
    this.moon.visible = sunH < 0.15;
    this.stars.position.copy(camera.position);
    this.stars.rotation.z = ang;
    this.stars.material.opacity = night;

    // atualiza o mapa de ambiente quando o sol se move o suficiente
    if (this.sunDir.distanceTo(this.lastEnvSun) > 0.02) {
      this.lastEnvSun.copy(this.sunDir);
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 1000);
      this.scene.environment = this.envRT.texture;
    }
  }
}
