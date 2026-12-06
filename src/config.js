import { userLS } from './userspace.js';
import { CITY_TYPES } from './realmap.js';
// Configuração do mundo aberto: tamanho do bloco, tipo de relevo, semente e onde ficam os saves.
//
// Há o "Mundo principal" (o de sempre: tipo e tamanho escolhidos nas opções, cada combinação com seu save)
// e os mundos criados em "Novo mundo", cada um com nome, semente, tipo e tamanho fixos e saves próprios.
// No multijogador quem manda é o servidor (tipo e tamanho vêm dele).
export const SCALE_OPTIONS = [1, 0.5, 0.25];
export const DEFAULT_SEED = 20261130;
// tipos de mundo: os inventados e as cidades com relevo real (só as que já têm mapa gerado, ver realmap.js)
export const WORLD_TYPE_GROUPS = [
  ['Mundos', [
    ['mixed', 'Variado (vários biomas)'],
    ['normal', 'Normal (colinas e montanhas)'],
    ['plains', 'Planície com natureza'],
    ['desert', 'Deserto plano'],
    ['mountains', 'Montanhas'],
  ]],
  ['Cidades do Brasil (relevo real)', CITY_TYPES],
];
export const WORLD_TYPES = WORLD_TYPE_GROUPS.flatMap(([, list]) => list);
// preenche um <select> com os grupos
export function fillWorldTypes(sel) {
  for (const [label, list] of WORLD_TYPE_GROUPS) {
    const g = document.createElement('optgroup'); g.label = label;
    for (const [k, name] of list) { const o = document.createElement('option'); o.value = k; o.textContent = name; g.appendChild(o); }
    sel.appendChild(g);
  }
}

const ls = {
  get(k) { try { return userLS.getItem(k); } catch { return null; } },
  set(k, v) { try { userLS.setItem(k, v); } catch { /* */ } },
};
const MP_MODE = (() => { try { return new URLSearchParams(location.search).has('server'); } catch { return false; } })();

// ---- lista de mundos ----
export function listWorlds() {
  try { return JSON.parse(ls.get('voxel-realista-worlds') || '[]').filter((w) => w && w.id); } catch { return []; }
}
export function saveWorlds(list) { ls.set('voxel-realista-worlds', JSON.stringify(list)); }
export const currentWorldId = () => ls.get('voxel-realista-world') || 'main';

let s = 0.5;
const vs = parseFloat(ls.get('voxel-realista-scale'));
if (SCALE_OPTIONS.includes(vs)) s = vs;
let wt = 'normal';
const vt = ls.get('voxel-realista-worldtype');
if (WORLD_TYPES.some(([k]) => k === vt)) wt = vt;
let seed = DEFAULT_SEED;
let rec = null;
if (!MP_MODE && currentWorldId() !== 'main') {
  rec = listWorlds().find((w) => w.id === currentWorldId()) || null;
  if (rec) {
    if (SCALE_OPTIONS.includes(rec.scale)) s = rec.scale;
    if (WORLD_TYPES.some(([k]) => k === rec.type)) wt = rec.type;
    seed = rec.seed;
  }
}

export const S = s;
export const WORLD_TYPE = wt;
export const WORLD_SEED = seed;
export const WORLD = rec || { id: 'main', name: 'Mundo principal', seed: DEFAULT_SEED, type: wt, scale: s };
// metros -> blocos
export const m = (meters) => Math.round(meters / S);

// o mundo principal guarda tipo e tamanho nas opções; num mundo criado eles são fixos
export const setScale = (v) => { ls.set('voxel-realista-scale', String(v)); location.reload(); };
export const setWorldType = (v) => { ls.set('voxel-realista-worldtype', v); location.reload(); };
export const isMainWorld = () => !rec;

// sufixo das chaves de save: tamanho do bloco + tipo de mundo (+ id do mundo criado)
export const SAVE_SUFFIX = (S === 1 ? '' : '-s' + S) + (wt === 'normal' ? '' : '-' + wt) + (rec ? '-w' + rec.id : '');

// troca de mundo (recarrega a página)
export function openWorld(id) { ls.set('voxel-realista-world', id); location.href = location.pathname; }
export function createWorld({ name, seed: sd, type, scale }) {
  const list = listWorlds();
  const id = Date.now().toString(36);
  // semente: número, texto (vira número) ou aleatória
  let n = parseInt(sd, 10);
  if (!Number.isFinite(n)) {
    if (sd && String(sd).trim()) { n = 0; for (const ch of String(sd)) n = (Math.imul(n, 31) + ch.charCodeAt(0)) | 0; }
    else n = Math.floor(Math.random() * 2 ** 31);
  }
  list.push({ id, name: String(name || 'Novo mundo').slice(0, 30), seed: n, type, scale: SCALE_OPTIONS.includes(scale) ? scale : 0.5, created: Date.now() });
  saveWorlds(list);
  openWorld(id);
}

// endereço do jogo publicado (GitHub Pages)
export const SITE_URL = 'https://danielsmatos2021.github.io/biacraft/';
