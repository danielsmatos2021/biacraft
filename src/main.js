import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createMaterials, shared } from './materials.js';
import { World, CS, CH, SEA } from './world.js';
import { Environment } from './sky.js';
import { Player } from './player.js';
import { B, BLOCKS } from './blocks.js';
import { Audio, soundOf } from './audio.js';
import { Inventory, InventoryUI, dropOf, extraDrops, fillDurability, SIZE as INV_SIZE } from './inventory.js';
import { ITEMS, isBlock, nameOf, mining as miningInfo, attackDamage } from './items.js';
import { Containers } from './containers.js';
import { diffSlots, applyOps, cloneSlots } from './invsync.js';
import { Minimap } from './minimap.js';
import { BlockPhysics } from './physics.js';
import { I } from './items.js';
import { Net, RemotePlayers } from './net.js';
import { CS as CHUNK } from './world.js';
import { blockIcon } from './icons.js';
import { makeTextureSet } from './textures.js';
import { S, SCALE_OPTIONS, setScale, WORLD_TYPES, WORLD_TYPE, setWorldType, SAVE_SUFFIX, WORLD_SEED, WORLD, listWorlds, saveWorlds, createWorld, openWorld, currentWorldId, isMainWorld, SITE_URL } from './config.js';
import { ItemDrops } from './drops.js';
import { Weather } from './weather.js';
import { Music } from './music.js';
import { Farming } from './farming.js';
import { Signs, Markers } from './signs.js';
import { Quests } from './quests.js';
import { Hand, sunVisible } from './hand.js';
import { Mobs, likesFood } from './mobs.js';
import { Character, normLook, LOOK_OPTIONS } from './character.js';
import { Stats, FOOD, MAX as STAT_MAX } from './stats.js';
import { IS_TOUCH, TouchControls } from './touch.js';
import { store, downloadBackup, exportBlob, backupFileName, readBackup, restoreBackup } from './storage.js';

const $ = (s) => document.querySelector(s);
const loading = $('#loading');
const setStatus = (t) => { $('#loading-text').textContent = t; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function main() {
  if (IS_TOUCH) document.body.classList.add('touch');
  // carrega os saves (IndexedDB) antes de criar o mundo
  setStatus('Abrindo o seu mundo…');
  await store.init();
  store.onError(() => saveWarning('⚠️ Não consegui salvar o jogo! Abra o menu e toque em “Salvar cópia do mundo”.'));
  // ---------- Renderer ----------
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_TOUCH ? 1 : 1.5)); // tablet: menos pixels, mais FPS
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.6;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 1000);

  // ---------- Pós-processamento ----------
  const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const hand = new Hand(window.innerWidth / window.innerHeight);
  const handPass = new RenderPass(hand.scene, hand.camera);
  handPass.clear = false;
  handPass.clearDepth = true;
  composer.addPass(handPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.6, 1.6);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  setStatus('Gerando texturas realistas…');
  await nextFrame();
  const materials = createMaterials(renderer);

  const env = new Environment(renderer, scene);

  // ---------- Multijogador: ?server=ws://host:8787/ws&name=Ana ----------
  const params = new URLSearchParams(location.search);
  // vindo do site publicado para o servidor da rede de casa: traz a aparência junto
  if (params.get('look')) {
    try { localStorage.setItem('voxel-realista-look', JSON.stringify(normLook(JSON.parse(params.get('look'))))); } catch { /* */ }
  }
  // para onde voltar ao sair do multijogador (só o próprio site publicado)
  const backUrl = (params.get('back') || '').startsWith(SITE_URL) ? params.get('back') : location.pathname;
  let net = null, welcome = null;
  if (params.get('server')) {
    setStatus('Conectando ao servidor…');
    net = new Net(params.get('server'), params.get('name') || 'Jogador');
    net.look = loadLook();
    try {
      welcome = await net.connect();
      if (welcome.name) net.name = welcome.name; // o servidor pode ter numerado um nome repetido
    } catch (e) {
      setStatus('Erro: ' + e.message + ' — ');
      const a = document.createElement('a'); a.href = backUrl; a.textContent = 'voltar ao modo solo'; a.style.color = '#9cf';
      $('#loading-text').appendChild(a);
      return;
    }
    // o mundo do servidor manda no tamanho dos blocos e no tipo de mundo
    if (welcome.scale !== S || welcome.type !== WORLD_TYPE) {
      localStorage.setItem('voxel-realista-scale', String(welcome.scale));
      localStorage.setItem('voxel-realista-worldtype', welcome.type);
      location.reload();
      return;
    }
  }
  const MP = net ? '-mp' : '';
  const world = new World(scene, materials, welcome ? welcome.seed : WORLD_SEED, !!net);
  if (welcome) for (const [k, b] of welcome.edits) { const [x, y, z] = k.split(',').map(Number); world.applyEdit(x, y, z, b); }
  if (welcome) env.time = welcome.time;
  const SETTINGS_KEY = 'voxel-realista-settings' + (S === 1 ? '' : '-s' + S);
  // tablet/celular: padrão mais leve (dá para ligar sombras e brilho no menu)
  const settings = IS_TOUCH
    ? { rd: Math.round(5 / Math.sqrt(S)), bloom: false, shadows: false, hand: true, volume: 0.8, music: 0.5, difficulty: 'normal' }
    : { rd: Math.round(8 / Math.sqrt(S)), bloom: true, shadows: true, hand: true, volume: 0.8, music: 0.5, difficulty: 'normal' };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* */ }
  const applySettings = () => {
    world.renderDistance = settings.rd;
    env.setRenderDistance(settings.rd * CS * S);
    handPass.enabled = settings.hand && (typeof view === 'undefined' || view === 0) && started;
    bloom.enabled = settings.bloom;
    renderer.shadowMap.enabled = settings.shadows;
    env.sun.castShadow = settings.shadows;
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* */ }
    updateHud();
  };

  const player = new Player(camera, world, renderer.domElement);

  // encontra terra firme perto da origem
  let spawn = [8, 8];
  outer: for (let r = 0; r < 400 / S; r += 4) {
    for (let a = 0; a < 16; a++) {
      const x = Math.round(Math.cos(a / 16 * Math.PI * 2) * r), z = Math.round(Math.sin(a / 16 * Math.PI * 2) * r);
      const h = world.heightAt(x, z);
      if (h > SEA + 2 / S && h * S < (WORLD_TYPE === 'mountains' ? 100 : 75) && !world.treeAt(x, z, h)) { spawn = [x, z]; break outer; }
    }
  }
  player.pos.set((spawn[0] + 0.5) * S, (world.heightAt(spawn[0], spawn[1]) + 1) * S + 0.01, (spawn[1] + 0.5) * S);
  let spawnY = player.pos.y;
  // multijogador: volta onde estava da última vez
  const me = welcome && welcome.me;
  if (me && Array.isArray(me.pos) && me.pos.every(Number.isFinite)) {
    player.pos.set(me.pos[0], me.pos[1], me.pos[2]); spawnY = me.pos[1];
    if (Number.isFinite(me.yaw)) player.yaw = me.yaw;
  }

  setStatus('Construindo o mundo…');
  const total = (2 * 3 + 1) ** 2;
  while (true) {
    world.update(player.pos.x / S, player.pos.z / S, 30);
    const pcx = Math.floor(player.pos.x / S / CS), pcz = Math.floor(player.pos.z / S / CS);
    let ready = 0;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const c = world.getChunk(pcx + dx, pcz + dz);
      if (c && !c.dirty) ready++;
    }
    setStatus(`Construindo o mundo… ${Math.round(ready / total * 100)}%`);
    if (ready >= total) break;
    await nextFrame();
  }
  // garante que o jogador não nasça encaixado no terreno vizinho
  player.pos.y = spawnY;
  for (let i = 0; i < 64 && player.collides(player.pos); i++) player.pos.y += S;
  loading.style.display = 'none';
  $('#menu').style.display = 'flex';

  // ---------- Destaque do bloco mirado ----------
  const hl = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(S + 0.004, S + 0.004, S + 0.004)),
    new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }),
  );
  hl.visible = false;
  scene.add(hl);

  // ---------- Rachaduras enquanto minera ----------
  const crackTex = makeCrackTextures(10);
  const crackMat = new THREE.MeshBasicMaterial({
    map: crackTex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const crack = new THREE.Mesh(new THREE.BoxGeometry(S * 1.002, S * 1.002, S * 1.002), crackMat);
  crack.visible = false;
  crack.renderOrder = 2;
  scene.add(crack);
  const mineBar = $('#mine'), mineFill = $('#mine i');

  // ---------- Partículas ao quebrar ----------
  const particles = [];
  const pGeo = new THREE.BoxGeometry(0.1 * Math.sqrt(S), 0.1 * Math.sqrt(S), 0.1 * Math.sqrt(S));
  const pMats = {};
  function burst(x, y, z, block, n = 18) {
    const key = BLOCKS[block].faces[0];
    if (!pMats[key]) {
      const t = makeTextureSet(key);
      pMats[key] = new THREE.MeshStandardMaterial({ map: t.map, roughness: 0.9 });
    }
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(pGeo, pMats[key]);
      m.position.set((x + Math.random()) * S, (y + Math.random()) * S, (z + Math.random()) * S);
      m.castShadow = true;
      m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 5, (Math.random() - 0.5) * 4);
      m.userData.life = 0.6 + Math.random() * 0.6;
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      scene.add(m);
      particles.push(m);
    }
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.userData.life -= dt;
      p.userData.v.y -= 20 * dt;
      p.position.addScaledVector(p.userData.v, dt);
      if (world.isSolid(p.position.x / S, (p.position.y - 0.05) / S, p.position.z / S)) {
        p.position.y = (Math.floor((p.position.y - 0.05) / S) + 1) * S + 0.05;
        p.userData.v.multiplyScalar(0.4); p.userData.v.y = 0;
      }
      p.scale.setScalar(Math.min(1, p.userData.life * 3));
      if (p.userData.life <= 0) { scene.remove(p); particles.splice(i, 1); }
    }
  }

  // ---------- Som e inventário ----------
  const audio = new Audio();
  audio.setVolume(settings.volume);
  // no multijogador o inventário, a vida e a fome ficam no servidor (por nome do jogador)
  const inv = new Inventory(net ? null : 'voxel-realista-inv' + SAVE_SUFFIX);
  // multijogador: um inventário só para todos (fica no servidor); o modo criativo é de cada um
  if (me && me.inv) inv.creative = !!me.inv.creative;
  const padSlots = (a) => cloneSlots(a.slice(0, INV_SIZE).concat(new Array(Math.max(0, INV_SIZE - a.length)).fill(null)));
  const invShared = net ? { last: welcome.inv ? padSlots(welcome.inv) : new Array(INV_SIZE).fill(null), pending: [], seq: 0 } : null;
  if (net && welcome.inv) inv.slots = padSlots(welcome.inv);
  // (mundo novo no servidor: o kit inicial deste jogador vira o inventário de todos)
  // manda ao servidor o que mudou desde a última vez
  function syncInv() {
    if (!invShared) return;
    const ops = diffSlots(invShared.last, inv.slots);
    if (!ops.length) return;
    invShared.seq++;
    invShared.pending.push({ seq: invShared.seq, ops });
    net.send({ t: 'inv', seq: invShared.seq, ops });
    invShared.last = cloneSlots(inv.slots);
  }
  // estado oficial do servidor + o que este jogador fez e o servidor ainda não confirmou
  function applySharedInv(m) {
    syncInv();
    if (m.by === net.id) invShared.pending = invShared.pending.filter((p) => p.seq > m.seq);
    const merged = padSlots(m.slots);
    for (const p of invShared.pending) applyOps(merged, p.ops);
    inv.slots = merged;
    invShared.last = cloneSlots(merged);
    inv.changed();
  }
  const invUI = new InventoryUI(inv, audio);

  // ---------- Itens no chão ----------
  const drops = new ItemDrops(scene, world, (id, n) => (inv.creative ? 0 : inv.add(id, n)), () => audio.pickup());
  // solta itens no centro de um bloco
  const dropAt = (x, y, z, id, n = 1) => drops.spawn(id, n, new THREE.Vector3((x + 0.5) * S, (y + 0.3) * S, (z + 0.5) * S));

  // ---------- Vida e fome ----------
  const stats = new Stats(net ? null : 'voxel-realista-stats' + SAVE_SUFFIX);
  if (me) stats.setData(me.stats);
  const svgUrl = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>${body}</svg>`)}")`;
  const HEART = 'M12 21.2C5.6 16.6 2.2 13.2 2.2 8.9 2.2 5.9 4.5 3.6 7.4 3.6c1.9 0 3.6 1 4.6 2.6 1-1.6 2.7-2.6 4.6-2.6 2.9 0 5.2 2.3 5.2 5.3 0 4.3-3.4 7.7-9.8 12.3z';
  const ICONS = {
    heart: svgUrl(`<path d='${HEART}' fill='#d8232c' stroke='#3a0508' stroke-width='1.2'/><path d='M6.5 6.2c-1.5.3-2.4 1.6-2.2 3' stroke='#ff9a9a' stroke-width='1.6' fill='none' stroke-linecap='round'/>`),
    heart0: svgUrl(`<path d='${HEART}' fill='rgba(20,8,8,0.55)' stroke='#140404' stroke-width='1.2'/>`),
    food: svgUrl(`<path d='M5 19.5l4.2-4.2' stroke='#efe6d2' stroke-width='2.6' stroke-linecap='round'/><circle cx='4.2' cy='18.2' r='1.9' fill='#efe6d2' stroke='#5a4a36' stroke-width='0.8'/><circle cx='5.8' cy='20' r='1.9' fill='#efe6d2' stroke='#5a4a36' stroke-width='0.8'/><ellipse cx='14.5' cy='9.5' rx='7.4' ry='6.2' transform='rotate(-45 14.5 9.5)' fill='#b0602a' stroke='#3d1d08' stroke-width='1.1'/><path d='M12 6.5c1.8-1.6 4.5-1.7 6-.2' stroke='#e9a26a' stroke-width='1.5' fill='none' stroke-linecap='round'/>`),
    food0: svgUrl(`<path d='M5 19.5l4.2-4.2' stroke='rgba(20,14,8,0.55)' stroke-width='2.6' stroke-linecap='round'/><ellipse cx='14.5' cy='9.5' rx='7.4' ry='6.2' transform='rotate(-45 14.5 9.5)' fill='rgba(20,12,6,0.55)' stroke='#140a04' stroke-width='1.1'/>`),
  };
  const statRow = (id, full, empty) => {
    const el = $(id), cells = [];
    for (let i = 0; i < 10; i++) {
      const c = document.createElement('div');
      c.className = 'ic'; c.style.backgroundImage = empty;
      const f = document.createElement('i'); f.style.backgroundImage = full;
      c.appendChild(f); el.appendChild(c); cells.push(f);
    }
    return { el, cells };
  };
  const heartRow = statRow('#hearts', ICONS.heart, ICONS.heart0);
  const foodRow = statRow('#food', ICONS.food, ICONS.food0);
  function renderStats() {
    $('#stats').style.display = inv.creative ? 'none' : 'flex';
    for (let i = 0; i < 10; i++) {
      heartRow.cells[i].style.width = Math.max(0, Math.min(2, stats.health - i * 2)) * 50 + '%';
      foodRow.cells[i].style.width = Math.max(0, Math.min(2, stats.hunger - i * 2)) * 50 + '%';
    }
    foodRow.el.classList.toggle('low', stats.hunger <= 6);
  }
  stats.onChange(renderStats);
  inv.onChange(renderStats);
  renderStats();
  let eating = null; // {t, biteT, slot}

  // ---------- Fornalhas e baús ----------
  const containers = new Containers(world, 'voxel-realista-containers-' + world.seed + SAVE_SUFFIX + MP, net);
  // placas: o texto fica com os baús; aqui só desenha
  const signs = new Signs(scene);
  containers.onSign = (k, d) => { const [x, y, z] = k.split(',').map(Number); signs.set(x, y, z, d); };
  for (const [k, d] of containers.signs) containers.onSign(k, d);
  let isHost = !net || welcome.host === net.id;
  if (welcome) for (const [k, d] of Object.entries(welcome.containers || {})) containers.applyRemote(k, d);
  containers.authority = isHost;

  // ---------- Luz das tochas e fornalhas acesas ----------
  // conjunto de posições de blocos que emitem luz; as 4 mais próximas ganham uma luz pontual de verdade
  const lightSources = new Set();
  const physics = new BlockPhysics(world, scene, materials);
  const farming = new Farming(world);
  physics.onLand = (x, y, z, b) => audio.place(soundOf(b));
  const origSetBlock = world.setBlock.bind(world);
  let remoteEdit = false;
  world.setBlock = (x, y, z, b, immediate = true) => {
    origSetBlock(x, y, z, b, immediate);
    // ações do jogador vão para o servidor (a física da água/areia roda em cada um)
    if (net && immediate && !remoteEdit) net.send({ t: 'block', x, y, z, b });
    physics.notify(x, y, z);
    farming.track(x, y, z, b);
    const k = `${x},${y},${z}`;
    if (BLOCKS[b].light) lightSources.add(k); else lightSources.delete(k);
  };
  for (const [ck, m] of world.edits) {
    const [cx, cz] = ck.split(',').map(Number);
    for (const [i, b] of m) {
      if (!BLOCKS[b].light && !BLOCKS[b].crop) continue;
      const y = Math.floor(i / (CHUNK * CHUNK)), r = i % (CHUNK * CHUNK);
      const x = cx * CHUNK + (r % CHUNK), z = cz * CHUNK + Math.floor(r / CHUNK);
      if (BLOCKS[b].light) lightSources.add(`${x},${y},${z}`);
      else farming.track(x, y, z, b);
    }
  }
  const lights = [];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffa860, 0, 12, 1.6);
    scene.add(l); lights.push(l);
  }
  let lightT = 0, nearLights = [];
  function updateLights(dt) {
    lightT -= dt;
    if (lightT <= 0) {
      lightT = 0.5;
      const p = player.pos;
      nearLights = [...lightSources].map((k) => {
        const [x, y, z] = k.split(',').map(Number);
        const v = new THREE.Vector3((x + 0.5) * S, (y + 0.7) * S, (z + 0.5) * S);
        return { v, d: v.distanceToSquared(p), torch: world.getBlock(x, y, z) === B.TORCH };
      }).filter((o) => o.d < 40 * 40).sort((a, b) => a.d - b.d).slice(0, 4);
    }
    const t = shared.time.value;
    lights.forEach((l, i) => {
      const s = nearLights[i];
      if (!s) { l.intensity = 0; return; }
      l.position.copy(s.v);
      const flick = 1 + Math.sin(t * 11 + i * 3) * 0.06 + Math.sin(t * 23 + i) * 0.04;
      l.intensity = (s.torch ? 5 : 3.5) * flick;
    });
  }

  // ---------- Animais e corpo do jogador ----------
  const mobs = new Mobs(scene, world, audio);
  // itens dos bichos caem no chão (morto por outro jogador: aparecem perto de você)
  mobs.onDrop = (id, n, pos) => drops.spawn(id, n, pos ? pos.clone().add(new THREE.Vector3(0, 0.4, 0)) : player.pos.clone().add(new THREE.Vector3(0, 1, 0)));
  if (net) mobs.setNet(net, isHost);
  if (isHost) mobs.populate(player.pos.x, player.pos.z);
  let look = loadLook();
  const character = new Character(scene, look);
  hand.setLook(look);
  // 0 = primeira pessoa, 1 = atrás do personagem, 2 = de frente
  let view = 0;
  const VIEW_NAMES = ['Primeira pessoa', 'Visão de trás', 'Visão de frente'];

  // ---------- Clima e música ----------
  const weather = new Weather(scene, world, env, audio);
  if (net) { weather.auto = false; if (welcome.weather) { weather.state = welcome.weather; weather.k = weather.target; } }
  const music = new Music(audio);
  music.setVolume(settings.music);

  // ---------- Missões ----------
  const quests = new Quests('voxel-realista-quests' + SAVE_SUFFIX + (net ? '-mp-' + net.name : ''), {
    give: (id, n) => drops.spawn(id, n, player.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 0.8),
    toast: (t) => banner(t),
    sound: () => audio.craft(),
  });
  // itens que entram no inventário contam para as missões (pegar, fabricar, assar…)
  const countItems = () => { const c = {}; for (const s of inv.slots) if (s) c[s.id] = (c[s.id] || 0) + s.count; return c; };
  let lastCounts = countItems(), gainT = 0;
  function trackGains(dt) {
    gainT -= dt;
    if (gainT > 0) return;
    gainT = 0.4;
    const now = countItems();
    for (const id in now) { const d = now[id] - (lastCounts[id] || 0); if (d > 0 && !inv.creative) quests.emit('gain', +id, d); }
    lastCounts = now;
  }

  // ---------- Marcadores de lugar ----------
  const markers = new Markers(scene);
  const MARK_KEY = 'voxel-realista-markers' + SAVE_SUFFIX;
  if (net) markers.setAll(welcome.markers || []);
  else { try { markers.setAll(JSON.parse(localStorage.getItem(MARK_KEY) || '[]')); } catch { /* */ } }
  const saveMarkers = () => { if (!net) try { localStorage.setItem(MARK_KEY, JSON.stringify(markers.data())); } catch { /* */ } };
  function addMarker(name) {
    name = String(name || '').trim().slice(0, 24);
    if (!name) return;
    const m = { name, x: +player.pos.x.toFixed(1), y: +player.pos.y.toFixed(1), z: +player.pos.z.toFixed(1) };
    markers.add(m); saveMarkers();
    if (net) net.send({ t: 'marker', op: 'add', m });
    banner(`🚩 Lugar marcado: ${name}`, 3000);
  }
  function removeMarker(name) {
    if (!markers.remove(name)) return false;
    saveMarkers();
    if (net) net.send({ t: 'marker', op: 'del', name });
    banner(`Marcador removido: ${name}`, 2500);
    return true;
  }

  // ---------- Dano, armadura, desmaio e cama ----------
  let dead = false, sleeping = false, air = 10, drownT = 0;
  let pvp = !!(welcome && welcome.pvp);
  const armorIc = $('#armor-ic');
  function renderArmor() {
    character.setArmor(stats.armor);
    armorIc.style.display = stats.armor ? 'block' : 'none';
    if (stats.armor) armorIc.style.backgroundImage = `url(${blockIcon(stats.armor)})`;
  }
  renderArmor();
  function hurtFx() {
    audio.hurt();
    $('#hurt').classList.add('on');
    $('#hearts').classList.add('flash');
    setTimeout(() => { $('#hurt').classList.remove('on'); $('#hearts').classList.remove('flash'); }, 150);
  }
  // n: dano em meios-corações; from: {x, z} de onde veio (empurrão)
  function damagePlayer(n, why, from = null) {
    if (dead || inv.creative || n <= 0) return;
    const prot = ITEMS[stats.armor]?.protect || 0;
    const dmg = Math.max(1, Math.round(n * (1 - prot)));
    stats.health = Math.max(0, stats.health - dmg);
    stats.changed();
    hurtFx();
    if (from) {
      const dx = player.pos.x - from.x, dz = player.pos.z - from.z, l = Math.hypot(dx, dz) || 1;
      player.vel.x += dx / l * 6; player.vel.z += dz / l * 6; player.vel.y = Math.max(player.vel.y, 4.5);
    }
    if (sleeping) wake(false);
    if (stats.health <= 0) die(why);
  }
  function die(why) {
    dead = true;
    stats.health = 0; stats.changed();
    mouseDown = -1; eating = null;
    $('#death-why').textContent = why || '';
    $('#death').classList.add('on');
    unlock();
  }
  function respawnPoint() {
    if (stats.spawn) {
      const [x, y, z] = stats.spawn;
      // a cama ainda existe?
      if (world.getBlock(Math.floor(x / S), Math.floor((y - 0.1) / S) - 1, Math.floor(z / S)) === B.BED || !world.getChunk(Math.floor(x / S / CS), Math.floor(z / S / CS))) return new THREE.Vector3(x, y, z);
      stats.spawn = null; stats.save();
      banner('Sua cama sumiu: você acordou no começo do mundo.', 4000);
    }
    return new THREE.Vector3((spawn[0] + 0.5) * S, (world.heightAt(spawn[0], spawn[1]) + 1) * S + 0.01, (spawn[1] + 0.5) * S);
  }
  $('#respawn').addEventListener('click', () => {
    const p = respawnPoint();
    player.pos.copy(p); player.vel.set(0, 0, 0);
    stats.health = 20; stats.hunger = Math.max(stats.hunger, 12); stats.changed();
    air = 10; dead = false;
    $('#death').classList.remove('on');
    lock();
  });
  const isNight = () => { const h = env.time * 24; return h >= 19.3 || h < 5.6; };
  function useBed(x, y, z) {
    stats.spawn = [+((x + 0.5) * S).toFixed(2), +((y + 1) * S + 0.02).toFixed(2), +((z + 0.5) * S).toFixed(2)];
    stats.save();
    if (!isNight() && !weather.dark) { banner('🛏️ Ponto de renascer marcado. Só dá para dormir à noite.', 3500); return; }
    if (mobs.list.some((m) => m.spec.hostile && !m.dead && m.pos.distanceTo(player.pos) < 10)) { banner('Não dá para dormir: há monstros por perto!', 3000); return; }
    sleeping = true;
    $('#sleep').classList.add('on');
    if (net) { net.send({ t: 'sleep', on: true }); chatLine('<i>Você deitou. Quando todos dormirem, amanhece.</i>'); return; }
    setTimeout(() => { if (sleeping) { env.time = 0.265; if (weather.state !== 'clear') weather.set('clear'); wake(true); } }, 2600);
  }
  function wake(slept) {
    if (!sleeping) return;
    sleeping = false;
    $('#sleep').classList.remove('on');
    if (net) net.send({ t: 'sleep', on: false });
    if (slept) { banner('☀️ Bom dia!', 2500); quests.emit('sleep', 0); }
  }

  // ---------- Monstros: só no escuro, longe das tochas ----------
  const coveredAt = (bx, by, bz) => { for (let y = by; y < by + 40 && y < CH; y++) if (BLOCKS[world.getBlock(bx, y, bz)].opaque) return true; return false; };
  const nearLight = (x, y, z) => { for (const k of lightSources) { const [a, b, c] = k.split(','); if (Math.hypot((+a + 0.5) * S - x, (+b + 0.5) * S - y, (+c + 0.5) * S - z) < 9) return true; } return false; };
  mobs.darkAt = (x, y, z) => {
    if (nearLight(x, y, z)) return false;
    const bx = Math.floor(x / S), by = Math.floor(y / S), bz = Math.floor(z / S);
    if (coveredAt(bx, by + 2, bz) && y < world.heightAt(bx, bz) * S - 4) return 'cave';
    return env.uniforms.uDay.value < 0.22 || weather.dark ? 'night' : false;
  };
  mobs.sunAt = (x, y, z) => env.uniforms.uDay.value > 0.55 && !weather.dark && !coveredAt(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S));
  mobs.peaceful = settings.difficulty === 'peaceful';
  const MOB_NAMES = { shade: 'uma Sombra', mud: 'um Lodo' };
  mobs.onAttack = (id, dmg, mob) => {
    const why = `Atacado por ${MOB_NAMES[mob.type] || 'um monstro'}.`;
    if (id == null) damagePlayer(dmg, why, mob.pos);
    else if (net) net.send({ t: 'hurt', to: id, dmg, x: mob.pos.x, z: mob.pos.z, why });
  };
  mobs.onKill = (type, killer) => { if (killer == null && (type === 'shade' || type === 'mud')) quests.emit('kill', 'hostile'); };
  mobs.onBirth = () => quests.emit('birth', 0);

  // ---------- Barra rápida ----------
  let slot = 0;
  const hotbar = $('#hotbar');
  const barCells = [];
  for (let i = 0; i < 9; i++) {
    const el = document.createElement('div');
    el.className = 'slot';
    el.innerHTML = `<img draggable="false" alt=""><span>${i + 1}</span><b></b>`;
    hotbar.appendChild(el);
    barCells.push(el);
  }
  const heldId = () => inv.slots[slot]?.id ?? null;
  function renderHotbar() {
    for (let i = 0; i < 9; i++) {
      const s = inv.slots[i], el = barCells[i];
      const img = el.querySelector('img');
      if (s) { img.src = blockIcon(s.id); img.style.visibility = 'visible'; }
      else { img.removeAttribute('src'); img.style.visibility = 'hidden'; }
      el.querySelector('b').textContent = s && s.count > 1 && !inv.creative ? s.count : '';
      fillDurability(el, s);
      el.classList.toggle('active', i === slot);
    }
    hand.setBlock(heldId());
    character.setHeld(heldId(), hand);
  }
  inv.onChange(renderHotbar);
  const toast = (t) => {
    $('#blockname').textContent = t;
    $('#blockname').classList.remove('fade'); void $('#blockname').offsetWidth; $('#blockname').classList.add('fade');
  };
  // aviso maior e mais demorado (missões, cama, marcadores)
  const banner = (t, ms = 4500) => {
    const el = $('#banner');
    el.textContent = t;
    el.classList.add('on');
    clearTimeout(banner.t);
    banner.t = setTimeout(() => el.classList.remove('on'), ms);
  };
  const selectSlot = (i) => {
    slot = (i + 9) % 9;
    renderHotbar();
    const id = heldId();
    toast(id ? nameOf(id) : '');
  };
  selectSlot(0);

  // ---------- Entrada ----------
  let started = false; // antes do primeiro "Jogar": a câmera gira mostrando o mundo
  const canvas = renderer.domElement;
  const showMenu = () => { $('#menu').style.display = 'flex'; $('#hud').style.display = 'none'; };
  // no computador o mouse fica preso na tela (pointer lock); no tablet o "travado" é só um estado do jogo
  let touch = null;
  const lock = () => {
    if (IS_TOUCH) { player.locked = true; onLockChange(true); return; }
    try {
      const r = canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => { if (!invUI.open) showMenu(); });
    } catch { showMenu(); }
  };
  const unlock = () => {
    if (IS_TOUCH) { player.locked = false; if (touch) touch.reset(); mouseDown = -1; onLockChange(false); return; }
    document.exitPointerLock();
  };
  $('#play').addEventListener('click', () => {
    audio.start();
    if (IS_TOUCH) {
      // tela cheia e deitado, quando o navegador deixa
      const de = document.documentElement;
      if (!document.fullscreenElement && de.requestFullscreen) de.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    }
    lock();
  });
  document.addEventListener('pointerlockchange', () => onLockChange(document.pointerLockElement === canvas));
  function onLockChange(locked) {
    if (locked && (askOpen || dead)) return;
    if (locked) {
      if (!started) { started = true; applyView(); }
      $('#play').textContent = 'Continuar';
      $('#menu').style.display = 'none';
      $('#hud').style.display = 'block';
    } else if (invUI.open || chatOpen || askOpen || dead) {
      $('#hud').style.display = 'block';
    } else {
      showMenu();
    }
  }
  const openInventory = (mode = 'craft', container = null) => { mouseDown = -1; invUI.show(mode, container); unlock(); };
  const closeInventory = (relock) => {
    invUI.hide();
    if (relock) lock(); else showMenu();
  };
  $('#volume').value = settings.volume;
  $('#volume').addEventListener('input', (e) => { settings.volume = +e.target.value; audio.setVolume(settings.volume); applySettings(); });
  $('#rd').addEventListener('input', (e) => { settings.rd = +e.target.value; applySettings(); });
  $('#bloom').addEventListener('change', (e) => { settings.bloom = e.target.checked; applySettings(); });
  $('#hand').addEventListener('change', (e) => { settings.hand = e.target.checked; applySettings(); });
  $('#hand').checked = settings.hand;
  const scaleSel = $('#scale');
  SCALE_OPTIONS.forEach((v) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = v === 1 ? '1 m (clássico)' : v === 0.5 ? '50 cm' : '25 cm (pesado)';
    scaleSel.appendChild(o);
  });
  scaleSel.value = S;
  scaleSel.addEventListener('change', (e) => setScale(+e.target.value));
  // painel de multijogador
  // ---------- Multijogador: hospedar ou entrar ----------
  // Por baixo é um WebSocket (endereço ws://IP:PORTA/ws), mas o jogador só vê o IP.
  try { $('#mp-name').value = localStorage.getItem('voxel-realista-name') || ''; } catch { /* */ }
  const GAME_PORT = 8787;
  // com porta (rede de casa): ws://IP:8787/ws; domínio sem porta (link da internet): wss://dominio/ws
  const wsUrl = (hostPort) => (/:\d+$/.test(hostPort) ? 'ws' : 'wss') + `://${hostPort}/ws`;
  // aceita "192.168.0.15", "192.168.0.15:9000", "http://192.168.0.15:8787/", "https://algo.trycloudflare.com" ou "ws://…/ws"
  const parseHost = (t) => {
    t = t.trim().replace(/^(https?|wss?):\/\//, '').replace(/\/.*$/, '');
    if (!t) return null;
    if (/:\d+$/.test(t)) return t;
    if (/^[\d.]+$/.test(t) || t === 'localhost') return `${t}:${GAME_PORT}`;
    return t; // domínio (link da internet)
  };
  const go = (hostPort) => {
    const name = $('#mp-name').value.trim() || 'Jogador';
    try { localStorage.setItem('voxel-realista-name', name); localStorage.setItem('voxel-realista-host', hostPort); } catch { /* */ }
    const q = `?server=${encodeURIComponent(wsUrl(hostPort))}&name=${encodeURIComponent(name)}`;
    // página https (site publicado) não pode abrir ws:// na rede de casa: abre o jogo servido pelo anfitrião
    if (location.protocol === 'https:' && wsUrl(hostPort).startsWith('ws:') && !/^(localhost|127\.0\.0\.1):/.test(hostPort)) {
      location.href = `http://${hostPort}/${q}&look=${encodeURIComponent(JSON.stringify(loadLook()))}&back=${encodeURIComponent(location.origin + location.pathname)}`;
      return;
    }
    location.href = location.pathname + q;
  };
  const setTab = (t) => {
    $('#mp-tab-host').classList.toggle('on', t === 'host');
    $('#mp-tab-join').classList.toggle('on', t === 'join');
    $('#mp-host').style.display = t === 'host' ? 'flex' : 'none';
    $('#mp-joinbox').style.display = t === 'join' ? 'flex' : 'none';
    if (t === 'host') checkHost();
  };
  // procura o servidor neste computador (mesma origem quando o jogo foi aberto por ele, senão localhost:8787)
  let hostInfo = null;
  async function checkHost() {
    hostInfo = null;
    const sameOrigin = /^https?:$/.test(location.protocol) && location.port === String(GAME_PORT) && isLocalHost;
    for (const base of sameOrigin ? [''] : [`http://localhost:${GAME_PORT}`]) {
      try {
        const r = await fetch(base + '/info', { cache: 'no-store' });
        const j = await r.json();
        if (j.craft) { hostInfo = j; break; }
      } catch { /* servidor desligado */ }
    }
    $('#mp-host-off').style.display = hostInfo ? 'none' : 'flex';
    $('#mp-host-site').style.display = !hostInfo && location.protocol === 'https:' ? '' : 'none';
    $('#mp-host-on').style.display = hostInfo ? 'flex' : 'none';
    if (!hostInfo) return;
    pollTunnel();
    const box = $('#mp-ips'); box.innerHTML = '';
    const ips = hostInfo.ips.length ? hostInfo.ips : ['(sem rede local)'];
    for (const ip of ips) {
      const addr = /^\d/.test(ip) ? `http://${ip}:${hostInfo.port}` : ip;
      const row = document.createElement('div'); row.className = 'mp-ip';
      const span = document.createElement('span'); span.textContent = addr;
      const btn = document.createElement('button'); btn.textContent = 'Copiar';
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(addr).then(() => { btn.textContent = 'Copiado!'; setTimeout(() => { btn.textContent = 'Copiar'; }, 1500); }, () => {});
      });
      row.append(span, btn); box.appendChild(row);
    }
  }
  $('#mp-tab-host').addEventListener('click', () => setTab('host'));
  $('#mp-tab-join').addEventListener('click', () => setTab('join'));
  $('#mp-check').addEventListener('click', checkHost);
  $('#mp-host-go').addEventListener('click', () => go(`localhost:${hostInfo ? hostInfo.port : GAME_PORT}`));
  // quem abriu o jogo pelo endereço do anfitrião (http://IP:8787 ou o link da internet) já cai em "Entrar"
  const isLocalHost = ['localhost', '127.0.0.1'].includes(location.hostname);
  let openedFromHost = location.port === String(GAME_PORT) && !isLocalHost;
  try { $('#mp-ip').value = openedFromHost ? location.hostname : (localStorage.getItem('voxel-realista-host') || '').replace(/:8787$/, ''); } catch { /* */ }
  // link do app: ?join=algo.trycloudflare.com
  if (!net && params.get('join')) {
    openedFromHost = true;
    $('#mp-ip').value = params.get('join');
    setTimeout(() => { setTab('join'); showPage('mp'); $('#mp-join-msg').textContent = 'Você abriu o link de um jogo. Digite seu nome e clique em Entrar.'; });
  } else if (!net && !isLocalHost && /^https?:$/.test(location.protocol)) {
    fetch('/info', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!j.craft) return;
      openedFromHost = true;
      $('#mp-ip').value = location.port ? location.host.replace(/:8787$/, '') : location.host;
      setTab('join'); showPage('mp');
      $('#mp-join-msg').textContent = 'Você abriu o link de um jogo. Digite seu nome e clique em Entrar.';
    }).catch(() => {});
  }

  // ---- link para a internet (túnel) ----
  const tunnelBase = () => (location.port === String(GAME_PORT) ? '' : `http://localhost:${GAME_PORT}`);
  let tunnelPoll = null;
  function showTunnel(j) {
    const on = j.state === 'on' && j.url;
    $('#mp-tunnel-box').style.display = on ? 'flex' : 'none';
    $('#mp-tunnel').style.display = on ? 'none' : '';
    $('#mp-tunnel').disabled = j.state === 'starting';
    $('#mp-tunnel').textContent = j.state === 'starting' ? 'Abrindo o link… (a 1ª vez demora um pouco)' : 'Criar link para a internet';
    $('#mp-tunnel-msg').textContent = j.error ? '⚠️ ' + j.error : on ? 'Mande o link: quem abrir digita o nome e clica em Entrar.' : '';
    if (on) {
      $('#mp-tunnel-url').textContent = j.url;
      const app = `${SITE_URL}?join=${new URL(j.url).host}`;
      $('#mp-tunnel-app').textContent = app;
      $('#mp-tunnel-wa').href = 'https://wa.me/?text=' + encodeURIComponent(`Vem jogar BiaCraft comigo! Abra: ${j.url}\n(se já tem o app BiaCraft: ${app})`);
    }
    clearTimeout(tunnelPoll);
    if (j.state === 'starting') tunnelPoll = setTimeout(pollTunnel, 1500);
  }
  const pollTunnel = () => fetch(tunnelBase() + '/tunnel', { cache: 'no-store' }).then((r) => r.json()).then(showTunnel).catch(() => {});
  $('#mp-tunnel').addEventListener('click', () => fetch(tunnelBase() + '/tunnel/start', { method: 'POST' }).then((r) => r.json()).then(showTunnel).catch((e) => { $('#mp-tunnel-msg').textContent = '⚠️ ' + e.message; }));
  $('#mp-tunnel-stop').addEventListener('click', () => fetch(tunnelBase() + '/tunnel/stop', { method: 'POST' }).then((r) => r.json()).then(showTunnel));
  $('#mp-tunnel-app-copy').addEventListener('click', () => navigator.clipboard?.writeText($('#mp-tunnel-app').textContent).then(() => { $('#mp-tunnel-app-copy').textContent = 'Copiado!'; setTimeout(() => { $('#mp-tunnel-app-copy').textContent = 'Copiar'; }, 1500); }));
  $('#mp-tunnel-copy').addEventListener('click', () => navigator.clipboard?.writeText($('#mp-tunnel-url').textContent).then(() => { $('#mp-tunnel-copy').textContent = 'Copiado!'; setTimeout(() => { $('#mp-tunnel-copy').textContent = 'Copiar'; }, 1500); }));
  const tryJoin = () => {
    const hp = parseHost($('#mp-ip').value);
    if (!hp) { $('#mp-join-msg').textContent = 'Digite o IP do anfitrião, por exemplo 192.168.0.15.'; return; }
    go(hp);
  };
  $('#mp-join').addEventListener('click', tryJoin);
  $('#mp-ip').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') tryJoin(); });
  $('#mp-name').addEventListener('keydown', (e) => e.stopPropagation());
  if (!net) setTab(openedFromHost ? 'join' : 'host');
  $('#mp-leave').addEventListener('click', () => { location.href = backUrl; });
  if (net) {
    $('#mp-off').style.display = 'none'; $('#mp-on').style.display = 'flex';
    const hp = params.get('server').replace(/^wss?:\/\//, '').replace(/\/ws$/, '').replace(/:8787$/, '');
    $('#mp-status').textContent = isHost && (isLocalHost || /^localhost(:|$)/.test(hp)) ? `Você é o anfitrião, jogando como ${net.name}.` : `Conectado a ${hp.replace(/:8787$/, '')} como ${net.name}`;
    for (const id of ['#worldtype', '#scale', '#reset']) $(id).disabled = true;
  }
  const wtSel = $('#worldtype');
  for (const [k, label] of WORLD_TYPES) { const o = document.createElement('option'); o.value = k; o.textContent = label; wtSel.appendChild(o); }
  wtSel.value = WORLD_TYPE;
  wtSel.addEventListener('change', (e) => setWorldType(e.target.value));
  $('#shadows').addEventListener('change', (e) => { settings.shadows = e.target.checked; applySettings(); });
  $('#reset').addEventListener('click', () => { if (confirm('Apagar todas as construções e recomeçar o mundo?')) world.resetWorld(); });
  setupBackupPanel(world);

  // ---------- Tela inicial: abas ----------
  const tabs = [...document.querySelectorAll('#menu-tabs button')];
  const pages = [...document.querySelectorAll('#menu-pages > .panel')];
  let charPreview = null;
  const showPage = (name) => {
    const same = tabs.find((b) => b.dataset.page === name)?.classList.contains('on');
    tabs.forEach((b) => b.classList.toggle('on', !same && b.dataset.page === name));
    pages.forEach((p) => p.classList.toggle('on', !same && p.dataset.page === name));
    if (name === 'worlds') renderWorlds();
    if (name === 'mp' && !net) checkHost();
    if (charPreview) charPreview.active = !same && name === 'char';
    if (name === 'char' && !same) startCharPreview();
  };
  tabs.forEach((b) => b.addEventListener('click', () => showPage(b.dataset.page)));
  const typeLabel = (t) => (WORLD_TYPES.find(([k]) => k === t) || [, t])[1];
  $('#world-title').textContent = net ? `Multijogador · ${typeLabel(WORLD_TYPE)}` : `${WORLD.name} · ${typeLabel(WORLD_TYPE).replace(/ \(.*/, '')}`;

  // ---- mundos ----
  const nwType = $('#nw-type');
  for (const [k, label] of WORLD_TYPES) { const o = document.createElement('option'); o.value = k; o.textContent = label; nwType.appendChild(o); }
  function renderWorlds() {
    const box = $('#world-list'); box.innerHTML = '';
    const cur = currentWorldId();
    const all = [{ id: 'main', name: 'Mundo principal', type: isMainWorld() ? WORLD_TYPE : null, main: true }, ...listWorlds()];
    for (const w of all) {
      const row = document.createElement('div'); row.className = 'wrow' + (w.id === cur && !net ? ' cur' : '');
      const info = document.createElement('div');
      info.innerHTML = `<b>${esc(w.name)}</b><small>${w.main ? 'tipo e tamanho das opções' : `${typeLabel(w.type)} · blocos de ${w.scale * 100} cm · semente ${w.seed}`}</small>`;
      row.appendChild(info);
      if (w.id !== cur || net) {
        const go = document.createElement('button'); go.textContent = 'Jogar';
        go.onclick = () => openWorld(w.id);
        row.appendChild(go);
      } else { const s = document.createElement('small'); s.textContent = 'aberto'; row.appendChild(s); }
      if (!w.main && w.id !== cur) {
        const del = document.createElement('button'); del.textContent = '🗑';
        del.title = 'Apagar este mundo';
        del.onclick = () => {
          if (!confirm(`Apagar o mundo "${w.name}" para sempre?`)) return;
          for (const k of store.keys()) if (k.includes('-w' + w.id)) store.remove(k);
          saveWorlds(listWorlds().filter((o) => o.id !== w.id));
          renderWorlds();
        };
        row.appendChild(del);
      }
      box.appendChild(row);
    }
  }
  $('#nw-create').addEventListener('click', () => {
    world.saveNow();
    createWorld({ name: $('#nw-name').value.trim() || 'Novo mundo', seed: $('#nw-seed').value.trim(), type: nwType.value, scale: +$('#nw-scale').value });
  });
  for (const id of ['#nw-name', '#nw-seed']) $(id).addEventListener('keydown', (e) => e.stopPropagation());
  // num mundo criado, tipo e tamanho são fixos
  if (!isMainWorld()) for (const id of ['#worldtype', '#scale']) { $(id).disabled = true; $(id).title = 'Fixo neste mundo (crie outro mundo para mudar)'; }

  // ---- música e monstros ----
  $('#music').value = settings.music;
  $('#music').addEventListener('input', (e) => { settings.music = +e.target.value; music.setVolume(settings.music); applySettings(); });
  $('#difficulty').value = settings.difficulty;
  $('#difficulty').addEventListener('change', (e) => {
    settings.difficulty = e.target.value;
    mobs.peaceful = settings.difficulty === 'peaceful';
    // pacífico: os monstros somem na hora
    if (mobs.peaceful) for (let i = mobs.list.length - 1; i >= 0; i--) if (mobs.list[i].spec.hostile) mobs.remove(i);
    applySettings();
  });

  // ---- personagem ----
  function setLook(k, v) {
    look = normLook({ ...look, [k]: v });
    try { localStorage.setItem('voxel-realista-look', JSON.stringify(look)); } catch { /* */ }
    character.setLook(look); hand.setLook(look);
    if (charPreview) charPreview.char.setLook(look);
    if (net) net.send({ t: 'look', look });
    renderLookUI();
  }
  const swatches = (id, key) => {
    const box = $(id);
    for (const c of LOOK_OPTIONS[key]) {
      const i = document.createElement('i'); i.style.background = c; i.dataset.v = c;
      i.onclick = () => setLook(key, c);
      box.appendChild(i);
    }
  };
  swatches('#look-skin', 'skin'); swatches('#look-hair', 'hair');
  for (const key of ['hairStyle', 'hat']) {
    const sel = $('#look-' + key);
    for (const [v, label] of LOOK_OPTIONS[key]) { const o = document.createElement('option'); o.value = v; o.textContent = label; sel.appendChild(o); }
    sel.addEventListener('change', () => setLook(key, sel.value));
  }
  for (const key of ['shirt', 'pants']) $('#look-' + key).addEventListener('input', (e) => setLook(key, e.target.value));
  function renderLookUI() {
    $('#look-shirt').value = look.shirt; $('#look-pants').value = look.pants;
    $('#look-hairStyle').value = look.hairStyle; $('#look-hat').value = look.hat;
    for (const [id, key] of [['#look-skin', 'skin'], ['#look-hair', 'hair']]) for (const i of $(id).children) i.classList.toggle('on', i.dataset.v === look[key]);
  }
  renderLookUI();
  // prévia girando (um renderizador pequeno só para ela)
  function startCharPreview() {
    if (charPreview) { charPreview.active = true; return; }
    const box = $('#char-preview');
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio)); r.setSize(220, 220);
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    box.appendChild(r.domElement);
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(2, 3, 3); sc.add(sun);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20); cam.position.set(0, 1.2, 3.1); cam.lookAt(0, 1.0, 0);
    const char = new Character(sc, look);
    const fake = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: true, bob: 0 };
    charPreview = { r, sc, cam, char, active: true };
    let t = 0;
    const loop = () => {
      requestAnimationFrame(loop);
      if (!charPreview.active || $('#menu').style.display === 'none') return;
      t += 0.016;
      fake.yaw = t * 0.6;
      char.update(0.016, fake, true, 0);
      char.root.rotation.y = t * 0.6;
      r.render(sc, cam);
    };
    loop();
  }
  $('#rd').value = settings.rd; $('#bloom').checked = settings.bloom; $('#shadows').checked = settings.shadows;

  let target = null;
  let mouseDown = -1, repeatT = 0;
  let mine = null; // bloco sendo minerado: {x, y, z, block, tool, p, time, drops, hitT}

  function breakTarget(canDrop) {
    const { x, y, z, block } = target;
    hand.swing();
    burst(x, y, z, block);
    audio.breakBlock(soundOf(block));
    world.setBlock(x, y, z, B.AIR);
    if (block === B.SIGN) containers.remove(x, y, z);
    if (inv.creative) return;
    // fornalha/baú quebrado: o conteúdo cai no chão
    if (block === B.FURNACE || block === B.FURNACE_LIT || block === B.CHEST) {
      for (const s of containers.remove(x, y, z)) dropAt(x, y, z, s.id, s.count);
    }
    // planta ou placa em cima do bloco quebrado cai junto
    const above = world.getBlock(x, y + 1, z);
    if (BLOCKS[above].cross || above === B.SIGN) {
      world.setBlock(x, y + 1, z, B.AIR);
      if (above === B.SIGN) containers.remove(x, y + 1, z);
      const d2 = dropOf(above);
      if (d2) dropAt(x, y + 1, z, d2);
    }
    const drop = canDrop ? dropOf(block) : null;
    if (drop) dropAt(x, y, z, drop, 1);
    if (canDrop) for (const [id, n] of extraDrops(block)) dropAt(x, y, z, id, n);
    if (ITEMS[heldId()]?.durability && inv.damage(slot)) {
      audio.toolBreak();
      toast('Sua ferramenta quebrou!');
    }
  }

  let targetMob = null;
  let aim = null; // {eyeB, look} do último quadro
  // balde: pega uma fonte de água / despeja uma fonte
  function useBucket() {
    const held = heldId();
    if (held === I.BUCKET && aim) {
      const h = world.raycast(aim.eyeB, aim.look, 5 / S, false, true);
      if (!h || h.block !== B.WATER) return true;
      world.setBlock(h.x, h.y, h.z, B.AIR);
      if (inv.creative) { /* criativo: o balde não muda */ } else if (inv.slots[slot].count > 1) { inv.slots[slot].count--; inv.add(I.WATER_BUCKET, 1); } else inv.slots[slot] = { id: I.WATER_BUCKET, count: 1 };
      inv.changed(); hand.swing(); audio.splash(false);
      return true;
    }
    if (held === I.WATER_BUCKET) {
      if (!target) return true;
      const x = target.x + target.normal[0], y = target.y + target.normal[1], z = target.z + target.normal[2];
      const cur = world.getBlock(x, y, z);
      if (cur !== B.AIR && !BLOCKS[cur].liquid && !BLOCKS[cur].cross) return true;
      world.setBlock(x, y, z, B.WATER);
      if (!inv.creative) { inv.slots[slot] = { id: I.BUCKET, count: 1 }; inv.changed(); }
      hand.swing(); audio.splash(true);
      return true;
    }
    return false;
  }
  const INTERACTIVE = new Set([B.TABLE, B.FURNACE, B.FURNACE_LIT, B.CHEST, B.BED]);
  // baú gerado nas cavernas: na primeira vez que é aberto, ganha um tesouro
  const rndi = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function openChest(x, y, z) {
    const k = `${x},${y},${z}`;
    if (!containers.chests.has(k) && !world.isEdited(x, y, z)) {
      const c = containers.chest(x, y, z);
      const loot = [
        [I.BREAD, rndi(1, 3)], [I.IRON_INGOT, rndi(1, 4)], [I.COAL, rndi(2, 8)], [I.APPLE, rndi(1, 3)], [I.SEEDS, rndi(2, 6)],
        [B.TORCH, rndi(3, 8)], [I.COOKED_MEAT, rndi(1, 3)], [B.WOOL, rndi(1, 4)],
        ...(Math.random() < 0.35 ? [[I.CRYSTAL, rndi(1, 2)]] : []),
        ...(Math.random() < 0.2 ? [[I.LEATHER_ARMOR, 1]] : Math.random() < 0.1 ? [[I.IRON_ARMOR, 1]] : []),
        ...(Math.random() < 0.25 ? [[I.IRON_PICKAXE, 1]] : []),
      ].sort(() => Math.random() - 0.5).slice(0, rndi(4, 7));
      for (const [id, n] of loot) { let i; do { i = rndi(0, 26); } while (c.slots[i]); c.slots[i] = { id, count: n }; }
      quests.emit('treasure', 0);
      banner('💰 Você achou um baú de tesouro!', 3500);
      audio.craft();
    }
    openInventory('chest', containers.chest(x, y, z));
  }
  function equipArmor() {
    const id = heldId();
    const old = stats.armor;
    stats.armor = id;
    inv.slots[slot] = old ? { id: old, count: 1 } : null;
    inv.changed(); stats.save(); renderArmor();
    hand.swing(); audio.place('wool');
    quests.emit('equip', 0);
    banner(`🛡️ Vestiu: ${nameOf(id)} (protege ${Math.round(ITEMS[id].protect * 100)}% do dano)`, 3000);
  }
  let targetRemote = null;
  function pvpHit() {
    hand.swing(); audio.whoosh();
    net.send({ t: 'pvphit', to: targetRemote.id, dmg: attackDamage(heldId()) });
  }
  function attackMob() {
    hand.swing();
    audio.whoosh();
    const it = ITEMS[heldId()];
    const dmg = attackDamage(heldId());
    mobs.hit(targetMob, dmg, player.pos);
    stats.exhaust(0.1);
    if (it?.durability && inv.damage(slot)) { audio.toolBreak(); toast('Sua ferramenta quebrou!'); }
  }

  function act(button) {
    if (!target) return;
    if (button === 0) {
      if (inv.creative) breakTarget(true); // no modo criativo quebra na hora
    } else if (button === 2) {
      const { x: tx, y: ty, z: tz } = target;
      if (target.block === B.TABLE) { openInventory('table'); return; }
      if (target.block === B.FURNACE || target.block === B.FURNACE_LIT) { openInventory('furnace', containers.furnace(tx, ty, tz)); return; }
      if (target.block === B.CHEST) { openChest(tx, ty, tz); return; }
      if (target.block === B.BED) { useBed(tx, ty, tz); return; }
      const id = heldId();
      const up = target.normal[1] === 1;
      // enxada: grama/terra vira terra arada
      if (id === I.HOE) {
        if ((target.block === B.GRASS || target.block === B.DIRT) && !BLOCKS[world.getBlock(tx, ty + 1, tz)].solid) {
          if (BLOCKS[world.getBlock(tx, ty + 1, tz)].cross) world.setBlock(tx, ty + 1, tz, B.AIR);
          world.setBlock(tx, ty, tz, B.FARMLAND);
          hand.swing(); audio.place(soundOf(B.DIRT));
          if (inv.damage(slot)) { audio.toolBreak(); toast('Sua enxada quebrou!'); }
        }
        return;
      }
      // sementes: só na terra arada
      if (id === I.SEEDS) {
        if (target.block === B.FARMLAND && up && world.getBlock(tx, ty + 1, tz) === B.AIR) {
          world.setBlock(tx, ty + 1, tz, B.WHEAT0);
          inv.consume(slot); hand.swing(); audio.place(soundOf(B.TALL_GRASS));
        } else toast('Sementes vão na terra arada (use a enxada)');
        return;
      }
      if (!id || !isBlock(id)) return;
      const x = target.x + target.normal[0], y = target.y + target.normal[1], z = target.z + target.normal[2];
      const cur = world.getBlock(x, y, z);
      if (cur !== B.AIR && !BLOCKS[cur].liquid && !BLOCKS[cur].cross) return;
      if (BLOCKS[id].cross && !BLOCKS[world.getBlock(x, y - 1, z)].opaque) return; // planta precisa de chão
      if (player.intersectsBlock(x, y, z)) return;
      if (!inv.consume(slot)) return;
      hand.swing();
      world.setBlock(x, y, z, id);
      audio.place(soundOf(id));
      quests.emit('place', id);
      // placa: escrever o texto (virada para quem colocou)
      if (id === B.SIGN) {
        const rot = Math.round(player.yaw / (Math.PI / 4)) * (Math.PI / 4);
        askText('O que escrever na placa?', '').then((t) => containers.setSign(x, y, z, t || '', rot));
      }
    } else if (button === 1) {
      // botão do meio: pega o bloco mirado
      const id = target.block === B.FURNACE_LIT ? B.FURNACE : dropOf(target.block) ? target.block : null;
      if (!id) return;
      const i = inv.find(id);
      if (i >= 0 && i < 9) selectSlot(i);
      else if (inv.creative) { inv.slots[slot] = { id, count: 64 }; inv.changed(); selectSlot(slot); }
    }
  }

  // segurar o botão esquerdo: avança a quebra; mais rápido com a ferramenta certa
  function updateMining(dt) {
    const tool = heldId();
    if (mouseDown !== 0 || !target || inv.creative) { mine = null; }
    else {
      if (!mine || mine.x !== target.x || mine.y !== target.y || mine.z !== target.z || mine.block !== target.block || mine.tool !== tool) {
        mine = { x: target.x, y: target.y, z: target.z, block: target.block, tool, p: 0, hitT: 0, ...miningInfo(target.block, tool) };
      }
      mine.p += dt / mine.time;
      mine.hitT -= dt;
      if (mine.hitT <= 0) {
        mine.hitT = 0.26;
        hand.swing();
        audio.hit(soundOf(mine.block));
        if (!inv.creative) stats.exhaust(0.03);
        burst(mine.x, mine.y, mine.z, mine.block, 3);
      }
      if (mine.p >= 1) { breakTarget(mine.drops); mine = null; }
    }
    const show = !!mine && mine.p > 0.02;
    crack.visible = show;
    mineBar.style.display = show && mine.time > 0.6 ? 'block' : 'none';
    if (show) {
      crack.position.set((mine.x + 0.5) * S, (mine.y + 0.5) * S, (mine.z + 0.5) * S);
      crackMat.map = crackTex[Math.min(9, Math.floor(mine.p * 10))];
      mineFill.style.width = `${Math.min(100, mine.p * 100).toFixed(0)}%`;
      mineFill.style.background = mine.drops ? 'rgba(255,255,255,0.85)' : 'rgba(255,120,90,0.9)';
    }
  }
  // botão apertado (0 = quebrar/bater, 1 = copiar bloco, 2 = colocar/usar/comer): mouse ou botões de toque
  function press(button) {
    if (!player.locked || dead) return;
    if (targetRemote && button === 0) { pvpHit(); mouseDown = -1; return; }
    if (targetMob && button === 0) { attackMob(); mouseDown = 0; return; }
    // comida na mão + animal na mira: dar comida
    if (targetMob && button === 2 && likesFood(targetMob.type, heldId())) {
      if (mobs.feed(targetMob, heldId())) { inv.consume(slot); hand.swing(); audio.bite(); }
      mouseDown = -1; return;
    }
    if (button === 2 && ITEMS[heldId()]?.armor) { equipArmor(); mouseDown = -1; return; }
    if (button === 2 && useBucket()) { mouseDown = -1; return; }
    // comer: segurar o botão direito com comida na mão (se não estiver mirando uma mesa)
    if (button === 2 && FOOD[heldId()] && !inv.creative && stats.hunger < STAT_MAX && !INTERACTIVE.has(target?.block)) {
      eating = { t: 0, biteT: 0.3, slot }; mouseDown = 2; return;
    }
    if (!target && button === 0) { hand.swing(); audio.whoosh(); }
    mouseDown = button; repeatT = 0.3;
    act(button);
  }
  canvas.addEventListener('mousedown', (e) => { if (!IS_TOUCH) press(e.button); });
  document.addEventListener('mouseup', () => { mouseDown = -1; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('wheel', (e) => { if (player.locked) selectSlot(slot + Math.sign(e.deltaY)); });
  document.addEventListener('keydown', (e) => {
    if (chatOpen) return;
    if (askOpen) return;
    if (player.locked && (e.code === 'Enter' || e.code === 'Slash')) { e.preventDefault(); openChat(e.code === 'Slash' ? '/' : ''); return; }
    if (invUI.open) {
      if (e.code === 'KeyE') { e.preventDefault(); closeInventory(true); }
      else if (e.code === 'Escape') closeInventory(false);
      return;
    }
    if (!player.locked) return;
    if (e.code === 'KeyE') { e.preventDefault(); openInventory(); return; }
    if (e.code.startsWith('Digit')) { const n = +e.code.slice(5); if (n >= 1 && n <= 9) selectSlot(n - 1); }
    if (e.code === 'KeyT' && !net) env.time = (env.time + 0.05) % 1;
    if (e.code === 'KeyP' && !net) env.paused = !env.paused;
    if (e.code === 'F3') { e.preventDefault(); $('#debug').classList.toggle('show'); }
    if (e.code === 'KeyV') { view = (view + 1) % 3; toast(VIEW_NAMES[view]); applyView(); }
    if (e.code === 'KeyM') toast(['Mapa escondido', 'Mapa pequeno', 'Mapa grande'][minimap.toggle()]);
    if (e.code === 'KeyJ') quests.toggleList();
    if (e.code === 'KeyH') quests.toggleHidden();
    if (e.code === 'KeyG') emote('wave');
    if (e.code === 'KeyB') markHere();
    updateHud();
  });

  // ---------- Multijogador: jogadores, chat, sincronização ----------
  const remotes = new RemotePlayers(scene, hand);
  let chatOpen = false;
  const chatLog = $('#chat-log'), chatInput = $('#chat-input');
  function chatLine(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    chatLog.appendChild(d);
    while (chatLog.children.length > 8) chatLog.firstChild.remove();
    setTimeout(() => d.classList.add('old'), 10000);
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function openChat(prefill = '') {
    chatOpen = true;
    chatLog.classList.add('open');
    chatInput.style.display = 'block';
    chatInput.value = prefill;
    unlock();
    setTimeout(() => chatInput.focus(), 0);
  }
  // ---- comandos do chat (/ajuda) ----
  function emote(kind) {
    character.playEmote(kind);
    if (view === 0) { view = 1; applyView(); setTimeout(() => { if (view === 1) { view = 0; applyView(); } }, 3200); }
    if (net) net.send({ t: 'emote', k: kind });
  }
  function markHere() {
    const near = markers.near(player.pos);
    if (near) { removeMarker(near.name); return; }
    askText('Nome deste lugar (aparece no mapa)', '').then(addMarker);
  }
  const HELP = [
    '/ir Nome — vai até um amigo', '/acenar (ou G) · /dancar — gestos', '/marcar Nome — marca este lugar no mapa (ou B)',
    '/desmarcar Nome — apaga um marcador', '/tirar — tira a armadura', '/pvp — liga/desliga bater em outros jogadores',
  ];
  function command(text) {
    const [cmd, ...rest] = text.slice(1).trim().split(/\s+/);
    const arg = rest.join(' ');
    const c = cmd.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (c === 'ajuda' || c === 'help' || c === '?') { for (const h of HELP) chatLine(`<i>${esc(h)}</i>`); return; }
    if (c === 'acenar') { emote('wave'); return; }
    if (c === 'dancar') { emote('dance'); return; }
    if (c === 'marcar') { if (arg) addMarker(arg); else markHere(); return; }
    if (c === 'desmarcar') { if (!removeMarker(arg)) chatLine(`<i>Não achei o marcador "${esc(arg)}".</i>`); return; }
    if (c === 'tirar') {
      if (!stats.armor) { chatLine('<i>Você não está de armadura.</i>'); return; }
      drops.spawn(stats.armor, 1, player.pos.clone().add(new THREE.Vector3(0, 1, 0)), 1);
      stats.armor = 0; stats.save(); renderArmor(); return;
    }
    if (c === 'ir') {
      if (!net) { chatLine('<i>/ir funciona no multijogador.</i>'); return; }
      const r = remotes.byName(arg);
      if (!r) { chatLine(`<i>Ninguém chamado "${esc(arg)}" está online.</i>`); return; }
      const p = r[1].body.pos;
      player.pos.set(p.x + 1, p.y + 0.5, p.z); player.vel.set(0, 0, 0);
      chatLine(`<i>Você foi até ${esc(r[1].name)}.</i>`);
      return;
    }
    if (c === 'pvp') { if (!net) chatLine('<i>/pvp funciona no multijogador.</i>'); else net.send({ t: 'pvp' }); return; }
    chatLine(`<i>Comando desconhecido. Digite /ajuda.</i>`);
  }
  // ---- caixa de texto (placa, nome de marcador) ----
  let askOpen = false;
  function askText(title, value = '') {
    return new Promise((resolve) => {
      askOpen = true;
      const box = $('#ask'), input = $('#ask-input');
      $('#ask-title').textContent = title;
      input.value = value;
      box.classList.add('on');
      unlock();
      setTimeout(() => input.focus(), 30);
      const done = (v) => {
        askOpen = false;
        box.classList.remove('on');
        input.onkeydown = null; $('#ask-ok').onclick = null; $('#ask-cancel').onclick = null;
        resolve(v);
        lock();
      };
      input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(input.value.trim()); else if (e.key === 'Escape') done(null); };
      $('#ask-ok').onclick = () => done(input.value.trim());
      $('#ask-cancel').onclick = () => done(null);
    });
  }
  function closeChat(relock) {
    chatOpen = false;
    chatInput.value = ''; chatInput.style.display = 'none';
    chatLog.classList.remove('open');
    if (relock) lock(); else showMenu();
  }
  chatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      const t = chatInput.value.trim();
      if (t.startsWith('/')) command(t);
      else if (t && net) net.send({ t: 'chat', text: t });
      else if (t) chatLine(`<b>Você:</b> ${esc(t)}`);
      closeChat(true);
    }
    else if (e.key === 'Escape') closeChat(true);
  });
  const updateOnline = () => { $('#online').textContent = net ? `🟢 ${remotes.list.size + 1} online` : ''; };
  if (net) {
    for (const p of welcome.players) remotes.add(p.id, p.name, p.s, p.look);
    net.on('join', (m) => { remotes.add(m.id, m.name, null, m.look); chatLine(`<i>${esc(m.name)} entrou no jogo</i>`); updateOnline(); });
    net.on('leave', (m) => { const p = remotes.list.get(m.id); if (p) chatLine(`<i>${esc(p.name)} saiu</i>`); remotes.remove(m.id); updateOnline(); });
    net.on('pos', (m) => { if (!remotes.list.has(m.id)) remotes.add(m.id, '?'); remotes.state(m.id, m.s); });
    net.on('block', (m) => { remoteEdit = true; world.applyEdit(m.x, m.y, m.z, m.b); remoteEdit = false; });
    net.on('inv', applySharedInv);
    net.on('cont', (m) => containers.applyRemote(m.k, m.d));
    net.on('mobs', (m) => mobs.applySnapshot(m.l));
    net.on('mobhit', (m) => {
      const mob = mobs.list.find((o) => o.id === m.id);
      if (mob) mobs.hit(mob, m.dmg, { x: m.x, z: m.z }, m.from);
    });
    net.on('mobkill', (m) => mobs.dropsFor(m.type));
    net.on('host', (m) => {
      const was = isHost;
      isHost = m.id === net.id;
      containers.authority = isHost;
      mobs.setAuthority(isHost);
      if (isHost && !was) chatLine('<i>Agora você é o anfitrião (animais e fornalhas rodam no seu computador).</i>');
    });
    net.on('chat', (m) => { chatLine(`<b>${esc(m.name)}:</b> ${esc(m.text)}`); audio.click(); });
    net.on('look', (m) => remotes.setLook(m.id, m.look));
    net.on('emote', (m) => remotes.emote(m.id, m.k));
    net.on('weather', (m) => weather.set(m.w));
    net.on('hurt', (m) => damagePlayer(m.dmg, m.why, { x: m.x, z: m.z }));
    net.on('pvp', (m) => { pvp = !!m.on; chatLine(`<i>${esc(m.by || '')} ${pvp ? 'ligou' : 'desligou'} o PvP (bater em outros jogadores).</i>`); });
    net.on('pvphit', (m) => { const p = remotes.list.get(m.from); damagePlayer(m.dmg, `Atingido por ${p ? p.name : 'outro jogador'}.`, p ? p.body.pos : null); });
    net.on('mobfeed', (m) => { const mob = mobs.list.find((o) => o.id === m.id); if (mob) mobs.feed(mob, m.item); });
    net.on('marker', (m) => { if (m.op === 'add') markers.add(m.m); else markers.remove(m.name); });
    net.on('sleepers', (m) => { if (sleeping) chatLine(`<i>Dormindo: ${m.n}/${m.total}</i>`); });
    net.on('wake', () => wake(true));
    net.on('time', (m) => { env.time = m.time; });
    net.on('close', () => { chatLine('<i style="color:#f88">Desconectado do servidor.</i>'); $('#online').textContent = '🔴 desconectado'; });
    chatLine(`<i>Conectado como ${esc(net.name)}. Enter: conversar.</i>`);
    updateOnline();
  }
  let netT = 0, pdataT = 0;
  // salva inventário, vida, fome e posição no servidor
  const sendPlayerData = () => {
    if (!net) return;
    const r = (v) => Math.round(v * 100) / 100;
    net.send({ t: 'pdata', d: { inv: { creative: inv.creative }, stats: stats.data(), pos: [r(player.pos.x), r(player.pos.y), r(player.pos.z)], yaw: r(player.yaw) } });
  };
  window.addEventListener('pagehide', sendPlayerData);
  // grava o mundo na hora quando o app vai para o fundo (tablet) ou a página fecha
  const flushSaves = () => world.saveNow();
  window.addEventListener('pagehide', flushSaves);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaves(); });
  function updateNet(dt) {
    if (!net) return;
    remotes.update(dt);
    syncInv();
    // a cada 3 s de tempo real
    const now = performance.now();
    if (now - pdataT > 3000) { pdataT = now; sendPlayerData(); }
    netT -= dt;
    if (netT > 0) return;
    netT = 0.08;
    const p = player.pos, r = (v) => Math.round(v * 100) / 100;
    net.send({ t: 'pos', s: [r(p.x), r(p.y), r(p.z), r(player.yaw), r(player.pitch), heldId() || 0, (player.flying ? 1 : 0) | (player.inWater ? 2 : 0), hand.swings || 0, stats.health, stats.armor || 0] });
  }

  // ---------- Toque (tablet/celular) ----------
  if (IS_TOUCH) {
    touch = new TouchControls(player, {
      canvas,
      press, release: () => { mouseDown = -1; },
      inventory: () => openInventory(),
      menu: () => unlock(),
      view: () => { view = (view + 1) % 3; toast(VIEW_NAMES[view]); applyView(); },
      chat: () => openChat(),
    });
    // tocar na barra rápida escolhe o bloco
    barCells.forEach((el, i) => el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); selectSlot(i); }));
    $('#inv-close').addEventListener('click', () => closeInventory(true));
  }

  function applyView() {
    handPass.enabled = settings.hand && view === 0 && started;
    $('#crosshair').style.display = view === 2 ? 'none' : 'block';
  }

  function updateHud() {
    $('#mode').textContent = player.flying ? 'Voando (F)' : '';
  }

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    hand.resize(w / h);
  });

  applySettings();

  // ---------- Loop ----------
  const minimap = new Minimap(world, $('#minimap'));
  const clock = new THREE.Clock();
  let titleT = 0, depthDone = false;
  const underwaterColor = new THREE.Color(0x0d3a4a);
  let fpsAcc = 0, fpsN = 0, fps = 0;
  let sunCheckT = 0, handLit = 1;
  let lastStep = 0, swimT = 0;
  const groundMat = () => soundOf(world.getBlock(
    Math.floor(player.pos.x / S), Math.floor((player.pos.y - 0.05) / S), Math.floor(player.pos.z / S)));
  function updateSounds(dt, was) {
    const hs = Math.hypot(player.vel.x, player.vel.z);
    if (player.onGround && hs > 0.8) {
      const ph = Math.floor(player.bob / Math.PI);
      if (ph !== lastStep) { lastStep = ph; audio.step(groundMat(), hs > 5.5 ? 1.15 : 0.85); }
    }
    if (!was.ground && player.onGround && was.vy < -4) audio.land(groundMat(), (-was.vy - 4) / 10);
    // dano de queda: a partir de ~3,5 m
    if (!was.ground && player.onGround && was.vy < -14 && !player.flying && !player.inWater) {
      const h = (was.vy * was.vy) / 56;
      damagePlayer(Math.round((h - 3.2) * 1.4), 'Caiu de muito alto.');
    }
    if (was.ground && !player.onGround && player.vel.y > 4 && !player.inWater) {
      audio.jump(groundMat());
      if (!inv.creative) stats.exhaust(hs > 5.5 ? 0.25 : 0.06);
    }
    if (!was.water && player.inWater && !player.flying) audio.splash(was.vy < -8);
    if (player.inWater && !player.onGround && (hs > 1 || player.keys.has('Space'))) {
      swimT -= dt;
      if (swimT <= 0) { swimT = 0.75; audio.step('water', 0.5); }
    }
    audio.setUnderwater(player.headInWater);
    audio.updateAmbience(dt, { day: env.uniforms.uDay.value, altitude: player.pos.y, underwater: player.headInWater });
  }
  const airEl = $('#air');
  for (let i = 0; i < 10; i++) airEl.appendChild(document.createElement('i'));
  function updateAir(dt) {
    if (player.headInWater && !inv.creative && !dead) {
      air = Math.max(0, air - dt);
      if (air <= 0) { drownT -= dt; if (drownT <= 0) { drownT = 1; damagePlayer(2, 'Ficou sem ar embaixo d\'água.'); } }
    } else { air = Math.min(10, air + dt * 4); drownT = 0; }
    airEl.style.display = air < 9.99 ? 'flex' : 'none';
    [...airEl.children].forEach((b, i) => b.classList.toggle('pop', i >= Math.ceil(air)));
  }
  function updateSurvival(dt) {
    player.canSprint = inv.creative || stats.hunger > 6;
    updateAir(dt);
    if (sleeping && (player.keys.size || (player.touchMove && (player.touchMove.x || player.touchMove.y)))) wake(false);
    if (inv.creative || !player.locked) { eating = null; return; }
    const hs = Math.hypot(player.vel.x, player.vel.z);
    if ((player.onGround || player.inWater) && !player.flying) stats.exhaust(hs * dt * (hs > 5.5 ? 0.1 : 0.012));
    if (stats.update(dt) === 'hurt') hurtFx();
    // comendo
    if (eating) {
      const id = heldId();
      if (mouseDown !== 2 || slot !== eating.slot || !FOOD[id]) { eating = null; return; }
      eating.t += dt; eating.biteT -= dt;
      if (eating.biteT <= 0) { eating.biteT = 0.27; audio.bite(); }
      if (eating.t >= 1.6) {
        if (stats.eat(id)) { inv.consume(slot); audio.gulp(); quests.emit('eat', id); }
        eating = FOOD[heldId()] && stats.hunger < STAT_MAX ? { t: 0, biteT: 0.4, slot } : null;
      }
    }
  }

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    shared.time.value += dt;

    const was = { ground: player.onGround, vy: player.vel.y, water: player.inWater };
    player.update(dt);
    updateSounds(dt, was);
    world.update(player.pos.x / S, player.pos.z / S, 5);
    env.update(dt, player.pos, camera);
    updateParticles(dt);

    // efeito subaquático
    if (player.headInWater) {
      scene.fog.color.copy(underwaterColor).multiplyScalar(0.3 + 0.7 * env.hemi.intensity / 0.7);
      scene.fog.near = 0.5; scene.fog.far = 22;
    } else {
      env.setRenderDistance(settings.rd * CS * S);
    }

    mobs.update(dt, player, net ? [...remotes.list].filter(([, p]) => p.target).map(([id, p]) => ({ pos: p.body.pos, id })) : []);

    // mira (sempre a partir dos olhos, mesmo com a câmera atrás)
    const eye = camera.position.clone();
    const look = player.lookDir();
    const eyeB = eye.clone().divideScalar(S);
    target = player.locked ? world.raycast(eyeB, look, 5 / S) : null;
    aim = { eyeB, look };
    const mh = player.locked ? mobs.raycast(eye, look, 4.5) : null;
    targetMob = mh && (!target || mh.dist < target.dist * S) ? mh.mob : null;
    if (targetMob) target = null;
    // PvP ligado: mirar num jogador
    const rh = net && pvp && player.locked ? remotes.raycast(eye, look, 4) : null;
    targetRemote = rh && (!target || rh.dist < target.dist * S) && (!mh || rh.dist < mh.dist) ? rh : null;
    if (targetRemote) { target = null; targetMob = null; }

    // terceira pessoa: afasta a câmera sem atravessar blocos
    if (view > 0) {
      // de frente: espelha a inclinação (olhando para baixo, a câmera sobe)
      const back = view === 1 ? look.clone().negate() : new THREE.Vector3(look.x, -look.y, look.z);
      const hit = world.raycast(eyeB, back, 4 / S, true);
      const d = hit ? Math.max(0.3, hit.dist * S - 0.25) : 4;
      camera.position.addScaledVector(back, d);
      if (view === 2) camera.lookAt(eye);
      camera.updateMatrixWorld();
    }
    if (!started) {
      titleT += dt * 0.05;
      const c = new THREE.Vector3((spawn[0] + 0.5) * S, (world.heightAt(spawn[0], spawn[1]) + 1) * S, (spawn[1] + 0.5) * S);
      camera.position.set(c.x + Math.cos(titleT) * 26, c.y + 14, c.z + Math.sin(titleT) * 26);
      camera.lookAt(c.x, c.y + 2, c.z);
      camera.updateMatrixWorld();
    }
    character.update(dt, player, view > 0 && started, hand.swingT < 1 ? hand.swingT : 0);
    if (target) { hl.visible = true; hl.position.set((target.x + 0.5) * S, (target.y + 0.5) * S, (target.z + 0.5) * S); }
    else hl.visible = false;

    updateMining(dt);
    containers.update(dt);
    physics.update(dt);
    updateNet(dt);
    minimap.update(dt, player, net ? [...remotes.list.values()].filter((p) => p.target).map((p) => ({ name: p.name, pos: p.body.pos })) : [], markers.list);
    drops.update(dt, player);
    farming.update(dt, isHost, (x, y, z) => dropAt(x, y, z, I.SEEDS));
    weather.update(dt, camera.position, world.biomeAt(Math.floor(player.pos.x / S), Math.floor(player.pos.z / S)));
    music.update(dt, 1 - env.uniforms.uDay.value, player.headInWater || !started);
    markers.update(camera.position);
    trackGains(dt);
    if (player.pos.y < SEA * S - 15 && player.locked) { if (!depthDone) { depthDone = true; quests.emit('depth', 0); } }
    invUI.tick();
    updateLights(dt);
    updateSurvival(dt);
    if (touch) { touch.update(); updateHud(); }
    if ((mouseDown === 2 && !eating) || (mouseDown === 0 && inv.creative)) {
      repeatT -= dt;
      if (repeatT <= 0) { act(mouseDown); repeatT = 0.22; }
    }

    sunCheckT -= dt;
    if (sunCheckT <= 0) {
      sunCheckT = 0.15;
      const ld = env.sun.position.clone().sub(env.sun.target.position).normalize();
      handLit = player.headInWater ? 0.4 : sunVisible(world, S, eye, ld);
    }
    hand.update(dt, {
      camQuat: camera.quaternion, env, scene,
      speed: player.onGround ? Math.hypot(player.vel.x, player.vel.z) : 0, bob: player.bob, lit: handLit, eating: !!eating,
    });
    composer.render();

    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0;
      const h = Math.floor(env.time * 24), m = Math.floor((env.time * 24 - h) * 60);
      $('#debug').textContent =
        `${fps} FPS  ·  XYZ ${player.pos.x.toFixed(1)} ${player.pos.y.toFixed(1)} ${player.pos.z.toFixed(1)} m  ·  bloco ${S * 100} cm  ·  ` +
        `chunks ${world.chunks.size}  ·  ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      $('#clock').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  frame();
  window.__game = { world, player, env, renderer, camera, scene, bloom, settings, applySettings, hand, inv, invUI, audio, mobs, minimap, character, stats, containers, physics, net, remotes, sendPlayerData, drops, weather, music, quests, markers, farming, signs, damagePlayer, get dead() { return dead; }, setView: (v) => { view = v; applyView(); }, get target() { return target; }, get mine() { return mine; } };
}

// aparência do personagem (menu "Seu personagem")
function loadLook() {
  try { return normLook(JSON.parse(localStorage.getItem('voxel-realista-look') || 'null')); } catch { return normLook(null); }
}

// aviso no alto da tela (falha ao salvar etc.)
function saveWarning(text, ms = 9000) {
  const el = document.querySelector('#save-warn');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(saveWarning.t);
  saveWarning.t = setTimeout(() => el.classList.remove('on'), ms);
}

// ---------- Painel "Seu mundo": cópia de segurança em arquivo ----------
const LAST_BACKUP = 'voxel-realista-lastbackup';
function setupBackupPanel(world) {
  const $ = (s) => document.querySelector(s);
  const status = $('#bk-status');
  const fmtSize = (n) => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const refresh = () => {
    let last = 0;
    try { last = +localStorage.getItem(LAST_BACKUP) || 0; } catch { /* */ }
    const days = last ? Math.floor((Date.now() - last) / 864e5) : -1;
    const when = days < 0 ? 'nenhuma cópia feita ainda' : days === 0 ? 'última cópia: hoje' : days === 1 ? 'última cópia: ontem' : `última cópia: há ${days} dias`;
    status.textContent = when + (store.persisted ? ' · protegido contra limpeza automática' : '');
    status.classList.toggle('old', days < 0 || days >= 7);
  };
  const markDone = () => { try { localStorage.setItem(LAST_BACKUP, String(Date.now())); } catch { /* */ } refresh(); };
  refresh();

  $('#bk-save').addEventListener('click', async () => {
    world.saveNow();
    try {
      const size = await downloadBackup();
      markDone();
      saveWarning(`💾 Cópia salva (${fmtSize(size)}) na pasta Downloads.`, 5000);
    } catch (e) { saveWarning('⚠️ Não deu para salvar a cópia: ' + e.message); }
  });

  // tablet/celular: mandar a cópia direto para o Drive, WhatsApp, e-mail…
  const shareBtn = $('#bk-share');
  const probe = typeof File !== 'undefined' && new File(['x'], 'x.biacraft', { type: 'application/octet-stream' });
  if (probe && navigator.canShare && navigator.canShare({ files: [probe] })) {
    shareBtn.style.display = '';
    shareBtn.addEventListener('click', async () => {
      world.saveNow();
      try {
        const blob = await exportBlob();
        const file = new File([blob], backupFileName(), { type: 'application/octet-stream' });
        await navigator.share({ files: [file], title: 'Cópia do mundo da Bia' });
        markDone();
      } catch (e) { if (e.name !== 'AbortError') saveWarning('⚠️ Não deu para enviar: ' + e.message); }
    });
  }

  const input = $('#bk-file');
  $('#bk-load').addEventListener('click', () => { input.value = ''; input.click(); });
  input.addEventListener('change', async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      const obj = await readBackup(f);
      const d = new Date(obj.date);
      const when = isNaN(d) ? '' : ` de ${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      if (!confirm(`Carregar a cópia${when}?\n\nO mundo que está neste aparelho agora será trocado por essa cópia.`)) return;
      await restoreBackup(obj);
      markDone(); // o que está no aparelho agora é igual a uma cópia guardada
      location.reload();
    } catch (e) { saveWarning('⚠️ ' + e.message); }
  });
}

// texturas de rachadura em estágios (cada estágio acrescenta mais trincas ao anterior)
function makeCrackTextures(stages) {
  const N = 128;
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const segs = [];
  const roots = [[0.5, 0.5], [0.3, 0.35], [0.7, 0.62], [0.42, 0.75], [0.68, 0.3]];
  const queue = roots.map(([x, y], i) => ({ x: x * N, y: y * N, a: rand() * Math.PI * 2, d: 0, order: i * 3 }));
  while (queue.length && segs.length < 260) {
    queue.sort((p, q) => p.order - q.order);
    const c = queue.shift();
    const len = 5 + rand() * 7;
    const a = c.a + (rand() - 0.5) * 0.9;
    const nx = c.x + Math.cos(a) * len, ny = c.y + Math.sin(a) * len;
    segs.push({ x0: c.x, y0: c.y, x1: nx, y1: ny, w: Math.max(0.8, 2.6 - c.d * 0.25), order: c.order });
    if (c.d < 9) queue.push({ x: nx, y: ny, a, d: c.d + 1, order: c.order + 1 + rand() * 2 });
    if (rand() < 0.35 && c.d < 7) queue.push({ x: nx, y: ny, a: a + (rand() < 0.5 ? 1 : -1) * (0.6 + rand()), d: c.d + 2, order: c.order + 2 + rand() * 3 });
  }
  segs.sort((p, q) => p.order - q.order);
  const out = [];
  for (let s = 0; s < stages; s++) {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d');
    ctx.lineCap = 'round';
    const n = Math.round(segs.length * ((s + 1) / stages) ** 1.3);
    for (const pass of [0, 1]) {
      for (let i = 0; i < n; i++) {
        const g = segs[i];
        ctx.beginPath();
        if (pass === 0) { ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = g.w + 1.2; ctx.moveTo(g.x0 + 0.8, g.y0 + 0.8); ctx.lineTo(g.x1 + 0.8, g.y1 + 0.8); }
        else { ctx.strokeStyle = 'rgba(8,6,4,0.82)'; ctx.lineWidth = g.w; ctx.moveTo(g.x0, g.y0); ctx.lineTo(g.x1, g.y1); }
        ctx.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    out.push(t);
  }
  return out;
}

// jogo instalável e offline: só na versão compilada e em endereço seguro (https ou localhost)
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('service worker', e)));
}

main().catch((e) => {
  console.error(e);
  setStatus('Erro: ' + e.message);
});
