// Contas de jogador: cadastro, login (sessões), tempo de teste, pagamento e liberação pelo admin.
// Tudo fica em server/data/accounts.json (gravação atômica: arquivo temporário + rename).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const TRIAL_SEC = Math.round(+(process.env.TRIAL_MINUTES || 30) * 60);
export const PRICE = Math.round(+(process.env.PRICE || 10.9) * 100) / 100;
const SESSION_DAYS = 60;

let FILE = null;
let db = { users: {}, sessions: {}, payments: {} };
let saveT = null;

export function initAccounts(dataDir) {
  FILE = path.join(dataDir, 'accounts.json');
  try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { /* banco novo */ }
  // apaga sessões vencidas
  const now = Date.now();
  for (const [k, s] of Object.entries(db.sessions)) if (s.expires < now || !db.users[s.userId]) delete db.sessions[k];
  // ADMIN_EMAIL: essa conta vira administradora (se já existir; senão, ao se cadastrar)
  const adm = adminEmail();
  if (adm) for (const u of Object.values(db.users)) if (u.email === adm && !u.admin) { u.admin = true; save(); }
}

function adminEmail() { return String(process.env.ADMIN_EMAIL || '').trim().toLowerCase(); }

export function save(now = false) {
  clearTimeout(saveT);
  const write = () => {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, FILE);
  };
  if (now) write(); else saveT = setTimeout(write, 800);
}
process.on('exit', () => { if (saveT && FILE) save(true); });

// ---------- senhas ----------
const scrypt = (pass, salt) => new Promise((res, rej) => crypto.scrypt(pass, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));
async function hashPassword(pass) {
  const salt = crypto.randomBytes(16);
  return 'scrypt$' + salt.toString('base64') + '$' + (await scrypt(pass, salt)).toString('base64');
}
async function checkPassword(pass, stored) {
  const [, salt, key] = String(stored).split('$');
  if (!salt || !key) return false;
  const a = await scrypt(pass, Buffer.from(salt, 'base64'));
  const b = Buffer.from(key, 'base64');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- validação ----------
export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const cleanText = (t, n) => String(t ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const normEmail = (e) => String(e ?? '').trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function findByEmail(email) {
  return Object.values(db.users).find((u) => u.email === email) || null;
}

// ---------- situação da conta ----------
// full: pode jogar à vontade (pagou, foi liberado ou é admin) · trial: ainda no teste · expired: teste acabou · blocked
export function accessOf(u) {
  if (u.blocked) return 'blocked';
  if (u.admin || u.paid || u.released) return 'full';
  return u.playedSec < TRIAL_SEC ? 'trial' : 'expired';
}
export function publicUser(u) {
  const access = accessOf(u);
  return {
    id: u.id, name: u.name, email: u.email, admin: !!u.admin,
    access, paid: !!u.paid, released: !!u.released,
    trialSec: TRIAL_SEC, playedSec: Math.floor(u.playedSec),
    remainingSec: access === 'full' ? null : Math.max(0, Math.floor(TRIAL_SEC - u.playedSec)),
    price: PRICE,
  };
}
// visão do admin: inclui datas e pagamentos
export function adminUser(u) {
  return {
    ...publicUser(u),
    blocked: !!u.blocked, createdAt: u.createdAt, lastSeen: u.lastSeen, paidAt: u.paidAt || null,
    releasedAt: u.releasedAt || null, releasedBy: u.releasedBy || null, note: u.note || '', cloud: u.cloud || null,
    payments: Object.values(db.payments).filter((p) => p.userId === u.id).sort((a, b) => b.createdAt - a.createdAt),
  };
}

// ---------- cadastro e login ----------
export async function register({ name, email, password }) {
  name = cleanText(name, 20);
  email = normEmail(email);
  password = String(password ?? '');
  if (name.length < 2) throw new ApiError(400, 'Escreva um nome com pelo menos 2 letras.');
  if (!EMAIL_RE.test(email) || email.length > 120) throw new ApiError(400, 'E-mail inválido.');
  if (password.length < 6 || password.length > 200) throw new ApiError(400, 'A senha precisa ter pelo menos 6 caracteres.');
  if (findByEmail(email)) throw new ApiError(409, 'Já existe uma conta com este e-mail. Faça login.');
  const id = crypto.randomUUID();
  const now = Date.now();
  db.users[id] = {
    id, name, email, pass: await hashPassword(password), createdAt: now, lastSeen: now,
    playedSec: 0, paid: false, released: false, blocked: false, admin: email === adminEmail(),
  };
  save();
  return { user: db.users[id], token: newSession(id) };
}

export async function login({ email, password }) {
  const u = findByEmail(normEmail(email));
  // compara mesmo sem usuário, para não revelar quais e-mails existem pelo tempo de resposta
  const ok = await checkPassword(String(password ?? ''), u ? u.pass : 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA');
  if (!u || !ok) throw new ApiError(401, 'E-mail ou senha incorretos.');
  u.lastSeen = Date.now();
  save();
  return { user: u, token: newSession(u.id) };
}

const tokenKey = (t) => crypto.createHash('sha256').update(String(t)).digest('base64url');
function newSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.sessions[tokenKey(token)] = { userId, createdAt: Date.now(), expires: Date.now() + SESSION_DAYS * 864e5 };
  save();
  return token;
}
export function logout(token) {
  delete db.sessions[tokenKey(token)];
  save();
}
// usuário dono do token (ou null)
export function userByToken(token) {
  if (!token) return null;
  const s = db.sessions[tokenKey(token)];
  if (!s || s.expires < Date.now()) return null;
  return db.users[s.userId] || null;
}

// ---------- tempo de jogo ----------
// O jogo manda a cada ~30 s quantos segundos jogou. O servidor nunca conta mais do que o tempo real passado
// desde o último aviso (com folga), então não dá para "pular" o teste mandando números grandes.
export function heartbeat(u, seconds) {
  const now = Date.now();
  const since = u.lastBeat ? (now - u.lastBeat) / 1000 : 60;
  const add = Math.max(0, Math.min(+seconds || 0, since + 5, 120));
  u.lastBeat = now;
  u.lastSeen = now;
  if (accessOf(u) === 'trial' || accessOf(u) === 'expired') u.playedSec = Math.min(TRIAL_SEC, u.playedSec + add);
  else u.playedSec += add; // só para estatística
  save();
}

// ---------- pagamentos ----------
export function recordPayment(userId, p) {
  const prev = db.payments[p.id] || {};
  db.payments[p.id] = { ...prev, ...p, userId, createdAt: prev.createdAt || Date.now(), updatedAt: Date.now() };
  const u = db.users[userId];
  if (u && p.status === 'approved' && !u.paid) { u.paid = true; u.paidAt = Date.now(); }
  save();
  return db.payments[p.id];
}
export function userById(id) { return db.users[id] || null; }
export function paymentById(id) { return db.payments[id] || null; }

// ---------- admin ----------
export function listUsers() {
  return Object.values(db.users).sort((a, b) => b.createdAt - a.createdAt).map(adminUser);
}
export function listPayments() {
  return Object.values(db.payments).sort((a, b) => b.createdAt - a.createdAt).map((p) => ({
    ...p, userName: db.users[p.userId]?.name || '?', userEmail: db.users[p.userId]?.email || '?',
  }));
}
export function summary() {
  const users = Object.values(db.users);
  const by = (a) => users.filter((u) => accessOf(u) === a).length;
  const approved = Object.values(db.payments).filter((p) => p.status === 'approved');
  return {
    users: users.length,
    paid: users.filter((u) => u.paid).length,
    released: users.filter((u) => u.released && !u.paid).length,
    trial: by('trial'), expired: by('expired'), blocked: by('blocked'),
    revenue: Math.round(approved.reduce((s, p) => s + (+p.amount || 0), 0) * 100) / 100,
    approvedPayments: approved.length,
    price: PRICE, trialMinutes: TRIAL_SEC / 60,
  };
}
export function adminAction(admin, id, action, value) {
  const u = db.users[id];
  if (!u) throw new ApiError(404, 'Usuário não encontrado.');
  const now = Date.now();
  switch (action) {
    case 'release': u.released = true; u.releasedAt = now; u.releasedBy = admin.email; break;
    case 'unrelease': u.released = false; u.releasedAt = null; u.releasedBy = null; break;
    case 'block':
      if (u.id === admin.id) throw new ApiError(400, 'Você não pode bloquear a sua própria conta.');
      u.blocked = true;
      for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k]; // derruba as sessões
      break;
    case 'unblock': u.blocked = false; break;
    case 'resetTrial': u.playedSec = 0; break;
    case 'setPaid': u.paid = true; u.paidAt = now; break; // pagamento confirmado por fora (ex.: PIX manual)
    case 'unsetPaid': u.paid = false; u.paidAt = null; break;
    case 'makeAdmin': u.admin = true; break;
    case 'removeAdmin':
      if (u.id === admin.id) throw new ApiError(400, 'Você não pode tirar o seu próprio acesso de admin.');
      u.admin = false; break;
    case 'note': u.note = cleanText(value, 300); break;
    case 'delete':
      if (u.id === admin.id) throw new ApiError(400, 'Você não pode apagar a sua própria conta.');
      for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k];
      delete db.users[id];
      save();
      return null;
    default: throw new ApiError(400, 'Ação desconhecida.');
  }
  save();
  return adminUser(u);
}
