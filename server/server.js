// Servidor multijogador: serve o jogo (pasta dist/) e um WebSocket em /ws.
// Guarda o mundo (semente, tipo, tamanho dos blocos, blocos alterados, baús e fornalhas) em server/data/world.json.
// O jogador conectado há mais tempo é o "anfitrião": simula os animais e o fogo das fornalhas.
//
//   npm run server                      (porta 8787)
//   PORT=9000 TYPE=desert SCALE=0.5 npm run server
//
// Tipos: mixed (variado), normal, plains, desert, mountains e as cidades com relevo real (rio, cuiaba, saopaulo… ver src/maps/regions.json). Tamanho: 1, 0.5 ou 0.25 (metros por bloco).
import './env.js'; // configurações em .env (MP_ACCESS_TOKEN, ADMIN_EMAIL…)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { applyOps } from '../src/invsync.js';
import { initAccounts, userByToken, accessOf } from './accounts.js';
import { handleApi } from './api.js';
import { initCloud } from './cloud.js';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dir, '..', 'dist');
const DATA = process.env.DATA_DIR || path.join(__dir, 'data'); // DATA_DIR: outra pasta (vários mundos)
const FILE = path.join(DATA, 'world.json');
const PORT = +(process.env.PORT || 8787);
const DAY_LENGTH = 1200; // segundos (igual ao cliente)
// contas de jogador (cadastro, teste grátis, pagamento). REQUIRE_LOGIN=0 deixa o multijogador sem conta (rede de casa).
initAccounts(DATA);
initCloud(DATA);
const REQUIRE_LOGIN = process.env.REQUIRE_LOGIN !== '0';

// ---------- mundo ----------
let world = { seed: 20261130, scale: 0.5, type: 'normal', time: 0.3, edits: {}, containers: {}, players: {}, inv: null, markers: [], pvp: false }; // inv: inventário de todos
try { world = { ...world, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { /* mundo novo */ }
if (process.env.SEED) world.seed = +process.env.SEED;
if (process.env.SCALE) world.scale = +process.env.SCALE;
if (process.env.TYPE) world.type = process.env.TYPE;
if (![1, 0.5, 0.25].includes(world.scale)) world.scale = 0.5;
// cidades com relevo real: as de src/maps/regions.json cujo mapa já foi gerado (igual ao menu do jogo)
const CITY_TYPES = (() => {
  const dir = path.join(__dir, '..', 'src', 'maps');
  try { return Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'regions.json'), 'utf8'))).filter((id) => fs.existsSync(path.join(dir, id + '.png'))); } catch { return ['rio', 'cuiaba']; }
})();
if (!['mixed', 'normal', 'plains', 'desert', 'mountains', ...CITY_TYPES].includes(world.type)) world.type = 'normal';

let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(world));
  }, 1500);
}
setInterval(() => { world.time = (world.time + 1 / DAY_LENGTH) % 1; }, 1000);
setInterval(save, 60000);

// ---------- HTTP: arquivos do jogo ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.biacraft': 'application/octet-stream' };
// IPs desta máquina na rede local (o que o anfitrião passa para os amigos)
function lanIps() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  // redes domésticas primeiro
  return out.sort((a, b) => (/^192\.168\./.test(b) - /^192\.168\./.test(a)) || (/^10\./.test(b) - /^10\./.test(a)));
}
// ---------- Jogar pela internet: túnel gratuito da Cloudflare (sem conta) ----------
// Na primeira vez baixa o programa oficial "cloudflared" (github.com/cloudflare/cloudflared) para server/bin.
const BIN_DIR = path.join(__dir, 'bin');
const tunnel = { state: 'off', url: null, error: null, proc: null };
function cfAsset() {
  const a = { x64: 'amd64', arm64: 'arm64', arm: 'arm', ia32: '386' }[process.arch] || 'amd64';
  if (process.platform === 'win32') return { file: `cloudflared-windows-${a}.exe`, exe: 'cloudflared.exe' };
  if (process.platform === 'darwin') return { file: `cloudflared-darwin-${a}.tgz`, exe: 'cloudflared', tgz: true };
  return { file: `cloudflared-linux-${a}`, exe: 'cloudflared' };
}
function findInPath(exe) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const f = path.join(dir, exe);
    try { fs.accessSync(f, fs.constants.X_OK); return f; } catch { /* */ }
  }
  return null;
}
function download(url, dest, hops = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'user-agent': 'craft-game' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 6) { res.resume(); resolve(download(res.headers.location, dest, hops + 1)); return; }
      if (res.statusCode !== 200) { res.resume(); reject(new Error('download falhou (' + res.statusCode + ')')); return; }
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}
async function cloudflaredPath() {
  const { file, exe, tgz } = cfAsset();
  const local = path.join(BIN_DIR, exe);
  if (fs.existsSync(local)) return local;
  const sys = findInPath(exe);
  if (sys) return sys;
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const dest = path.join(BIN_DIR, file);
  console.log('Baixando o cloudflared (só na primeira vez)…');
  await download(`https://github.com/cloudflare/cloudflared/releases/latest/download/${file}`, dest);
  if (tgz) { spawnSync('tar', ['-xzf', dest, '-C', BIN_DIR]); fs.unlinkSync(dest); }
  else if (dest !== local) fs.renameSync(dest, local);
  fs.chmodSync(local, 0o755);
  return local;
}
async function startTunnel() {
  if (tunnel.state === 'on' || tunnel.state === 'starting') return;
  Object.assign(tunnel, { state: 'starting', url: null, error: null });
  try {
    const bin = await cloudflaredPath();
    const proc = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    tunnel.proc = proc;
    const scan = (buf) => {
      const mt = String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (mt && !tunnel.url) { tunnel.url = mt[0]; tunnel.state = 'on'; console.log('Link para jogar pela internet: ' + tunnel.url); }
    };
    proc.stdout.on('data', scan); proc.stderr.on('data', scan);
    proc.on('exit', () => { if (tunnel.proc === proc) Object.assign(tunnel, { state: 'off', url: null, proc: null }); });
    setTimeout(() => { if (tunnel.state === 'starting') { tunnel.error = 'o túnel demorou demais para abrir'; stopTunnel(); } }, 45000);
  } catch (e) {
    Object.assign(tunnel, { state: 'off', error: e.message });
  }
}
function stopTunnel() {
  if (tunnel.proc) tunnel.proc.kill();
  Object.assign(tunnel, { state: 'off', url: null, proc: null });
}
process.on('exit', stopTunnel);
process.on('SIGINT', () => process.exit());
// só o próprio computador pode ligar/desligar o túnel
// pedido do próprio computador (não vale o que chega por túnel ou por proxy, como o Nginx do servidor)
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['cf-connecting-ip'] && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'];

// páginas que podem controlar o servidor pelo navegador do anfitrião: o próprio jogo e o site publicado
const SITE_ORIGINS = ['https://danielsmatos2021.github.io'];
const trustedOrigin = (o) => !o || SITE_ORIGINS.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

const server = http.createServer(async (req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { res.writeHead(400); res.end(); return; }
  // contas, pagamento e painel do admin
  if (await handleApi(req, res, url, SITE_ORIGINS)) return;
  // pré-checagem do Chrome quando um site https (GitHub Pages) chama o servidor em localhost
  if (req.method === 'OPTIONS') {
    const o = req.headers.origin;
    res.writeHead(trustedOrigin(o) ? 204 : 403, trustedOrigin(o) ? {
      'access-control-allow-origin': o || '*',
      'access-control-allow-methods': 'GET, POST',
      'access-control-allow-private-network': 'true',
      'access-control-max-age': '600',
    } : {});
    res.end();
    return;
  }
  if (url.startsWith('/tunnel')) {
    const head = { 'content-type': 'application/json', 'access-control-allow-origin': '*' };
    if (url === '/tunnel/start' || url === '/tunnel/stop') {
      if (req.method !== 'POST' || !isLocal(req) || !trustedOrigin(req.headers.origin && req.headers.origin !== `http://${req.headers.host}` ? req.headers.origin : null)) { res.writeHead(403, head); res.end('{"error":"só no computador do anfitrião"}'); return; }
      if (url === '/tunnel/start') startTunnel(); else stopTunnel();
    }
    res.writeHead(200, head);
    res.end(JSON.stringify({ state: tunnel.state, url: tunnel.url, error: tunnel.error }));
    return;
  }
  if (url === '/info') {
    // usado pela tela "Hospedar" (também quando o jogo roda pelo Vite, por isso o CORS)
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ craft: true, port: PORT, ips: lanIps(), online: players.size, type: world.type, scale: world.scale }));
    return;
  }
  if (url === '/admin') { res.writeHead(302, { location: '/admin.html' }); res.end(); return; }
  let file = path.normalize(path.join(DIST, url === '/' ? 'index.html' : url));
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado. Rode "npm run build" antes de "npm run server".');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, path: '/ws' });
const players = new Map(); // id -> { ws, name, state }
let nextId = 1;
let hostId = 0;
// o mais antigo vira anfitrião; avisa todos quando muda
function pickHost() {
  const h = players.size ? Math.min(...players.keys()) : 0;
  if (h === hostId) return;
  hostId = h;
  if (h) broadcast({ t: 'host', id: h });
}
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = (msg, except = null) => {
  const s = JSON.stringify(msg);
  for (const p of players.values()) if (p.ws !== except && p.ws.readyState === 1) p.ws.send(s);
};
const clean = (t, n) => String(t ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, n).trim();
// aparência: só cores e opções curtas
const cleanLook = (l) => {
  if (!l || typeof l !== 'object') return null;
  const o = {};
  for (const k of ['shirt', 'pants', 'skin', 'hair', 'hairStyle', 'hat']) if (typeof l[k] === 'string' && /^[#\w-]{1,16}$/.test(l[k])) o[k] = l[k];
  return o;
};

// ---------- clima (o servidor sorteia para todos verem o mesmo) ----------
let weatherState = 'clear', weatherT = 300 + Math.random() * 400;
setInterval(() => {
  weatherT -= 5;
  if (weatherT > 0) return;
  if (weatherState === 'clear') { weatherState = Math.random() < 0.25 ? 'storm' : 'rain'; weatherT = 120 + Math.random() * 180; }
  else { weatherState = 'clear'; weatherT = 300 + Math.random() * 420; }
  broadcast({ t: 'weather', w: weatherState });
}, 5000);
// sono: quando todos os jogadores estão deitados, amanhece
const sleeping = new Set();
function checkSleep() {
  for (const k of sleeping) if (!players.has(k)) sleeping.delete(k);
  if (!sleeping.size) return;
  broadcast({ t: 'sleepers', n: sleeping.size, total: players.size });
  if (sleeping.size >= players.size) {
    world.time = 0.265;
    if (weatherState !== 'clear') { weatherState = 'clear'; weatherT = 400; broadcast({ t: 'weather', w: 'clear' }); }
    sleeping.clear();
    broadcast({ t: 'time', time: world.time });
    broadcast({ t: 'wake' });
  }
}

wss.on('connection', (ws) => {
  const id = nextId++;
  let me = null;
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello' && !me) {
      // só entra quem tem conta com acesso (pagou, foi liberado ou ainda está no teste grátis)
      if (REQUIRE_LOGIN) {
        const u = userByToken(m.token);
        const a = u ? accessOf(u) : null;
        if (a !== 'full' && a !== 'trial') {
          send(ws, { t: 'denied', why: !u ? 'Entre na sua conta para jogar no multijogador.' : a === 'blocked' ? 'Esta conta foi bloqueada.' : 'O tempo de teste acabou. Faça o pagamento para continuar jogando.' });
          ws.close();
          return;
        }
      }
      let name = clean(m.name, 20) || 'Jogador ' + id;
      // mesmo nome já conectado: ganha um número (senão os dois dividiriam o mesmo inventário)
      const taken = (n) => [...players.values()].some((p) => p.name.toLowerCase() === n.toLowerCase());
      for (let k = 2; taken(name); k++) name = clean(m.name, 16) + ' ' + k;
      me = { ws, name, state: null, look: cleanLook(m.look) };
      players.set(id, me);
      send(ws, {
        t: 'welcome', id, seed: world.seed, scale: world.scale, type: world.type, time: world.time,
        edits: Object.entries(world.edits), containers: world.containers, inv: world.inv,
        host: hostId || id, name, markers: world.markers, pvp: world.pvp, weather: weatherState,
        me: world.players[name.toLowerCase()] || null, // inventário, vida, fome e posição salvos
        players: [...players].filter(([pid]) => pid !== id).map(([pid, p]) => ({ id: pid, name: p.name, s: p.state, look: p.look })),
      });
      broadcast({ t: 'join', id, name: me.name, look: me.look }, ws);
      pickHost();
      console.log(`+ ${me.name} entrou (${players.size} online)`);
      return;
    }
    if (!me) return;
    if (m.t === 'pos' && Array.isArray(m.s) && m.s.length <= 10) {
      me.state = m.s.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
      broadcast({ t: 'pos', id, s: me.state }, ws);
    } else if (m.t === 'block') {
      const { x, y, z, b } = m;
      if (![x, y, z, b].every(Number.isInteger) || b < 0 || b > 255 || y < 0 || y > 1024) return;
      world.edits[`${x},${y},${z}`] = b;
      broadcast({ t: 'block', x, y, z, b }, ws);
      save();
    } else if (m.t === 'cont') {
      // conteúdo de baú/fornalha (d = null: bloco quebrado)
      if (typeof m.k !== 'string' || !/^-?\d+,-?\d+,-?\d+$/.test(m.k)) return;
      if (m.d === null) delete world.containers[m.k];
      else {
        const d = m.d;
        if (!d || JSON.stringify(d).length > 6000) return;
        if (d.kind === 's') { if (typeof d.text !== 'string' || !Number.isFinite(d.rot)) return; d.text = clean(d.text, 80); }
        else if (!['f', 'c'].includes(d.kind) || !Array.isArray(d.slots) || d.slots.length > 27) return;
        world.containers[m.k] = d;
      }
      broadcast({ t: 'cont', k: m.k, d: m.d }, ws);
      save();
    } else if (m.t === 'inv') {
      // inventário compartilhado: aplica as mudanças na ordem de chegada e manda o resultado para todos
      if (!Array.isArray(m.ops) || m.ops.length > 80 || !Number.isInteger(m.seq) || JSON.stringify(m.ops).length > 20000) return;
      if (!world.inv) world.inv = new Array(36).fill(null);
      applyOps(world.inv, m.ops);
      broadcast({ t: 'inv', slots: world.inv, by: id, seq: m.seq });
      save();
    } else if (m.t === 'pdata') {
      // dados do jogador, guardados pelo nome
      const d = m.d;
      if (!d || typeof d !== 'object' || JSON.stringify(d).length > 20000) return;
      world.players[me.name.toLowerCase()] = { inv: d.inv, stats: d.stats, pos: d.pos, yaw: d.yaw };
      save();
    } else if (m.t === 'mobs') {
      // posições dos animais: só o anfitrião manda
      if (id === hostId && Array.isArray(m.l) && m.l.length <= 100) broadcast({ t: 'mobs', l: m.l }, ws);
    } else if (m.t === 'mobhit') {
      // golpe num animal: vai para o anfitrião decidir
      const h = players.get(hostId);
      if (h && id !== hostId && [m.id, m.dmg, m.x, m.z].every(Number.isFinite)) send(h.ws, { t: 'mobhit', id: m.id, dmg: Math.min(20, m.dmg), x: m.x, z: m.z, from: id });
    } else if (m.t === 'mobkill') {
      // anfitrião avisa quem matou o animal (para ganhar os itens)
      const p = players.get(m.to);
      if (id === hostId && p && typeof m.type === 'string') send(p.ws, { t: 'mobkill', type: m.type });
    } else if (m.t === 'mobfeed') {
      // deu comida a um animal: o anfitrião decide
      const h = players.get(hostId);
      if (h && id !== hostId && Number.isFinite(m.id) && Number.isInteger(m.item)) send(h.ws, { t: 'mobfeed', id: m.id, item: m.item });
    } else if (m.t === 'hurt') {
      // monstro (simulado no anfitrião) atacou outro jogador
      const p = players.get(m.to);
      if (id === hostId && p && Number.isFinite(m.dmg)) send(p.ws, { t: 'hurt', dmg: Math.min(10, m.dmg), x: +m.x || 0, z: +m.z || 0, why: clean(m.why, 60) });
    } else if (m.t === 'pvp') {
      world.pvp = !world.pvp;
      broadcast({ t: 'pvp', on: world.pvp, by: me.name });
      save();
    } else if (m.t === 'pvphit') {
      const p = players.get(m.to);
      if (world.pvp && p && Number.isFinite(m.dmg)) send(p.ws, { t: 'pvphit', from: id, dmg: Math.min(10, m.dmg) });
    } else if (m.t === 'look') {
      me.look = cleanLook(m.look);
      broadcast({ t: 'look', id, look: me.look }, ws);
    } else if (m.t === 'emote') {
      if (['wave', 'dance'].includes(m.k)) broadcast({ t: 'emote', id, k: m.k }, ws);
    } else if (m.t === 'sleep') {
      if (m.on) sleeping.add(id); else sleeping.delete(id);
      checkSleep();
    } else if (m.t === 'marker') {
      // marcadores de lugar, vistos por todos
      if (m.op === 'add' && m.m && [m.m.x, m.m.y, m.m.z].every(Number.isFinite)) {
        const mk = { name: clean(m.m.name, 24), x: m.m.x, y: m.m.y, z: m.m.z };
        if (!mk.name) return;
        world.markers = world.markers.filter((o) => o.name.toLowerCase() !== mk.name.toLowerCase()).slice(-60);
        world.markers.push(mk);
        broadcast({ t: 'marker', op: 'add', m: mk }, ws);
      } else if (m.op === 'del') {
        const n = clean(m.name, 24).toLowerCase();
        world.markers = world.markers.filter((o) => o.name.toLowerCase() !== n);
        broadcast({ t: 'marker', op: 'del', name: n }, ws);
      }
      save();
    } else if (m.t === 'chat') {
      const text = clean(m.text, 200);
      if (text) broadcast({ t: 'chat', name: me.name, text });
    }
  });
  ws.on('close', () => {
    if (!me) return;
    players.delete(id);
    broadcast({ t: 'leave', id });
    pickHost();
    sleeping.delete(id); checkSleep();
    console.log(`- ${me.name} saiu (${players.size} online)`);
  });
});
// horário sincronizado
setInterval(() => broadcast({ t: 'time', time: world.time }), 5000);

server.listen(PORT, () => {
  console.log(`Servidor do BiaCraft em http://localhost:${PORT}  (mundo: ${world.type}, blocos de ${world.scale * 100} cm)`);
  const ips = lanIps();
  console.log('Na mesma rede, os amigos abrem ' + (ips.length ? ips.map((ip) => `http://${ip}:${PORT}`).join('  ou  ') : 'http://SEU-IP:' + PORT));
});
