// Rotas /api: contas, tempo de teste, pagamento e painel do admin.
import * as acc from './accounts.js';
import { cloudInfo, cloudSave, cloudRead, cloudDelete, CLOUD_MAX } from './cloud.js';
import { payWithCard, refreshPayment, mpPublicKey, mpEnabled, webhookSignatureOk } from './payments.js';

const { ApiError } = acc;

// origens (sites) que podem chamar a API de outro endereço, ex.: o jogo no GitHub Pages
const EXTRA_ORIGINS = String(process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
export function corsHeaders(req, siteOrigins) {
  const o = req.headers.origin;
  if (!o || !(siteOrigins.includes(o) || EXTRA_ORIGINS.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o))) return {};
  return {
    'access-control-allow-origin': o,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization, x-device',
    'access-control-max-age': '600',
    vary: 'origin',
  };
}

// IP de quem chamou; atrás de um proxy no próprio servidor (Nginx/Caddy em 127.0.0.1) vale o X-Real-IP/X-Forwarded-For
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
export function clientIp(req) {
  const sock = req.socket.remoteAddress || '?';
  if (!LOOPBACK.has(sock)) return sock;
  const fwd = req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || sock;
}
// limite de tentativas de login/cadastro por IP
const hits = new Map();
function rateLimit(req, key, max, windowMs) {
  const ip = clientIp(req);
  const k = key + '|' + ip;
  const now = Date.now();
  const list = (hits.get(k) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new ApiError(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.');
  list.push(now);
  hits.set(k, list);
}
setInterval(() => { const now = Date.now(); for (const [k, l] of hits) if (!l.some((t) => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();

// corpo binário (arquivo do mundo)
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new ApiError(413, `O mundo ficou grande demais para a nuvem (máximo ${Math.round(limit / 1048576)} MB).`)); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new ApiError(413, 'Dados grandes demais.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) { resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new ApiError(400, 'JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

const bearer = (req) => (String(req.headers.authorization || '').match(/^Bearer\s+(\S+)$/i) || [])[1] || null;
function needUser(req) {
  const u = acc.userByToken(bearer(req));
  if (!u) throw new ApiError(401, 'Sua sessão terminou. Entre de novo.');
  if (u.blocked) throw new ApiError(403, 'Esta conta foi bloqueada.');
  return u;
}
function needAdmin(req) {
  const u = needUser(req);
  if (!u.admin) throw new ApiError(403, 'Só administradores.');
  return u;
}

// devolve true se tratou a requisição
export async function handleApi(req, res, url, siteOrigins) {
  if (!url.startsWith('/api/')) return false;
  const head = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...corsHeaders(req, siteOrigins) };
  if (req.method === 'OPTIONS') { res.writeHead(204, head); res.end(); return true; }
  const ok = (data, status = 200) => { res.writeHead(status, head); res.end(JSON.stringify(data)); };
  try {
    const route = req.method + ' ' + url;
    let m;
    if (route === 'GET /api/config') {
      ok({ accounts: true, price: acc.PRICE, trialMinutes: acc.TRIAL_SEC / 60, mpPublicKey: mpPublicKey(), payments: mpEnabled() });
    } else if (route === 'POST /api/auth/register') {
      rateLimit(req, 'register', 8, 3600e3);
      const { user, token } = await acc.register(await readBody(req));
      console.log(`+ conta nova: ${user.email}`);
      ok({ token, user: acc.publicUser(user) }, 201);
    } else if (route === 'POST /api/auth/login') {
      rateLimit(req, 'login', 12, 600e3);
      const { user, token } = await acc.login(await readBody(req));
      if (user.blocked) throw new ApiError(403, 'Esta conta foi bloqueada. Fale com o administrador.');
      ok({ token, user: acc.publicUser(user) });
    } else if (route === 'POST /api/auth/logout') {
      if (bearer(req)) acc.logout(bearer(req));
      ok({ ok: true });
    } else if (route === 'GET /api/me') {
      ok({ user: acc.publicUser(needUser(req)) });
    } else if (route === 'POST /api/heartbeat') {
      const u = needUser(req);
      const body = await readBody(req);
      acc.heartbeat(u, body.seconds);
      ok({ user: acc.publicUser(u) });
    // ---------- mundo na nuvem ----------
    } else if (route === 'GET /api/cloud') {
      ok(cloudInfo(needUser(req)));
    } else if (route === 'POST /api/cloud') {
      const u = needUser(req);
      rateLimit(req, 'cloud', 60, 3600e3);
      const info = cloudSave(u, await readRaw(req, CLOUD_MAX), req.headers['x-device']);
      console.log(`☁ ${u.email} salvou o mundo na nuvem (${Math.round(info.size / 1024)} KB)`);
      ok(info);
    } else if (route === 'GET /api/cloud/file') {
      const buf = cloudRead(needUser(req));
      res.writeHead(200, { ...head, 'content-type': 'application/octet-stream', 'content-length': buf.length });
      res.end(buf);
    } else if (route === 'POST /api/cloud/delete') {
      cloudDelete(needUser(req));
      ok({ exists: false });
    } else if (route === 'POST /api/pay/card') {
      const u = needUser(req);
      rateLimit(req, 'pay', 10, 3600e3);
      if (u.paid) { ok({ status: 'approved', message: 'Você já pagou. Bom jogo!', user: acc.publicUser(u) }); return true; }
      const r = await payWithCard(u, await readBody(req));
      console.log(`$ pagamento ${r.id} de ${u.email}: ${r.status}`);
      ok({ ...r, user: acc.publicUser(u) });
    } else if (url === '/api/mp/webhook') {
      // notificação do Mercado Pago (POST com JSON ou com ?data.id=…&type=payment)
      const q = new URL(req.url, 'http://x').searchParams;
      const body = req.method === 'POST' ? await readBody(req).catch(() => ({})) : {};
      const type = body.type || q.get('type') || q.get('topic');
      const id = body.data?.id || q.get('data.id') || q.get('id');
      if ((type === 'order' || type === 'payment') && id && /^[A-Za-z0-9]{5,40}$/.test(String(id))) {
        if (!webhookSignatureOk(req, q.get('data.id') || id)) { ok({ error: 'assinatura inválida' }, 401); return true; }
        const p = await refreshPayment(String(id)).catch((e) => { console.warn('webhook', e.message); return null; });
        if (p) console.log(`$ webhook: pagamento ${p.id} → ${p.status}`);
      }
      ok({ ok: true });
    // ---------- admin ----------
    } else if (route === 'GET /api/admin/summary') {
      needAdmin(req);
      ok(acc.summary());
    } else if (route === 'GET /api/admin/users') {
      needAdmin(req);
      ok({ users: acc.listUsers() });
    } else if (route === 'GET /api/admin/payments') {
      needAdmin(req);
      ok({ payments: acc.listPayments() });
    } else if (req.method === 'POST' && (m = url.match(/^\/api\/admin\/users\/([\w-]{8,64})$/))) {
      const admin = needAdmin(req);
      const body = await readBody(req);
      if (body.action === 'delete' && m[1] !== admin.id) { const target = acc.userById(m[1]); if (target) cloudDelete(target); }
      const user = acc.adminAction(admin, m[1], String(body.action || ''), body.value);
      console.log(`* admin ${admin.email}: ${body.action} → ${m[1]}`);
      ok({ user });
    } else if (req.method === 'POST' && (m = url.match(/^\/api\/admin\/payments\/([A-Za-z0-9]{5,40})\/refresh$/))) {
      needAdmin(req);
      ok({ payment: await refreshPayment(m[1]) });
    } else {
      ok({ error: 'Rota não encontrada.' }, 404);
    }
  } catch (e) {
    if (!(e instanceof ApiError)) console.error('API', e);
    ok({ error: e instanceof ApiError ? e.message : 'Erro no servidor. Tente de novo.' }, e.status || 500);
  }
  return true;
}
