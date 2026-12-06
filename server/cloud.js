// Mundo na nuvem: cada conta guarda UMA cópia dos seus saves (o mesmo arquivo .biacraft do botão "Salvar cópia",
// JSON compactado com gzip) em server/data/cloud/<id da conta>.biacraft. Salvar de novo substitui a anterior.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ApiError, save } from './accounts.js';

export const CLOUD_MAX = +(process.env.CLOUD_MAX_MB || 30) * 1024 * 1024; // tamanho máximo do arquivo enviado
let DIR = null;
export function initCloud(dataDir) { DIR = path.join(dataDir, 'cloud'); }
const fileOf = (u) => path.join(DIR, u.id.replace(/[^\w-]/g, '') + '.biacraft');

// confere que é mesmo uma cópia do BiaCraft e tira um resumo (nomes dos mundos) para mostrar ao jogador
function inspect(buf) {
  let text;
  try {
    text = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf, { maxOutputLength: 300 * 1024 * 1024 }).toString('utf8') : buf.toString('utf8');
  } catch { throw new ApiError(400, 'Arquivo do mundo corrompido.'); }
  let obj;
  try { obj = JSON.parse(text); } catch { throw new ApiError(400, 'Arquivo do mundo inválido.'); }
  if (!obj || obj.format !== 'biacraft' || typeof obj.data !== 'object' || Array.isArray(obj.data)) throw new ApiError(400, 'Isto não é um mundo do BiaCraft.');
  for (const [k, v] of Object.entries(obj.data)) {
    if (!k.startsWith('voxel-realista-') || typeof v !== 'string') throw new ApiError(400, 'Arquivo do mundo inválido.');
  }
  const worlds = ['Mundo principal'];
  try {
    for (const w of JSON.parse(obj.data['voxel-realista-worlds'] || '[]')) if (w && w.name) worlds.push(String(w.name).slice(0, 30));
  } catch { /* */ }
  return { worlds: worlds.slice(0, 50), date: obj.date };
}

export function cloudInfo(u) {
  return u.cloud && fs.existsSync(fileOf(u)) ? { exists: true, ...u.cloud } : { exists: false };
}

export function cloudSave(u, buf, device) {
  if (!buf.length) throw new ApiError(400, 'Nada para salvar.');
  const meta = inspect(buf);
  fs.mkdirSync(DIR, { recursive: true });
  const f = fileOf(u), tmp = f + '.tmp';
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, f);
  u.cloud = { savedAt: Date.now(), size: buf.length, worlds: meta.worlds, device: String(device || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 60) };
  save();
  return cloudInfo(u);
}

export function cloudRead(u) {
  if (!cloudInfo(u).exists) throw new ApiError(404, 'Você ainda não tem mundo salvo na nuvem.');
  return fs.readFileSync(fileOf(u));
}

export function cloudDelete(u) {
  try { fs.unlinkSync(fileOf(u)); } catch { /* */ }
  delete u.cloud;
  save();
}
