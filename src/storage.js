import { userLS, DB_NAME } from './userspace.js';
// Onde o jogo guarda o progresso (mundo, inventário, vida, baús e fornalhas).
//
// Fica no IndexedDB (sem o limite de ~5 MB do userLS). Ao abrir, tudo é carregado para a memória, então
// o resto do jogo lê de forma síncrona (store.get) e grava com store.set; a gravação no disco acontece em seguida.
// Na primeira vez, os saves antigos do userLS são copiados para cá.
//
// Também faz a "cópia do mundo": um arquivo .biacraft (JSON compactado com gzip) com todos os saves deste aparelho,
// para guardar fora do navegador e restaurar depois.

const STORE = 'kv';
// configurações pequenas que continuam no userLS (são lidas antes do jogo abrir)
const LS_PREFIX = 'voxel-realista-';
// chaves grandes (progresso) que moram no IndexedDB
const BIG = /^voxel-realista-(edits|inv|stats|containers)-?/;

const cache = new Map();
let db = null;
let errorHandler = () => {};
let lastError = 0;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('banco de dados bloqueado'));
  });
}

function tx(mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('gravação cancelada'));
  });
}

function fail(e) {
  console.error('Falha ao salvar:', e);
  // não repete o aviso mais que uma vez a cada 20 s
  const now = Date.now();
  if (now - lastError > 20000) { lastError = now; errorHandler(e); }
}

export const store = {
  ready: false,
  persisted: false,

  // chamada uma vez, antes de criar o mundo
  async init() {
    if (this.inited) return; // a conta pode abrir antes (para trazer o mundo da nuvem)
    this.inited = true;
    try {
      db = await openDb();
      const keys = await tx('readonly', (s) => s.getAllKeys());
      const vals = await tx('readonly', (s) => s.getAll());
      keys.forEach((k, i) => cache.set(k, vals[i]));
      // migração: saves antigos do userLS que ainda não estão aqui
      const moved = [];
      for (let i = 0; i < userLS.length; i++) {
        const k = userLS.key(i);
        if (BIG.test(k) && !cache.has(k)) { cache.set(k, userLS.getItem(k)); moved.push(k); }
      }
      if (moved.length) {
        await tx('readwrite', (s) => { for (const k of moved) s.put(cache.get(k), k); });
        // só apaga do userLS depois de gravado com sucesso
        for (const k of moved) userLS.removeItem(k);
      }
      this.ready = true;
    } catch (e) {
      // sem IndexedDB (modo privado antigo etc.): segue usando o userLS
      console.warn('IndexedDB indisponível, usando userLS', e);
      db = null;
    }
    // pede ao navegador para não apagar os dados sozinho quando faltar espaço
    try {
      if (navigator.storage?.persist) {
        this.persisted = await navigator.storage.persisted() || await navigator.storage.persist();
      }
    } catch { /* */ }
  },

  get(key) {
    if (!db) { try { return userLS.getItem(key); } catch { return null; } }
    return cache.has(key) ? cache.get(key) : null;
  },

  set(key, value) {
    if (!db) {
      try { userLS.setItem(key, value); } catch (e) { fail(e); }
      return;
    }
    cache.set(key, value);
    tx('readwrite', (s) => s.put(value, key)).catch(fail);
  },

  remove(key) {
    cache.delete(key);
    try { userLS.removeItem(key); } catch { /* */ }
    if (db) tx('readwrite', (s) => s.delete(key)).catch(fail);
  },

  // todas as chaves guardadas (para apagar um mundo inteiro)
  keys() {
    const out = new Set(cache.keys());
    try { for (let i = 0; i < userLS.length; i++) out.add(userLS.key(i)); } catch { /* */ }
    return [...out];
  },

  onError(fn) { errorHandler = fn; },
  reportError: fail,
};

// ---------- Cópia do mundo (arquivo .biacraft) ----------

// junta tudo deste aparelho: progresso (IndexedDB) + configurações (userLS)
export function snapshot() {
  const data = {};
  for (const [k, v] of cache) data[k] = v;
  try {
    for (let i = 0; i < userLS.length; i++) {
      const k = userLS.key(i);
      if (k.startsWith(LS_PREFIX)) data[k] = userLS.getItem(k);
    }
  } catch { /* */ }
  return { format: 'biacraft', version: 1, date: new Date().toISOString(), data };
}

async function gzip(text) {
  if (typeof CompressionStream === 'undefined') return new Blob([text], { type: 'application/json' });
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(stream).arrayBuffer()], { type: 'application/gzip' });
}

async function gunzip(blob) {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b) return blob.text(); // não compactado
  if (typeof DecompressionStream === 'undefined') throw new Error('este navegador não consegue abrir arquivos compactados');
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

export async function exportBlob() {
  return gzip(JSON.stringify(snapshot()));
}

export function backupFileName(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `mundo-da-bia-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}h${p(date.getMinutes())}.biacraft`;
}

// baixa o arquivo (no tablet vai para a pasta Downloads)
export async function downloadBackup() {
  const blob = await exportBlob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = backupFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return blob.size;
}

// este aparelho tem algum mundo salvo desta conta?
export function hasLocalWorld() {
  return store.keys().some((k) => /^voxel-realista-(edits|inv|stats)/.test(k));
}

// lê um arquivo .biacraft e devolve o conteúdo já conferido
export async function readBackup(fileOrBlob) {
  let obj;
  try { obj = JSON.parse(await gunzip(fileOrBlob)); } catch (e) { throw new Error('arquivo inválido ou corrompido'); }
  if (!obj || obj.format !== 'biacraft' || typeof obj.data !== 'object') throw new Error('este arquivo não é uma cópia do BiaCraft');
  return obj;
}

// troca tudo deste aparelho pelo conteúdo da cópia (depois é preciso recarregar a página)
export async function restoreBackup(obj) {
  const entries = Object.entries(obj.data).filter(([k, v]) => k.startsWith(LS_PREFIX) && typeof v === 'string');
  const big = entries.filter(([k]) => BIG.test(k));
  const small = entries.filter(([k]) => !BIG.test(k));
  if (db) {
    await tx('readwrite', (s) => { s.clear(); for (const [k, v] of big) s.put(v, k); });
    cache.clear();
    for (const [k, v] of big) cache.set(k, v);
  }
  // configurações: remove as atuais e põe as da cópia
  const old = [];
  for (let i = 0; i < userLS.length; i++) { const k = userLS.key(i); if (k.startsWith(LS_PREFIX)) old.push(k); }
  for (const k of old) if (!(db && BIG.test(k))) userLS.removeItem(k);
  for (const [k, v] of db ? small : entries) userLS.setItem(k, v);
}
