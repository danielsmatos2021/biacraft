// Cada conta tem os próprios saves neste aparelho: mundos, inventário, personagem, configurações.
//
// - localStorage: as chaves do jogo ("voxel-realista-…") ganham o prefixo "u:<id da conta>|". O resto do jogo
//   usa `userLS` no lugar de `localStorage` e nem percebe a diferença.
// - IndexedDB: um banco por conta ("biacraft-u-<id>").
//
// A conta ativa fica em "biacraft-uid" e é lida quando a página abre (as configurações do mundo são lidas
// antes do login); ao entrar com outra conta, a página recarrega já no espaço dela.
//
// Saves antigos (de antes das contas, sem prefixo, banco "biacraft") são COPIADOS para a primeira conta
// que entrar neste aparelho; os originais ficam guardados.
const UID_KEY = 'biacraft-uid';
const CLAIM_KEY = 'biacraft-legacy-claimed';
const GAME = 'voxel-realista-';
const LEGACY_DB = 'biacraft';

const raw = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* */ } },
};

export const UID = raw.get(UID_KEY) || 'anon';
const PREFIX = `u:${UID}|`;
export const DB_NAME = 'biacraft-u-' + UID;

// as chaves de fora do jogo (sessão, conta…) passam direto
const map = (k) => (String(k).startsWith(GAME) ? PREFIX + k : k);
function ownKeys() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
  } catch { /* */ }
  return out;
}

// mesmo jeito de usar do localStorage, mas só enxerga as chaves desta conta
export const userLS = {
  getItem: (k) => localStorage.getItem(map(k)),
  setItem: (k, v) => localStorage.setItem(map(k), v),
  removeItem: (k) => localStorage.removeItem(map(k)),
  key: (i) => ownKeys()[i] ?? null,
  get length() { return ownKeys().length; },
};

// troca a conta ativa. Devolve true se a página precisa recarregar para abrir o espaço dela.
export async function switchUser(id) {
  if (raw.get(UID_KEY) === id && UID === id) return false;
  raw.set(UID_KEY, id);
  if (!raw.get(CLAIM_KEY)) {
    raw.set(CLAIM_KEY, id);
    await copyLegacy(id).catch((e) => console.warn('não consegui copiar os saves antigos', e));
  }
  return true;
}

async function copyLegacy(id) {
  const prefix = `u:${id}|`;
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(GAME)) keys.push(k); }
  for (const k of keys) if (raw.get(prefix + k) === null) raw.set(prefix + k, raw.get(k));
  // banco antigo → banco da conta
  if (!('indexedDB' in window)) return;
  const dbs = indexedDB.databases ? await indexedDB.databases() : null;
  if (dbs && !dbs.some((d) => d.name === LEGACY_DB)) return;
  const from = await openKv(LEGACY_DB);
  const [ks, vs] = await Promise.all([req(from, 'readonly', (s) => s.getAllKeys()), req(from, 'readonly', (s) => s.getAll())]);
  from.close();
  if (!ks.length) return;
  const to = await openKv('biacraft-u-' + id);
  await new Promise((resolve, reject) => {
    const t = to.transaction('kv', 'readwrite');
    ks.forEach((k, i) => t.objectStore('kv').put(vs[i], k));
    t.oncomplete = resolve; t.onerror = () => reject(t.error);
  });
  to.close();
}
function openKv(name) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function req(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction('kv', mode).objectStore('kv'));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
