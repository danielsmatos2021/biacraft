// Painel do admin: usuários (liberar, bloquear, zerar teste…) e pagamentos do Mercado Pago.
const API = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'biacraft-session'; // mesma sessão do jogo
const $ = (s) => document.querySelector(s);
let token = localStorage.getItem(TOKEN_KEY);
let users = [];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
const date = (t) => (t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const dur = (s) => { s = Math.floor(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };
const PAY_STATUS = { approved: 'aprovado', rejected: 'recusado', in_process: 'em análise', pending: 'pendente', authorized: 'autorizado', cancelled: 'cancelado', refunded: 'devolvido', charged_back: 'estornado' };

async function api(path, body) {
  const res = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Erro ' + res.status); e.status = res.status; throw e; }
  return data;
}
function toast(t) {
  const el = $('#toast');
  el.textContent = t; el.style.display = 'block';
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.style.display = 'none'; }, 2600);
}

// ---------- login ----------
function showLogin(msg = '') {
  $('#app').style.display = 'none';
  $('#login').style.display = 'flex';
  $('#login .msg').textContent = msg;
}
$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  try {
    const r = await api('/api/auth/login', f);
    if (!r.user.admin) { showLogin('Esta conta não é de administrador.'); return; }
    token = r.token; localStorage.setItem(TOKEN_KEY, token);
    start();
  } catch (err) { showLogin(err.message); }
});
$('#logout').onclick = async () => {
  try { await api('/api/auth/logout', {}); } catch { /* */ }
  localStorage.removeItem(TOKEN_KEY); token = null;
  showLogin();
};

// ---------- painel ----------
async function start() {
  if (!token) { showLogin(); return; }
  try {
    const { user } = await api('/api/me');
    if (!user.admin) { showLogin('Esta conta não é de administrador.'); return; }
    $('#me').textContent = user.email;
  } catch (e) { showLogin(e.status === 401 ? '' : e.message); return; }
  $('#login').style.display = 'none';
  $('#app').style.display = 'block';
  await refresh();
}
async function refresh() {
  try {
    const [s, u] = await Promise.all([api('/api/admin/summary'), api('/api/admin/users')]);
    users = u.users;
    renderCards(s);
    renderUsers();
    if ($('#tab-payments').style.display !== 'none') await loadPayments();
  } catch (e) { if (e.status === 401 || e.status === 403) showLogin(e.message); else toast(e.message); }
}

function renderCards(s) {
  const c = (label, v) => `<div class="card"><span>${label}</span><b>${v}</b></div>`;
  $('#cards').innerHTML = c('Usuários', s.users) + c('Pagaram', s.paid) + c('Liberados', s.released)
    + c('Em teste', s.trial) + c('Teste acabou', s.expired) + c('Receita', money(s.revenue))
    + `<div class="card"><span>Preço · teste</span><b style="font-size:18px">${money(s.price)} · ${s.trialMinutes} min</b></div>`;
}

function badges(u) {
  const out = [];
  if (u.admin) out.push('<span class="badge b-admin">admin</span>');
  if (u.blocked) out.push('<span class="badge b-blocked">bloqueado</span>');
  if (u.paid) out.push('<span class="badge b-paid">pagou</span>');
  if (u.released) out.push('<span class="badge b-released">liberado</span>');
  if (!u.blocked && u.access === 'trial') out.push(`<span class="badge b-trial">teste · ${dur(u.remainingSec)} restantes</span>`);
  if (!u.blocked && u.access === 'expired') out.push('<span class="badge b-expired">teste acabou</span>');
  return out.join(' ');
}
function matches(u) {
  const q = $('#q').value.trim().toLowerCase();
  if (q && !(u.name.toLowerCase().includes(q) || u.email.includes(q))) return false;
  const f = $('#filter').value;
  if (f === 'paid') return u.paid;
  if (f === 'released') return u.released;
  if (f === 'admin') return u.admin;
  if (f === 'blocked') return u.blocked;
  if (f) return u.access === f;
  return true;
}
function renderUsers() {
  const list = users.filter(matches);
  $('#users').innerHTML = list.length ? list.map((u) => {
    const acts = [];
    if (!u.paid && !u.released) acts.push(['release', 'Liberar para jogar', 'primary']);
    if (u.released) acts.push(['unrelease', 'Tirar liberação', '']);
    if (!u.paid && !u.admin && u.playedSec > 0) acts.push(['resetTrial', 'Zerar teste', '']);
    acts.push(u.blocked ? ['unblock', 'Desbloquear', ''] : ['block', 'Bloquear', 'danger']);
    acts.push(u.admin ? ['removeAdmin', 'Tirar admin', ''] : ['makeAdmin', 'Tornar admin', '']);
    acts.push(['delete', 'Apagar', 'danger']);
    const lastPay = u.payments[0];
    return `<tr data-id="${esc(u.id)}">
      <td><b>${esc(u.name)}</b><small>${esc(u.email)}</small>${u.note ? `<small>📝 ${esc(u.note)}</small>` : ''}${u.cloud ? `<small>☁️ nuvem: ${date(u.cloud.savedAt)} · ${Math.max(1, Math.round(u.cloud.size / 1024))} KB</small>` : ''}</td>
      <td>${badges(u)}${u.released && u.releasedBy ? `<small>por ${esc(u.releasedBy)}</small>` : ''}${lastPay && !u.paid ? `<small>últ. pagamento: ${PAY_STATUS[lastPay.status] || esc(lastPay.status)}</small>` : ''}</td>
      <td class="num hide-sm">${dur(u.playedSec)}</td>
      <td class="num hide-sm">${date(u.createdAt)}</td>
      <td class="num hide-sm">${date(u.lastSeen)}</td>
      <td><div class="acts">${acts.map(([a, t, c]) => `<button data-a="${a}" class="${c}">${t}</button>`).join('')}<button data-a="note">Nota</button></div></td>
    </tr>`;
  }).join('') : '<tr><td colspan="6" class="empty">Nenhum usuário encontrado.</td></tr>';
}
const CONFIRM = {
  block: 'Bloquear este usuário? Ele sai do jogo e não consegue mais entrar.',
  delete: 'Apagar esta conta para sempre? Os pagamentos continuam registrados.',
  makeAdmin: 'Dar acesso de administrador a este usuário?',
  unrelease: 'Tirar a liberação? Se ele não pagou, o jogo para quando o teste acabar.',
};
$('#users').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b) return;
  const id = b.closest('tr').dataset.id;
  const u = users.find((x) => x.id === id);
  const action = b.dataset.a;
  let value;
  if (action === 'note') {
    value = prompt('Nota sobre ' + u.name + ' (só o admin vê):', u.note || '');
    if (value === null) return;
  } else if (CONFIRM[action] && !confirm(`${u.name} (${u.email})\n\n${CONFIRM[action]}`)) return;
  b.disabled = true;
  try {
    const r = await api('/api/admin/users/' + encodeURIComponent(id), { action, value });
    toast({ release: 'Usuário liberado para jogar ✅', delete: 'Conta apagada' }[action] || 'Pronto!');
    if (r.user) users = users.map((x) => (x.id === id ? r.user : x)); else users = users.filter((x) => x.id !== id);
    renderUsers();
    api('/api/admin/summary').then(renderCards).catch(() => {});
  } catch (err) { toast(err.message); b.disabled = false; }
});
$('#q').addEventListener('input', renderUsers);
$('#filter').addEventListener('change', renderUsers);
$('#reload').onclick = refresh;

// ---------- pagamentos ----------
async function loadPayments() {
  const { payments } = await api('/api/admin/payments');
  $('#payments').innerHTML = payments.length ? payments.map((p) => `<tr>
    <td class="num">${date(p.createdAt)}</td>
    <td>${esc(p.userName)}<small>${esc(p.userEmail)}</small></td>
    <td class="num">${money(p.amount)}</td>
    <td><span class="badge b-${esc(p.status)}">${PAY_STATUS[p.status] || esc(p.status)}</span><small>${esc(p.statusDetail || '')}</small></td>
    <td class="hide-sm">${esc(p.method || '')} ${p.last4 ? '•••• ' + esc(p.last4) : ''}</td>
    <td class="num hide-sm">${esc(p.id)}</td>
    <td>${p.status !== 'approved' ? `<button data-id="${esc(p.id)}">Verificar</button>` : ''}</td>
  </tr>`).join('') : '<tr><td colspan="7" class="empty">Nenhum pagamento ainda.</td></tr>';
}
$('#payments').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-id]');
  if (!b) return;
  b.disabled = true;
  try {
    const r = await api(`/api/admin/payments/${b.dataset.id}/refresh`, {});
    toast('Situação no Mercado Pago: ' + (PAY_STATUS[r.payment?.status] || r.payment?.status || '?'));
    await refresh();
  } catch (err) { toast(err.message); b.disabled = false; }
});

document.querySelectorAll('header nav button').forEach((b) => {
  b.onclick = async () => {
    document.querySelectorAll('header nav button').forEach((x) => x.classList.toggle('on', x === b));
    $('#tab-users').style.display = b.dataset.tab === 'users' ? '' : 'none';
    $('#tab-payments').style.display = b.dataset.tab === 'payments' ? '' : 'none';
    if (b.dataset.tab === 'payments') { try { await loadPayments(); } catch (e) { toast(e.message); } }
  };
});

start();
