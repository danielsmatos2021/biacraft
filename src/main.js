import { userLS } from './userspace.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createMaterials, shared } from './materials.js';
import { World, CS, CH, SEA } from './world.js';
import { Environment } from './sky.js';
import { Player } from './player.js';
import { B, BLOCKS, bedId, doorId, paintedId, colorName, colorHex } from './blocks.js';
import { footprint, furnitureReach, rotFromYaw, FWD } from './shapes.js';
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
import { S, SCALE_OPTIONS, setScale, WORLD_TYPES, fillWorldTypes, WORLD_TYPE, setWorldType, SAVE_SUFFIX, WORLD_SEED, WORLD, listWorlds, saveWorlds, createWorld, openWorld, currentWorldId, isMainWorld, SITE_URL } from './config.js';
import { ItemDrops } from './drops.js';
import { Weather } from './weather.js';
import { Music } from './music.js';
import { Farming } from './farming.js';
import { Signs, Markers } from './signs.js';
import { Quests } from './quests.js';
import { Hand, sunVisible } from './hand.js';
import { Mobs, likesFood } from './mobs.js';
import { Arrows } from './arrows.js';
import { Vehicles } from './vehicles.js';
import { Character, normLook, LOOK_OPTIONS } from './character.js';
import { Stats, FOOD, MAX as STAT_MAX } from './stats.js';
import { IS_TOUCH, TouchControls } from './touch.js';
import { account } from './account.js';
import { realMap, REAL_TYPES, cityName } from './realmap.js';
import { store, downloadBackup, exportBlob, backupFileName, readBackup, restoreBackup, hasLocalWorld } from './storage.js';

const $ = (s) => document.querySelector(s);
const loading = $('#loading');
const setStatus = (t) => { $('#loading-text').textContent = t; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function main() {
  if (IS_TOUCH) document.body.classList.add('touch');
  // conta: cadastro/login, teste grátis e pagamento (antes de carregar o mundo)
  setStatus('Entrando na sua conta…');
  await account.ensure();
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
    try { userLS.setItem('voxel-realista-look', JSON.stringify(normLook(JSON.parse(params.get('look'))))); } catch { /* */ }
  }
  // para onde voltar ao sair do multijogador (só o próprio site publicado)
  const backUrl = (params.get('back') || '').startsWith(SITE_URL) ? params.get('back') : location.pathname;
  let net = null, welcome = null;
  if (params.get('server')) {
    setStatus('Conectando ao servidor…');
    net = new Net(params.get('server'), params.get('name') || 'Jogador');
    net.look = loadLook();
    net.token = account.token;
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
      userLS.setItem('voxel-realista-scale', String(welcome.scale));
      userLS.setItem('voxel-realista-worldtype', welcome.type);
      location.reload();
      return;
    }
  }
  // mundo com relevo real: carrega o mapa antes de gerar o terreno
  if (REAL_TYPES.has(WORLD_TYPE)) {
    setStatus('Carregando o mapa ' + (WORLD_TYPE === 'rio' ? 'do ' : 'de ') + cityName(WORLD_TYPE) + '…');
    await realMap.load(WORLD_TYPE);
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
  try { Object.assign(settings, JSON.parse(userLS.getItem(SETTINGS_KEY) || '{}')); } catch { /* */ }
  const applySettings = () => {
    world.renderDistance = settings.rd;
    env.setRenderDistance(settings.rd * CS * S);
    handPass.enabled = settings.hand && (typeof view === 'undefined' || view === 0) && started;
    bloom.enabled = settings.bloom;
    renderer.shadowMap.enabled = settings.shadows;
    env.sun.castShadow = settings.shadows;
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    try { userLS.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* */ }
    updateHud();
  };

  const player = new Player(camera, world, renderer.domElement);

  // encontra terra firme perto da origem
  let spawn = [8, 8];
  // Rio: nasce na praia de Copacabana (o ponto 0,0 do mapa)
  if (realMap.ready) spawn = [0, 0];
  else outer: for (let r = 0; r < 400 / S; r += 4) {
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
        const bd = BLOCKS[world.getBlock(x, y, z)];
        const v = new THREE.Vector3((x + 0.5) * S, (y + (bd.hang ? 0.3 : 0.7)) * S, (z + 0.5) * S);
        return { v, d: v.distanceToSquared(p), torch: !!bd.torch };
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
  // flechas do arco e da besta
  const arrows = new Arrows(scene, world, mobs);
  arrows.onMob = (mob, dmg, from) => mobs.hit(mob, dmg, from);
  arrows.onStuck = (pos) => { if (Math.random() < 0.8) drops.spawn(I.ARROW, 1, pos); };
  // flecha no alvo: pontos pela distância até o centro da face atingida
  let targetScore = 0;
  arrows.onHitBlock = (x, y, z, b, pos, dir) => {
    if (b !== B.TARGET) return;
    const l = [pos.x / S - x, pos.y / S - y, pos.z / S - z];
    const ax = [Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z)];
    const n = ax.indexOf(Math.max(...ax));
    const [u, v] = [0, 1, 2].filter((i) => i !== n).map((i) => l[i]);
    const r = Math.hypot(u - 0.5, v - 0.5);
    const pts = r < 0.1 ? 10 : r < 0.2 ? 5 : r < 0.32 ? 3 : 1;
    targetScore += pts;
    toast(pts === 10 ? `🎯 NA MOSCA! +10  (total ${targetScore})` : `🎯 +${pts}  (total ${targetScore})`);
    audio.pickup();
  };
  let shootT = 0;
  // itens dos bichos caem no chão (morto por outro jogador: aparecem perto de você)
  // bichos de estimação: salvos por mundo (no multijogador, só o anfitrião tem os seus)
  const PETS_KEY = 'voxel-realista-pets-' + WORLD_SEED + SAVE_SUFFIX;
  const savePets = () => { if (!net || mobs.authority) store.set(PETS_KEY, JSON.stringify(mobs.petsData())); };
  try { if (!net) mobs.loadPets(JSON.parse(store.get(PETS_KEY) || '[]')); } catch { /* */ }
  mobs.onPetsChanged = savePets;
  setInterval(savePets, 5000);
  // barcos e carrinhos (salvos por mundo; no multijogador só aparecem para quem colocou)
  const vehicles = new Vehicles(scene, world);
  const VEH_KEY = 'voxel-realista-vehicles-' + WORLD_SEED + SAVE_SUFFIX;
  const saveVehicles = () => { if (!net) store.set(VEH_KEY, JSON.stringify(vehicles.data())); };
  try { if (!net) vehicles.load(JSON.parse(store.get(VEH_KEY) || '[]')); } catch { /* */ }
  vehicles.onChange = saveVehicles;
  setInterval(saveVehicles, 5000);
  player.rideSeat = (v) => vehicles.seat(v);
  // descer: procura chão firme do lado; se não achar, fica em cima do veículo
  player.onDismount = (v) => {
    const sideX = Math.cos(v.yaw), sideZ = -Math.sin(v.yaw);
    for (const [ox, oz] of [[sideX, sideZ], [-sideX, -sideZ], [-Math.sin(v.yaw), -Math.cos(v.yaw)], [Math.sin(v.yaw), Math.cos(v.yaw)]]) {
      for (const dy of [0.5, 0, 1, -0.5]) {
        const x = v.pos.x + ox * 1.1, z = v.pos.z + oz * 1.1, y = Math.floor((v.pos.y + dy) / S) * S;
        const p = new THREE.Vector3(x, y + 0.01, z);
        if (world.isSolid(x / S, (y - S * 0.5) / S, z / S) && !player.collides(p)) { player.pos.copy(p); return; }
      }
    }
    player.pos.set(v.pos.x, v.pos.y + 0.9, v.pos.z);
  };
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
  else { try { markers.setAll(JSON.parse(userLS.getItem(MARK_KEY) || '[]')); } catch { /* */ } }
  // Rio: na primeira vez, já vem com os pontos conhecidos marcados no mapa
  if (realMap.ready && !net && !userLS.getItem(MARK_KEY)) {
    for (const p of realMap.places) markers.add({ name: p.name, x: +p.x.toFixed(1), y: +((world.heightAt(Math.floor(p.x / S), Math.floor(p.z / S)) + 2) * S).toFixed(1), z: +p.z.toFixed(1) });
    try { userLS.setItem(MARK_KEY, JSON.stringify(markers.data())); } catch { /* */ }
  }
  const saveMarkers = () => { if (!net) try { userLS.setItem(MARK_KEY, JSON.stringify(markers.data())); } catch { /* */ } };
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
      const under = world.getBlock(Math.floor(x / S), Math.floor((y - 0.1) / S) - 1, Math.floor(z / S));
      if (BLOCKS[under].bed || under === B.PART || !world.getChunk(Math.floor(x / S / CS), Math.floor(z / S / CS))) return new THREE.Vector3(x, y, z);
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
    // teste grátis acabou: mostra o pagamento em vez de voltar ao jogo
    if (!account.canPlay()) { account.expire(); return; }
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
  // tempo de teste acabou no meio do jogo: solta o mouse e volta ao menu (a tela de pagamento fica por cima)
  account.onPause(() => { if (invUI.open) invUI.hide(); unlock(); showMenu(); });
  document.addEventListener('pointerlockchange', () => onLockChange(document.pointerLockElement === canvas));
  function onLockChange(locked) {
    if (locked && (askOpen || dead)) return;
    if (locked) {
      if (!started) { started = true; applyView(); account.setStarted(); }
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
  try { $('#mp-name').value = userLS.getItem('voxel-realista-name') || ''; } catch { /* */ }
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
    try { userLS.setItem('voxel-realista-name', name); userLS.setItem('voxel-realista-host', hostPort); } catch { /* */ }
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
  try { $('#mp-ip').value = openedFromHost ? location.hostname : (userLS.getItem('voxel-realista-host') || '').replace(/:8787$/, ''); } catch { /* */ }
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
  fillWorldTypes(wtSel);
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
  fillWorldTypes(nwType);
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
    try { userLS.setItem('voxel-realista-look', JSON.stringify(look)); } catch { /* */ }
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
    // móvel: some com todas as partes; porta e escada de mão: somem inteiras (vale 1 item)
    if (BLOCKS[block].shape === 'furniture') setCells(footprint(block).slice(1).map(([dx, dy, dz]) => [x + dx, y + dy, z + dz]).filter(([a, b, c]) => world.getBlock(a, b, c) === B.PART).map((p) => [...p, B.AIR]));
    if (BLOCKS[block].shape === 'door' || BLOCKS[block].shape === 'gate' || BLOCKS[block].ladder) setCells(connected(x, y, z, BLOCKS[block].base).map((p) => [...p, B.AIR]));
    // cerca/muro: some a coluna inteira (só para cima e para baixo)
    if (BLOCKS[block].shape === 'fence') {
      const col = [];
      for (const dy of [1, -1]) for (let k = 1; k < 8 && world.getBlock(x, y + dy * k, z) === block; k++) col.push([x, y + dy * k, z, B.AIR]);
      setCells(col);
    }
    // tochas presas neste bloco (embaixo dele no teto, ao lado na parede) caem junto
    for (const [dx, dy, dz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
      const nb = world.getBlock(x + dx, y + dy, z + dz), d = BLOCKS[nb];
      if (!d.torch) continue;
      const held = dy === -1 ? d.hang : d.wall !== undefined && FWD[d.wall][0] === -dx && FWD[d.wall][1] === -dz;
      if (!held) continue;
      world.setBlock(x + dx, y + dy, z + dz, B.AIR);
      if (!inv.creative) dropAt(x + dx, y + dy, z + dz, B.TORCH);
    }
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
      if (!h || h.block !== B.WATER) {
        // chovendo, ao ar livre e mirando o céu: o balde enche com a água da chuva
        const cp = camera.position;
        if (!h && !target && weather.raining && weather.ceiling(cp.x, cp.z, cp.y) <= cp.y) {
          if (!inv.creative) { if (inv.slots[slot].count > 1) { inv.slots[slot].count--; inv.add(I.WATER_BUCKET, 1); } else inv.slots[slot] = { id: I.WATER_BUCKET, count: 1 }; inv.changed(); }
          hand.swing(); audio.splash(false); toast('🌧️ O balde encheu com a água da chuva!');
        }
        return true;
      }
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
  const INTERACTIVE = new Set([B.TABLE, B.FURNACE, B.FURNACE_LIT, B.CHEST, B.BED, B.NOTE]);
  const isInteractive = (b) => INTERACTIVE.has(b) || !!BLOCKS[b].bed || !!BLOCKS[b].seat || BLOCKS[b].shape === 'door' || BLOCKS[b].shape === 'gate';

  // ---------- casa e móveis ----------
  // várias células de uma vez (a malha refaz no próximo quadro; cada uma vai para o servidor)
  function setCells(list) {
    for (const [x, y, z, b] of list) {
      world.setBlock(x, y, z, b, false);
      if (net) net.send({ t: 'block', x, y, z, b });
    }
  }
  const freeCell = (x, y, z) => {
    if (y < 0 || y >= CH) return false;
    const b = world.getBlock(x, y, z);
    return (b === B.AIR || BLOCKS[b].liquid || BLOCKS[b].cross) && !player.intersectsBlock(x, y, z);
  };
  // girar (R / botão 🔄): gira a peça para onde se olha; sem peça na mira, gira as próximas que forem colocadas
  let rotExtra = 0;
  function rotateObject() {
    const d = target && BLOCKS[target.block];
    if (d && d.shape && rotateTarget(target.x, target.y, target.z, target.block, d)) return;
    rotExtra = (rotExtra + 1) % 4;
    toast(rotExtra ? `🔄 Próximas peças giradas ${rotExtra * 90}°` : '🔄 Próximas peças viradas para você');
  }
  function rotateTarget(x, y, z, block, d) {
    let ok = true;
    if (d.shape === 'stairs') setCells([[x, y, z, d.base + ((d.rot + 1) % 4)]]);
    else if (d.shape === 'panel' || d.shape === 'window') setCells([[x, y, z, d.base + (d.axis ^ 1)]]);
    else if (d.shape === 'furniture' && d.model !== 'table') {
      // tira as partes velhas e procura a próxima direção em que o móvel cabe (girando em volta da âncora)
      const old = footprint(block).slice(1).map(([dx, dy, dz]) => [x + dx, y + dy, z + dz]).filter((c) => world.getBlock(...c) === B.PART);
      const own = new Set(old.map((c) => c.join(',')));
      ok = false;
      for (let k = 1; k < 4 && !ok; k++) {
        const r = (d.rot + k) % 4, fid = d.bed ? bedId(r) : d.base + r;
        const cells = footprint(fid).slice(1).map(([dx, dy, dz]) => [x + dx, y + dy, z + dz]);
        if (!cells.every((c) => own.has(c.join(',')) || freeCell(...c))) continue;
        const keep = new Set(cells.map((c) => c.join(',')));
        setCells([...old.filter((c) => !keep.has(c.join(','))).map((c) => [...c, B.AIR]), [x, y, z, fid], ...cells.map((c) => [...c, B.PART])]);
        ok = true;
      }
      if (!ok) { toast('Sem espaço para girar aqui'); return true; }
    } else return false; // cercas, pilares, lajes, portas…: não têm o que girar
    if (ok) { hand.swing(); audio.place(soundOf(block)); }
    return true;
  }
  // células [x, y, z, id] que a peça vai ocupar (a primeira é onde se clicou), ou null se não couber
  function shapedCells(id, x, y, z) {
    const d = BLOCKS[id];
    let r = (rotFromYaw(player.yaw) + rotExtra) % 4;
    if (d.shape === 'slab' || d.shape === 'carpet') return [[x, y, z, id]];
    if (d.shape === 'stairs') return [[x, y, z, id + r]];
    if (d.shape === 'ladder') {
      // encostada na parede clicada (a parede fica na frente dela)
      const n = target?.normal || [0, 1, 0];
      if (n[1] === 0) r = FWD.findIndex(([fx, fz]) => fx === -n[0] && fz === -n[2]);
      const [fx, fz] = FWD[r];
      if (!BLOCKS[world.getBlock(x + fx, y, z + fz)].solid) return null;
      const out = [[x, y, z, id + r]];
      // sobe pela parede até 3 m
      for (let k = 1; k < Math.max(1, Math.round(3 / S)); k++) {
        if (!freeCell(x, y + k, z) || !BLOCKS[world.getBlock(x + fx, y + k, z + fz)].solid) break;
        out.push([x, y + k, z, id + r]);
      }
      return out;
    }
    if (d.shape === 'window') return [[x, y, z, B.WINDOW + (r % 2)]];
    if (d.shape === 'panel') {
      // clicou numa parede: o painel fica paralelo a ela (e encosta); no chão/teto: atravessado na frente de quem coloca
      const n = target && target.normal;
      const axis = n && n[2] ? 0 : n && n[0] ? 1 : r % 2;
      return [[x, y, z, d.base + axis]];
    }
    if (d.shape === 'fence') {
      // cerca/muro: coluna de 1 m de altura
      const out = [[x, y, z, id]];
      for (let k = 1; k < Math.max(1, Math.round(1 / S)); k++) {
        if (!freeCell(x, y + k, z)) return null;
        out.push([x, y + k, z, id]);
      }
      return out;
    }
    if (d.shape === 'door' || d.shape === 'gate') {
      // porta de 1 m × 2 m (portão: 1 m × 1 m), atravessada na frente de quem coloca
      const gate = d.shape === 'gate';
      const [fx, fz] = FWD[r], rx = -fz, rz = fx;
      const w = Math.max(1, Math.round((gate ? 1 : 0.9) / S)), h = Math.max(1, Math.round((gate ? 1 : 2) / S)), i0 = -Math.floor((w - 1) / 2);
      const out = [];
      for (let k = 0; k < h; k++) for (let i = i0; i < i0 + w; i++) {
        const cx = x + i * rx, cz = z + i * rz;
        if ((i || k) && !freeCell(cx, y + k, cz)) return null;
        out.push([cx, y + k, cz, d.base + (r % 2)]);
      }
      out.sort((a, b) => (a[0] === x && a[1] === y && a[2] === z ? -1 : b[0] === x && b[1] === y && b[2] === z ? 1 : 0));
      return out;
    }
    if (d.shape === 'furniture') {
      const fid = d.model === 'table' ? id : d.bed ? bedId(r) : id + r;
      const out = [[x, y, z, fid]];
      for (const [dx, dy, dz] of footprint(fid).slice(1)) {
        if (!freeCell(x + dx, y + dy, z + dz)) return null;
        out.push([x + dx, y + dy, z + dz, B.PART]);
      }
      return out;
    }
    return [[x, y, z, id]];
  }
  // portas e escadas de mão: células vizinhas da mesma peça
  function connected(x, y, z, base) {
    const seen = new Set([`${x},${y},${z}`]), out = [[x, y, z]], q = [[x, y, z]];
    while (q.length && out.length < 200) {
      const [a, b, c] = q.pop();
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const k = `${a + dx},${b + dy},${c + dz}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (BLOCKS[world.getBlock(a + dx, b + dy, c + dz)].base !== base) continue;
        out.push([a + dx, b + dy, c + dz]); q.push([a + dx, b + dy, c + dz]);
      }
    }
    return out;
  }
  function toggleDoor(x, y, z) {
    const here = BLOCKS[world.getBlock(x, y, z)];
    if (here.shape !== 'door' && here.shape !== 'gate') return;
    const base = here.base;
    const cells = connected(x, y, z, base);
    const open = !BLOCKS[world.getBlock(x, y, z)].open;
    // abrindo, não pode prender ninguém; fechando, não fecha em cima do jogador
    if (!open && cells.some(([a, b, c]) => player.intersectsBlock(a, b, c))) return;
    // a porta abre para o lado oposto de quem abre
    const pc = here.axis === 0 ? player.pos.z / S : player.pos.x / S, dc = (here.axis === 0 ? z : x) + 0.5;
    const dir = pc < dc ? 1 : -1;
    setCells(cells.map(([a, b, c]) => [a, b, c, doorId(base, BLOCKS[world.getBlock(a, b, c)].axis, open, dir)]));
    hand.swing();
    audio.place('wood');
  }
  // parte de móvel -> célula da âncora (o móvel em si)
  const reach = furnitureReach();
  let anchorCache = null;
  function anchorOf(x, y, z) {
    const k = `${x},${y},${z}`;
    if (anchorCache && anchorCache.k === k && world.getBlock(...anchorCache.a) === anchorCache.b) return anchorCache;
    for (let dy = 0; dy <= reach.h; dy++) for (let dz = -reach.r; dz <= reach.r; dz++) for (let dx = -reach.r; dx <= reach.r; dx++) {
      const ax = x - dx, ay = y - dy, az = z - dz, b = world.getBlock(ax, ay, az);
      if (BLOCKS[b].shape !== 'furniture') continue;
      if (footprint(b).some(([fx, fy, fz]) => fx === dx && fy === dy && fz === dz)) { anchorCache = { k, a: [ax, ay, az], b }; return anchorCache; }
    }
    return null;
  }
  // sentar na cadeira ou no sofá: de frente para quem colocou
  function sitOn(x, y, z) {
    const b = world.getBlock(x, y, z), d = BLOCKS[b], fp = footprint(b);
    const cx = fp.reduce((s, c) => s + c[0], 0) / fp.length, cz = fp.reduce((s, c) => s + c[2], 0) / fp.length;
    const h = Math.max(...fp.map((c) => c[1])) + 1;
    const [fx, fz] = FWD[d.rot];
    player.seat = {
      pos: new THREE.Vector3((x + cx + 0.5) * S - fx * 0.05, y * S + d.seat - 0.8, (z + cz + 0.5) * S - fz * 0.05),
      standY: (y + h) * S + 0.02,
    };
    player.yaw = Math.atan2(fx, fz);
    toast('Sentou! Ande ou pule para levantar');
  }
  // bloco musical: cada toque toca a próxima nota (Dó, Ré, Mi… duas oitavas e volta)
  const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];
  const NOTE_NAMES = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si'];
  const noteStep = new Map();
  function playNote(x, y, z) {
    const k = `${x},${y},${z}`;
    const i = ((noteStep.get(k) ?? -1) + 1) % SCALE.length;
    noteStep.set(k, i);
    const below = world.getBlock(x, y - 1, z);
    const timbre = [B.GLASS, B.ICE, B.GOLD_BLOCK, B.IRON_BLOCK, B.CRYSTAL_BLOCK].includes(below) || (below >= B.GLASS_C && below < B.GLASS_C + 6) ? 'bell'
      : soundOf(below) === 'stone' ? 'stone' : 'wood';
    audio.note(SCALE[i], timbre);
    toast('🎵 ' + NOTE_NAMES[i % 7]);
  }
  // baú gerado nas cavernas: na primeira vez que é aberto, ganha um tesouro
  const rndi = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function openChest(x, y, z) {
    treasureFound(x, y, z);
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
  // pincel: pinta o bloco mirado com a cor escolhida (0 = branco, 1..10 = COLORS)
  let brushColor = +(store.get('voxel-realista-brush') || 0) || 0;
  function paintTarget() {
    const { x, y, z, block } = target;
    const nb = paintedId(block, brushColor);
    if (nb == null) { toast(BLOCKS[block].solid ? `Não tem ${nameOf(block).toLowerCase()} ${colorName(brushColor)}` : 'Isso não dá para pintar'); return; }
    if (nb === block) return;
    world.setBlock(x, y, z, nb);
    hand.swing(); audio.place('wool');
    burst(x, y, z, nb);
    if (inv.damage(slot)) { audio.toolBreak(); toast('Seu pincel gastou!'); }
  }
  function openPaint() {
    const box = $('#paint'), sw = $('#paint-sw');
    sw.innerHTML = '';
    for (let c = 0; c <= 10; c++) {
      const b = document.createElement('button');
      b.style.background = colorHex(c); b.title = colorName(c);
      if (c === brushColor) b.className = 'on';
      b.onclick = () => { brushColor = c; store.set('voxel-realista-brush', String(c)); done(); toast(`🎨 Pincel: ${colorName(c)}`); };
      sw.appendChild(b);
    }
    askOpen = true;
    box.classList.add('on');
    unlock();
    const done = () => { askOpen = false; box.classList.remove('on'); lock(); };
    $('#paint-close').onclick = done;
  }
  // arco/besta: atira uma flecha para onde a mira aponta (gasta 1 flecha, menos no criativo)
  function shoot() {
    const it = ITEMS[heldId()];
    if (shootT > 0) return;
    if (!inv.creative && inv.total(I.ARROW) <= 0) { toast('Sem flechas! Faça flechas: pedregulho + graveto + pena'); return; }
    if (!inv.creative) { inv.take(I.ARROW, 1); inv.changed(); }
    shootT = it.ranged.cooldown;
    arrows.shoot(camera.position.clone(), player.lookDir().clone().normalize(), it.ranged.speed, it.ranged.dmg, !inv.creative);
    hand.swing(); audio.whoosh();
    stats.exhaust(0.05);
    if (inv.damage(slot)) { audio.toolBreak(); toast(`Seu ${it.name.toLowerCase()} quebrou!`); }
  }
  let targetVehicle = null;
  // ---------- caça ao tesouro ----------
  // o mapa marca um X a 40–100 m; o baú é enterrado quando aquele pedaço do mundo carrega
  const TREASURE_KEY = 'voxel-realista-treasure-' + WORLD_SEED + SAVE_SUFFIX;
  let treasure = null;
  try { treasure = JSON.parse(store.get(TREASURE_KEY) || 'null'); } catch { /* */ }
  const saveTreasure = () => store.set(TREASURE_KEY, JSON.stringify(treasure));
  const treasureHud = $('#treasure');
  function useTreasureMap() {
    if (net && !mobs.authority) { toast('A caça ao tesouro é no jogo de um jogador'); return; }
    if (treasure) { toast('🗺️ Você já tem um tesouro para achar — siga a seta!'); return; }
    const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 60;
    treasure = { x: player.pos.x + Math.cos(a) * d, z: player.pos.z + Math.sin(a) * d, placed: false };
    inv.consume(slot); saveTreasure();
    hand.swing(); audio.craft();
    banner('🗺️ Um X apareceu no mapa! Siga a seta, cave embaixo do X e abra o baú.', 5000);
  }
  let treasureT = 0;
  function updateTreasure(dt) {
    if (!treasure) { treasureHud.style.display = 'none'; return; }
    treasureT -= dt;
    if (treasureT <= 0) {
      treasureT = 0.25;
      const bx = Math.floor(treasure.x / S), bz = Math.floor(treasure.z / S);
      // enterra o baú (1 m abaixo da superfície, numa coluna de terra/areia/pedra)
      if (!treasure.placed && world.getChunk(Math.floor(bx / CHUNK), Math.floor(bz / CHUNK))?.mesh) {
        let top = -1;
        for (let y = CH - 1; y > 1; y--) { const b = world.getBlock(bx, y, bz); if (BLOCKS[b].solid && BLOCKS[b].opaque) { top = y; break; } if (BLOCKS[b].liquid) break; }
        if (top < 0) { treasure.x += 6; treasure.z += 6; saveTreasure(); return; } // água: tenta um pouco ao lado
        const cy = top - Math.max(1, Math.round(1 / S)) + 1;
        world.setBlock(bx, cy, bz, B.CHEST);
        const c = containers.chest(bx, cy, bz);
        const loot = [[I.GOLD_INGOT, rndi(3, 6)], [I.GOLDEN_APPLE, 1], [I.CRYSTAL, rndi(1, 3)], [I.IRON_INGOT, rndi(2, 5)], [I.ARROW, rndi(8, 16)], [B.LAMP, rndi(2, 4)],
          ...(Math.random() < 0.4 ? [[I.TREASURE_MAP, 1]] : []), ...(Math.random() < 0.3 ? [[I.CRYSTAL_SWORD, 1]] : [])];
        loot.forEach(([id, n], i) => { c.slots[i * 2] = { id, count: n }; });
        containers.dirty = true;
        Object.assign(treasure, { placed: true, cx: bx, cy, cz: bz, y: (top + 1) * S });
        markers.add({ name: '❌ Tesouro', x: (bx + 0.5) * S, y: treasure.y, z: (bz + 0.5) * S, color: '#ffcc33' });
        saveTreasure();
      }
      // seta e distância na tela
      const dx = treasure.x - player.pos.x, dz = treasure.z - player.pos.z, dist = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, -dz) + player.yaw; // 0 = em frente
      treasureHud.style.display = 'flex';
      treasureHud.innerHTML = `<b style="transform: rotate(${ang}rad)">⬆</b> 🗺️ ${dist < 3 ? 'Cave aqui!' : Math.round(dist) + ' m'}`;
    }
  }
  // abriu o baú do tesouro?
  function treasureFound(x, y, z) {
    if (!treasure?.placed || x !== treasure.cx || y !== treasure.cy || z !== treasure.cz) return;
    treasure = null; saveTreasure();
    markers.remove('❌ Tesouro');
    banner('🎉 Você achou o tesouro!', 4000); audio.craft();
  }
  // ---------- neve que acumula ----------
  let snowT = 0;
  function snowFall(dt) {
    if (!weather.snowing || (net && !mobs.authority)) return;
    snowT -= dt;
    if (snowT > 0) return;
    snowT = 0.8;
    for (let k = 0; k < 3; k++) {
      const bx = Math.floor(player.pos.x / S + (Math.random() - 0.5) * 28 / S), bz = Math.floor(player.pos.z / S + (Math.random() - 0.5) * 28 / S);
      for (let y = Math.floor(player.pos.y / S) + Math.round(16 / S); y > Math.floor(player.pos.y / S) - Math.round(16 / S); y--) {
        const b = world.getBlock(bx, y, bz);
        if (b === B.AIR) continue;
        if (BLOCKS[b].solid && BLOCKS[b].opaque && world.getBlock(bx, y + 1, bz) === B.AIR) world.setBlock(bx, y + 1, bz, B.SNOW_LAYER);
        break;
      }
    }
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
      if (BLOCKS[target.block].bed) { useBed(tx, ty, tz); return; }
      if (BLOCKS[target.block].shape === 'door' || BLOCKS[target.block].shape === 'gate') { toggleDoor(tx, ty, tz); return; }
      if (BLOCKS[target.block].seat) { sitOn(tx, ty, tz); return; }
      if (target.block === B.NOTE) { playNote(tx, ty, tz); return; }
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
      // (hx: a célula realmente atingida, quando a mira caiu numa parte de móvel)
      const x = (target.hx ?? target.x) + target.normal[0], y = (target.hy ?? target.y) + target.normal[1], z = (target.hz ?? target.z) + target.normal[2];
      const cur = world.getBlock(x, y, z);
      if (cur !== B.AIR && !BLOCKS[cur].liquid && !BLOCKS[cur].cross) return;
      // tocha: fica no que foi clicado — no chão em pé, no teto de cabeça para baixo, na parede inclinada
      let place = id;
      if (id === B.TORCH) {
        if (!BLOCKS[target.block].solid) return;
        const n = target.normal;
        if (n[1] === -1) place = B.TORCH_CEIL;
        else if (n[1] === 0) place = B.TORCH_WALL + FWD.findIndex(([fx, fz]) => fx === -n[0] && fz === -n[2]);
      } else if (BLOCKS[id].cross && !BLOCKS[world.getBlock(x, y - 1, z)].opaque) return; // planta precisa de chão
      if ((BLOCKS[id].shape === 'carpet' || BLOCKS[id].shape === 'rail') && !BLOCKS[world.getBlock(x, y - 1, z)].solid) return; // tapete e trilho precisam de chão
      if (player.intersectsBlock(x, y, z)) return;
      // peças com direção e tamanho (escadas, portas, móveis…)
      const cells = BLOCKS[id].shape ? shapedCells(id, x, y, z) : [[x, y, z, place]];
      if (!cells) { toast('Não cabe aqui'); return; }
      if (!inv.consume(slot)) return;
      hand.swing();
      world.setBlock(x, y, z, cells[0][3]);
      setCells(cells.slice(1));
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
    // barco/carrinho na mira: esquerdo desmonta em item, direito monta
    if (targetVehicle && button === 0) {
      const v = targetVehicle;
      vehicles.remove(v); hand.swing(); audio.breakBlock('wood');
      if (!inv.creative) drops.spawn(v.type === 'boat' ? I.BOAT : I.MINECART, 1, v.pos.clone().add(new THREE.Vector3(0, 0.4, 0)));
      mouseDown = -1; return;
    }
    if (targetVehicle && button === 2) {
      player.riding = targetVehicle; player.seat = null;
      toast(targetVehicle.type === 'boat' ? '⛵ Olhe para onde quer ir e ande para a frente · pular: descer' : '🛒 Para a frente: acelera · para trás: freia · pular: descer');
      mouseDown = -1; return;
    }
    if (button === 2 && heldId() === I.BOAT && aim) {
      const h = world.raycast(aim.eyeB, aim.look, 5 / S, false, true);
      if (h && BLOCKS[h.block].liquid) {
        if (!inv.creative) inv.consume(slot);
        vehicles.spawn('boat', (h.x + 0.5) * S, (h.y + 1) * S - 0.12, (h.z + 0.5) * S, player.yaw);
        hand.swing(); audio.splash(false);
      } else toast('O barco vai na água');
      mouseDown = -1; return;
    }
    if (button === 2 && heldId() === I.MINECART) {
      if (target && BLOCKS[target.block].shape === 'rail') {
        if (!inv.creative) inv.consume(slot);
        vehicles.spawnCart(target.x, target.y, target.z, player.yaw);
        hand.swing(); audio.place('stone');
      } else toast('O carrinho vai em cima de um trilho');
      mouseDown = -1; return;
    }
    if (button === 2 && heldId() === I.TREASURE_MAP) { useTreasureMap(); mouseDown = -1; return; }
    // bicho de estimação: clique esquerdo faz carinho (não machuca)
    if (targetMob?.pet && button === 0) { targetMob.love = 2; hand.swing(); audio.animal(targetMob.type, 0.8); mouseDown = -1; return; }
    if (targetMob && button === 0) { attackMob(); mouseDown = 0; return; }
    // comida na mão + animal na mira: dar comida
    if (targetMob && button === 2 && likesFood(targetMob.type, heldId())) {
      const mob = targetMob, r = mobs.feed(mob, heldId());
      if (r === 'mp') toast('Bichos de estimação só no jogo de um jogador (ou do anfitrião)');
      else if (r) {
        inv.consume(slot); hand.swing(); audio.bite();
        if (r === 'try') toast(mob.type === 'dog' ? '🐶 Ele gostou! Dê mais um pouco…' : '🐱 Ela gostou! Dê mais um pouco…');
        if (r === 'tame') askText(mob.type === 'dog' ? '🐶 Agora ele é seu! Qual o nome dele?' : '🐱 Agora ela é sua! Qual o nome dela?', '').then((name) => {
          mobs.tame(mob, (name || '').slice(0, 16));
          banner(`❤️ ${mob.name} agora é seu bicho de estimação! Botão direito: senta / levanta`, 4000);
        });
      }
      mouseDown = -1; return;
    }
    // bicho de estimação: botão direito manda sentar / levantar
    if (targetMob?.pet && button === 2) {
      toast(mobs.togglePetSit(targetMob) ? `${targetMob.name} sentou` : `${targetMob.name} vem junto!`);
      hand.swing(); mouseDown = -1; return;
    }
    if (button === 2 && ITEMS[heldId()]?.ranged) { shoot(); mouseDown = -1; return; }
    if (button === 2 && heldId() === I.BRUSH) { if (target) paintTarget(); else openPaint(); mouseDown = -1; return; }
    if (button === 2 && ITEMS[heldId()]?.armor) { equipArmor(); mouseDown = -1; return; }
    if (button === 2 && useBucket()) { mouseDown = -1; return; }
    // comer: segurar o botão direito com comida na mão (se não estiver mirando uma mesa)
    if (button === 2 && FOOD[heldId()] && !inv.creative && (stats.hunger < STAT_MAX || heldId() === I.GOLDEN_APPLE) && !(target && isInteractive(target.block))) {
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
    if (e.code === 'KeyR') rotateObject();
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
    '/ir Nome — vai até um amigo ou um lugar marcado no mapa', '/acenar (ou G) · /dancar — gestos', '/marcar Nome — marca este lugar no mapa (ou B)',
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
      // amigo online ou lugar marcado no mapa (sem acento e sem diferença de maiúsculas: "/ir pao de acucar")
      const r = net && remotes.byName(arg);
      const fold = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const mk = !r && arg && (markers.data().find((m) => fold(m.name) === fold(arg)) || markers.data().find((m) => fold(m.name).startsWith(fold(arg))));
      if (mk) {
        // chão do lugar (o terreno de lá talvez nem esteja carregado ainda)
        const gx = Math.floor(mk.x / S), gz = Math.floor(mk.z / S);
        player.pos.set(mk.x, (world.heightAt(gx, gz) + 1) * S + 0.01, mk.z); player.vel.set(0, 0, 0);
        // gera o terreno em volta já (senão o chão ainda não existe e o jogador cai)
        for (let i = 0; i < 4; i++) world.update(gx, gz, 30);
        for (let i = 0; i < 400 && player.collides(player.pos); i++) player.pos.y += S;
        chatLine(`<i>Você foi até ${esc(mk.name)}.</i>`);
        return;
      }
      if (!r) { chatLine(`<i>Não achei ninguém online nem lugar marcado chamado "${esc(arg)}".</i>`); return; }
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
      rotate: () => rotateObject(),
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
  // relógio do jogo (canto de cima, embaixo do minimapa): ponteiros, sol/lua e as horas
  const clockEl = $('#clock');
  clockEl.innerHTML = '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#fdfaf0" stroke="#5b4630" stroke-width="3"/>' +
    [0, 1, 2, 3].map((i) => `<rect x="19" y="4" width="2" height="5" fill="#5b4630" transform="rotate(${i * 90} 20 20)"/>`).join('') +
    '<line id="clock-h" x1="20" y1="20" x2="20" y2="11" stroke="#2c2c32" stroke-width="3.2" stroke-linecap="round"/>' +
    '<line id="clock-m" x1="20" y1="20" x2="20" y2="7" stroke="#c0392b" stroke-width="2" stroke-linecap="round"/>' +
    '<circle cx="20" cy="20" r="2.2" fill="#2c2c32"/></svg><span class="ico"></span><span class="txt"></span>';
  const clockH = clockEl.querySelector('#clock-h'), clockM = clockEl.querySelector('#clock-m');
  function updateClock(h, m) {
    clockH.setAttribute('transform', `rotate(${((h % 12) + m / 60) * 30} 20 20)`);
    clockM.setAttribute('transform', `rotate(${m * 6} 20 20)`);
    clockEl.querySelector('.ico').textContent = h >= 6 && h < 18 ? '☀️' : '🌙';
    clockEl.querySelector('.txt').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  clockEl.title = 'Hora do jogo';
  updateClock(Math.floor(env.time * 24), Math.floor((env.time * 24 % 1) * 60));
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
        eating = FOOD[heldId()] && (stats.hunger < STAT_MAX || heldId() === I.GOLDEN_APPLE) ? { t: 0, biteT: 0.4, slot } : null;
      }
    }
  }

  // menu aberto (Esc / Continuar): o jogo para — bichos, monstros, fome, plantas, água e a hora do dia.
  // No multijogador o mundo é de todos e continua andando.
  const menuEl = $('#menu');
  let wasPaused = false;
  function frame() {
    requestAnimationFrame(frame);
    const gamePaused = started && menuEl.style.display === 'flex';
    if (gamePaused !== wasPaused) {
      wasPaused = gamePaused;
      $('#paused-note').textContent = gamePaused ? (net ? '👥 No multijogador o jogo continua para os outros' : '⏸️ Jogo pausado') : '';
    }
    const dt = gamePaused && !net ? (clock.getDelta(), 0) : Math.min(clock.getDelta(), 0.1);
    shared.time.value += dt;

    const was = { ground: player.onGround, vy: player.vel.y, water: player.inWater };
    player.update(dt);
    if (player.bounced) { player.bounced = false; audio.boing(); }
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
    // mirando uma parte do móvel: vale o móvel inteiro
    if (target && target.block === B.PART) {
      const a = anchorOf(target.x, target.y, target.z);
      if (a) Object.assign(target, { hx: target.x, hy: target.y, hz: target.z, x: a.a[0], y: a.a[1], z: a.a[2], block: a.b });
      else target = null;
    }
    aim = { eyeB, look };
    const mh = player.locked ? mobs.raycast(eye, look, 4.5) : null;
    targetMob = mh && (!target || mh.dist < target.dist * S) ? mh.mob : null;
    if (targetMob) target = null;
    const vh = player.locked && !player.riding ? vehicles.raycast(eye, look, 4.5) : null;
    targetVehicle = vh && (!target || vh.dist < target.dist * S) && (!mh || vh.dist < mh.dist) ? vh.v : null;
    if (targetVehicle) { target = null; targetMob = null; }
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
    arrows.update(dt);
    vehicles.update(dt, player.riding, player.rideInput);
    for (const v of [...vehicles.list]) if (v.lost) { if (player.riding === v) player.riding = null; vehicles.remove(v); if (!inv.creative) drops.spawn(I.MINECART, 1, v.pos.clone()); }
    updateTreasure(dt);
    snowFall(dt);
    shootT = Math.max(0, shootT - dt);
    farming.update(dt, isHost, (x, y, z) => dropAt(x, y, z, I.SEEDS), weather.raining);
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
      updateClock(h, m);
    }
  }
  frame();
  window.__game = { world, player, env, renderer, camera, scene, bloom, settings, applySettings, hand, inv, invUI, audio, mobs, minimap, character, stats, containers, physics, net, remotes, sendPlayerData, drops, weather, music, quests, markers, farming, signs, damagePlayer, get dead() { return dead; }, setView: (v) => { view = v; applyView(); }, get target() { return target; }, get mine() { return mine; },
    placeShaped: (id, x, y, z) => { const c = shapedCells(id, x, y, z); if (c) setCells(c); return c; }, rotateAt: (x, y, z) => { const b = world.getBlock(x, y, z); return rotateTarget(x, y, z, b, BLOCKS[b]); }, toggleDoor, sitOn, arrows, mobs, drops, vehicles, weather, useTreasureMap, openChest, inv, markers, getTreasure: () => treasure };
}

// aparência do personagem (menu "Seu personagem")
function loadLook() {
  try { return normLook(JSON.parse(userLS.getItem('voxel-realista-look') || 'null')); } catch { return normLook(null); }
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
    try { last = +userLS.getItem(LAST_BACKUP) || 0; } catch { /* */ }
    const days = last ? Math.floor((Date.now() - last) / 864e5) : -1;
    const when = days < 0 ? 'nenhuma cópia feita ainda' : days === 0 ? 'última cópia: hoje' : days === 1 ? 'última cópia: ontem' : `última cópia: há ${days} dias`;
    status.textContent = when + (store.persisted ? ' · protegido contra limpeza automática' : '');
    status.classList.toggle('old', days < 0 || days >= 7);
  };
  const markDone = () => { try { userLS.setItem(LAST_BACKUP, String(Date.now())); } catch { /* */ } refresh(); };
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

  // ---------- nuvem: uma cópia guardada na conta ----------
  const clStatus = $('#cl-status');
  const fmtDate = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  let cloud = null;
  const clRefresh = async () => {
    if (account.offline) { clStatus.textContent = 'sem internet agora'; return; }
    try {
      cloud = await account.cloudInfo();
      clStatus.textContent = cloud.exists ? `na nuvem: salvo em ${fmtDate(cloud.savedAt)}${cloud.device ? ' (' + cloud.device + ')' : ''} · ${fmtSize(cloud.size)}` : 'nada salvo na nuvem ainda';
    } catch { clStatus.textContent = 'não consegui falar com o servidor'; }
    $('#cl-load').disabled = !cloud?.exists;
  };
  clRefresh();
  const clSave = async () => {
    world.saveNow();
    const btn = $('#cl-save');
    btn.disabled = true; clStatus.textContent = 'Enviando para a nuvem…';
    try {
      const info = await account.cloudUpload();
      saveWarning(`☁️ Mundo salvo na nuvem (${fmtSize(info.size)}).`, 5000);
      await clRefresh();
      return true;
    } catch (e) { saveWarning('⚠️ Não deu para salvar na nuvem: ' + e.message); clStatus.textContent = 'falhou: ' + e.message; return false; }
    finally { btn.disabled = false; }
  };
  $('#cl-save').addEventListener('click', async () => {
    if (cloud?.exists && !confirm(`Trocar o mundo da nuvem (salvo em ${fmtDate(cloud.savedAt)}) pelo deste aparelho?`)) return;
    clSave();
  });
  $('#cl-load').addEventListener('click', async () => {
    if (!cloud?.exists) return;
    if (!confirm(`Baixar o mundo da nuvem (salvo em ${fmtDate(cloud.savedAt)})?\n\nO mundo que está neste aparelho agora será trocado pelo da nuvem.`)) return;
    $('#cl-load').disabled = true; clStatus.textContent = 'Baixando…';
    try { await account.cloudRestore(); location.reload(); } catch (e) { saveWarning('⚠️ ' + e.message); clRefresh(); }
  });
  // ao sair da conta: oferece guardar o mundo na nuvem (o próximo a entrar neste aparelho não vê este mundo)
  account.beforeLogout = async () => {
    if (account.offline || !hasLocalWorld()) return true;
    if (!confirm('Salvar o seu mundo na nuvem antes de sair?\n\n(OK = salvar e sair · Cancelar = sair sem salvar)')) return true;
    return clSave();
  };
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
