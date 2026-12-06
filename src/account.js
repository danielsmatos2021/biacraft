// Conta do jogador: cadastro/login antes de jogar, 30 minutos de teste grátis e pagamento único
// (cartão pelo Checkout Transparente do Mercado Pago — o "Card Payment Brick").
//
// Endereço da API: VITE_API_URL na hora de compilar (ex.: jogo no GitHub Pages falando com o servidor na nuvem);
// sem ele, a API é o próprio endereço de onde o jogo foi aberto.
import { switchUser } from './userspace.js';
import { store, exportBlob, readBackup, restoreBackup, hasLocalWorld } from './storage.js';

const API = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'biacraft-session';
const CACHE_KEY = 'biacraft-account'; // última situação conhecida (para jogar sem internet quem já pagou)
const BEAT_SEC = 30;
const JUST_LOGGED = 'biacraft-just-logged'; // acabou de entrar: oferece o mundo da nuvem (sobrevive ao recarregar)

const $ = (s, el = document) => el.querySelector(s);
const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtSize = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
const fmtDate = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// nome curto do aparelho, para o jogador saber de onde veio o mundo da nuvem
function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'celular Android' : 'tablet Android')
    : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'navegador';
  return os;
}
const money = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',');

const CSS = `
#acc { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center; padding: 16px;
  background: radial-gradient(ellipse at center, rgba(28,42,54,0.96), rgba(7,10,14,0.98)); overflow-y: auto; user-select: text; }
#acc .card { width: min(440px, 100%); background: rgba(15,22,30,0.92); border: 1px solid rgba(255,255,255,0.12); border-radius: 16px;
  padding: 24px 26px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 20px 60px rgba(0,0,0,0.5); margin: auto; }
#acc h1 { font-weight: 300; letter-spacing: 0.3em; font-size: 32px; margin: 0; text-transform: uppercase; text-align: center; }
#acc h2 { margin: 0; font-size: 20px; text-align: center; }
#acc .sub { text-align: center; opacity: 0.7; font-size: 14px; margin-top: -8px; }
#acc .tabs { display: flex; border: 1px solid rgba(255,255,255,0.15); border-radius: 10px; overflow: hidden; }
#acc .tabs button { flex: 1; border: 0; border-radius: 0; background: transparent; opacity: 0.6; padding: 9px; margin: 0; }
#acc .tabs button.on { background: rgba(255,255,255,0.12); opacity: 1; }
#acc form { display: flex; flex-direction: column; gap: 10px; }
#acc label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; opacity: 0.9; }
#acc input { font: inherit; font-size: 16px; padding: 10px 12px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.22); background: #0e151c; color: inherit; }
#acc input:focus { outline: 2px solid #5aa56a; border-color: transparent; }
#acc .go { background: #3d7a4a; border-color: #5aa56a; font-size: 17px; padding: 12px; margin-top: 4px; }
#acc .go:hover { background: #4a8f58; }
#acc .go:disabled { opacity: 0.6; cursor: wait; }
#acc .msg { min-height: 1.2em; font-size: 14px; text-align: center; }
#acc .msg.err { color: #ff8f8f; } #acc .msg.ok { color: #8fe39f; }
#acc .info { font-size: 13px; opacity: 0.75; text-align: center; line-height: 1.5; }
#acc .price { text-align: center; font-size: 34px; font-weight: 600; color: #8fe39f; }
#acc .price small { display: block; font-size: 13px; font-weight: 400; color: #eef2f5; opacity: 0.7; }
#acc .links { display: flex; justify-content: center; gap: 16px; font-size: 13px; }
#acc .links button { background: none; border: 0; padding: 0; color: #9cf; text-decoration: underline; }
#acc #acc-brick { min-height: 120px; }
#acc-timer { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 9; display: none; pointer-events: none;
  background: rgba(10,14,18,0.6); backdrop-filter: blur(4px); border-radius: 20px; padding: 5px 14px; font-size: 14px; }
#acc-timer.low { background: rgba(140,30,30,0.75); }
#acc-who { font-size: 13px; opacity: 0.8; display: flex; gap: 10px; align-items: center; justify-content: center; }
#acc-who button { padding: 3px 10px; font-size: 12px; }
#acc .choice { display: flex; flex-direction: column; gap: 10px; }
#acc .choice button { text-align: left; padding: 12px 14px; line-height: 1.4; }
#acc .choice button b { display: block; font-size: 16px; }
#acc .choice button small { opacity: 0.7; }
#acc .choice button.rec { border-color: #5aa56a; background: rgba(61,122,74,0.35); }
`;

class Account {
  constructor() {
    this.token = null;
    this.user = null;
    this.config = null;
    this.offline = false;
    this.pending = 0; // segundos jogados ainda não enviados
    this.remaining = null; // teste: segundos restantes (contagem local, corrigida pelo servidor)
    this.started = false;
    this.pauseHandlers = [];
    this.brick = null;
    this.waitUser = null;
    try { this.token = localStorage.getItem(TOKEN_KEY); } catch { /* */ }
  }

  // ---------- comunicação com o servidor ----------
  async api(pathName, body, method) {
    const res = await fetch(API + pathName, {
      method: method || (body ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', ...(this.token ? { authorization: 'Bearer ' + this.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'Erro ' + res.status); e.status = res.status; throw e; }
    return data;
  }
  setUser(u) {
    this.user = u;
    this.remaining = u.access === 'full' ? null : u.remainingSec;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ user: u, at: Date.now() })); } catch { /* */ }
    this.renderWho();
  }
  setToken(t) {
    this.token = t;
    try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* */ }
  }
  canPlay() {
    if (!this.user) return false;
    if (this.user.access === 'full') return true;
    return this.user.access === 'trial' && this.remaining > 0;
  }

  // ---------- antes do jogo: entra na conta ----------
  // resolve quando o jogador pode jogar (conta com acesso ou ainda com tempo de teste)
  async ensure() {
    this.mount();
    try {
      this.config = await this.api('/api/config');
    } catch {
      // sem servidor: só quem já tem acesso completo guardado no aparelho joga (sem internet)
      const cached = this.cachedUser();
      if (this.token && cached && cached.access === 'full') {
        this.offline = true;
        this.user = cached;
        await this.openUserSpace();
        this.renderWho();
        this.startClock();
        return;
      }
      await this.showError('Não consegui falar com o servidor do jogo. Confira a internet e tente de novo.');
      return this.ensure();
    }
    if (this.token) {
      try { this.setUser((await this.api('/api/me')).user); } catch (e) { if (e.status === 401 || e.status === 403) this.setToken(null); }
    }
    if (!this.user || !this.token) await this.showAuth();
    // cada conta tem o próprio mundo: abre o espaço de saves dela (recarrega se trocou de conta)
    await this.openUserSpace();
    // acabou de entrar e tem mundo na nuvem: pergunta qual jogar
    if (sessionStorage.getItem(JUST_LOGGED)) {
      try { sessionStorage.removeItem(JUST_LOGGED); } catch { /* */ }
      await this.offerCloud();
    }
    if (!this.canPlay()) await this.showPaywall();
    this.startClock();
  }
  // ---------- mundo na nuvem ----------
  cloudInfo() { return this.api('/api/cloud'); }
  async cloudUpload() {
    const blob = await exportBlob();
    const res = await fetch(API + '/api/cloud', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', authorization: 'Bearer ' + this.token, 'x-device': deviceName() },
      body: blob,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro ' + res.status);
    return data;
  }
  // baixa o mundo da nuvem e troca o deste aparelho por ele (depois é preciso recarregar a página)
  async cloudRestore() {
    const res = await fetch(API + '/api/cloud/file', { headers: { authorization: 'Bearer ' + this.token } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Erro ' + res.status);
    const obj = await readBackup(await res.blob());
    await store.init();
    await restoreBackup(obj);
  }
  // ao entrar: "jogar o mundo da nuvem" ou "jogar o deste aparelho"
  async offerCloud() {
    let info;
    try { info = await this.cloudInfo(); } catch { return; }
    if (!info.exists) return;
    await store.init();
    const local = hasLocalWorld();
    const worlds = (info.worlds || []).map(escapeHtml).join(', ');
    return new Promise((resolve) => {
      const box = this.open(`
        <h2>☁️ Você tem um mundo na nuvem!</h2>
        <div class="info">Salvo em <b>${fmtDate(info.savedAt)}</b>${info.device ? ' no ' + escapeHtml(info.device) : ''} · ${fmtSize(info.size)}<br>${worlds}</div>
        <div class="choice">
          <button data-c="cloud" class="${local ? '' : 'rec'}"><b>☁️ Baixar e jogar o mundo da nuvem</b>
            <small>${local ? 'O mundo que está neste aparelho será trocado pelo da nuvem.' : 'Este aparelho ainda não tem mundo seu.'}</small></button>
          <button data-c="local" class="${local ? 'rec' : ''}"><b>📱 Jogar o mundo deste aparelho</b>
            <small>${local ? 'Continua de onde parou aqui. O mundo da nuvem fica guardado.' : 'Começa um mundo novo. O da nuvem fica guardado.'}</small></button>
        </div>
        <div class="msg"></div>`);
      const msg = $('.msg', box);
      $('[data-c=local]', box).onclick = () => { this.close(); resolve(); };
      $('[data-c=cloud]', box).onclick = async () => {
        box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        msg.className = 'msg'; msg.textContent = 'Baixando o mundo…';
        try {
          await this.cloudRestore();
          msg.className = 'msg ok'; msg.textContent = 'Pronto! Abrindo o mundo…';
          location.reload();
        } catch (e) {
          msg.className = 'msg err'; msg.textContent = 'Não deu para baixar: ' + e.message;
          box.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        }
      };
    });
  }

  async openUserSpace() {
    if (await switchUser(this.user.id)) {
      location.reload();
      await new Promise(() => {}); // espera a página recarregar
    }
  }
  cachedUser() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')?.user || null; } catch { return null; }
  }

  // ---------- telas ----------
  mount() {
    if ($('#acc')) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const box = document.createElement('div');
    box.id = 'acc';
    // o jogo escuta o teclado no documento: não deixa as teclas digitadas aqui virarem comandos
    for (const ev of ['keydown', 'keyup', 'keypress']) box.addEventListener(ev, (e) => e.stopPropagation());
    document.body.appendChild(box);
    const timer = document.createElement('div');
    timer.id = 'acc-timer';
    document.body.appendChild(timer);
  }
  open(html) {
    const box = $('#acc');
    box.innerHTML = `<div class="card">${html}</div>`;
    box.style.display = 'flex';
    if (document.pointerLockElement) document.exitPointerLock();
    return box;
  }
  close() { $('#acc').style.display = 'none'; $('#acc').innerHTML = ''; }

  showError(text) {
    return new Promise((resolve) => {
      const box = this.open(`<h1>BiaCraft</h1><div class="msg err">${text}</div><button class="go">Tentar de novo</button>`);
      $('.go', box).onclick = () => { this.close(); resolve(); };
    });
  }

  showAuth(mode = 'register') {
    return new Promise((resolve) => {
      const min = this.config?.trialMinutes ?? 30, price = money(this.config?.price ?? 10.9);
      const box = this.open(`
        <h1>BiaCraft</h1><div class="sub">construa o seu mundo, bloco por bloco</div>
        <div class="tabs"><button data-m="register">Criar conta</button><button data-m="login">Já tenho conta</button></div>
        <form novalidate>
          <label class="f-name">Nome do jogador<input name="name" maxlength="20" autocomplete="nickname" placeholder="Ex.: Bia" /></label>
          <label>E-mail<input name="email" type="email" maxlength="120" autocomplete="email" placeholder="voce@email.com" /></label>
          <label>Senha<input name="password" type="password" maxlength="200" placeholder="mínimo 6 caracteres" /></label>
          <button class="go" type="submit"></button>
          <div class="msg"></div>
        </form>
        <div class="info">🎁 Jogue <b>${min} minutos grátis</b>. Depois, um <b>pagamento único de ${price}</b> libera o jogo para sempre.</div>`);
      const form = $('form', box), msg = $('.msg', box), btn = $('.go', box);
      const setMode = (m) => {
        mode = m;
        box.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
        $('.f-name', box).style.display = m === 'register' ? '' : 'none';
        $('[name=password]', box).autocomplete = m === 'register' ? 'new-password' : 'current-password';
        btn.textContent = m === 'register' ? 'Criar conta e jogar' : 'Entrar';
        msg.textContent = '';
      };
      box.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => setMode(b.dataset.m); });
      setMode(mode);
      form.onsubmit = async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form));
        msg.className = 'msg'; msg.textContent = 'Aguarde…'; btn.disabled = true;
        try {
          const r = await this.api(mode === 'register' ? '/api/auth/register' : '/api/auth/login', f);
          this.setToken(r.token);
          this.setUser(r.user);
          try { sessionStorage.setItem(JUST_LOGGED, '1'); } catch { /* */ }
          this.close();
          resolve();
        } catch (err) {
          msg.className = 'msg err'; msg.textContent = err.message;
          if (err.status === 409) setTimeout(() => { setMode('login'); msg.className = 'msg err'; msg.textContent = err.message; }, 0);
        } finally { btn.disabled = false; }
      };
      setTimeout(() => $(mode === 'register' ? '[name=name]' : '[name=email]', box)?.focus(), 50);
    });
  }

  // tela de pagamento: só fecha quando o jogador pode jogar (pagou ou o admin liberou)
  showPaywall() {
    if (this.waitUser) return this.waitUser.promise;
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    this.waitUser = { promise, resolve };
    const u = this.user;
    const blocked = u.access === 'blocked';
    const box = this.open(blocked
      ? `<h2>🚫 Conta bloqueada</h2><div class="info">Fale com o administrador do jogo.</div>
         <div class="links"><button data-a="logout">Sair da conta</button></div>`
      : `<h2>⏰ O tempo grátis acabou!</h2>
         <div class="info">Gostou de jogar, ${escapeHtml(u.name)}? Para continuar, faça o pagamento único:</div>
         <div class="price">${money(this.config?.price ?? u.price)}<small>pagamento único · jogue para sempre</small></div>
         <div id="acc-brick"></div>
         <div class="msg"></div>
         <div class="links"><button data-a="check">Já paguei / fui liberado</button><button data-a="logout">Sair da conta</button></div>`);
    const msg = $('.msg', box);
    box.querySelector('[data-a=logout]').onclick = () => this.logout();
    const check = box.querySelector('[data-a=check]');
    if (check) check.onclick = () => this.recheck(true);
    if (!blocked) this.mountBrick(msg);
    // o admin pode liberar a qualquer momento: confere sozinho de vez em quando
    this.pollT = setInterval(() => this.recheck(false), 15000);
    return promise;
  }
  async recheck(manual) {
    const msg = $('#acc .msg');
    try {
      this.setUser((await this.api('/api/me')).user);
      if (this.canPlay()) this.unlockPaywall('Liberado! Bom jogo! 🎉');
      else if (manual && msg) { msg.className = 'msg err'; msg.textContent = 'Ainda não encontramos o pagamento ou a liberação.'; }
    } catch (e) {
      if (e.status === 401 || e.status === 403) this.logout();
      else if (manual && msg) { msg.className = 'msg err'; msg.textContent = 'Sem conexão com o servidor.'; }
    }
  }
  unlockPaywall(text) {
    clearInterval(this.pollT);
    if (this.brick) { try { this.brick.unmount(); } catch { /* */ } this.brick = null; }
    const w = this.waitUser;
    this.waitUser = null;
    const box = this.open(`<h2>${text}</h2><button class="go">Continuar jogando</button>`);
    $('.go', box).onclick = () => { this.close(); if (w) w.resolve(); };
  }

  async mountBrick(msg) {
    if (!this.config?.payments || !this.config.mpPublicKey) {
      $('#acc-brick').innerHTML = '<div class="info">O pagamento por cartão ainda não está disponível. Fale com o administrador para liberar a sua conta.</div>';
      return;
    }
    try {
      await loadScript('https://sdk.mercadopago.com/js/v2');
      const mp = new window.MercadoPago(this.config.mpPublicKey, { locale: 'pt-BR' });
      this.brick = await mp.bricks().create('cardPayment', 'acc-brick', {
        initialization: { amount: this.config.price, payer: { email: this.user.email } },
        customization: {
          paymentMethods: { maxInstallments: 1, minInstallments: 1 },
          visual: { style: { theme: 'dark' } },
        },
        callbacks: {
          onReady: () => {},
          onError: (err) => { console.warn('Brick', err); },
          // additional: tipo do cartão (crédito/débito) e últimos 4 dígitos, que o Brick informa à parte
          onSubmit: (form, additional) => this.pay({ ...form, payment_type_id: additional?.paymentTypeId, last4: additional?.lastFourDigits }, msg),
        },
      });
    } catch (e) {
      console.warn(e);
      msg.className = 'msg err';
      msg.textContent = 'Não consegui carregar o pagamento. Confira a internet e abra o jogo de novo.';
    }
  }
  // o Brick espera uma Promise: resolve = sucesso, reject = mostra erro no formulário
  async pay(form, msg) {
    msg.className = 'msg'; msg.textContent = 'Processando o pagamento…';
    try {
      const r = await this.api('/api/pay/card', form);
      if (r.user) this.setUser(r.user);
      if (r.status === 'approved') { this.unlockPaywall(r.message); return; }
      msg.className = r.status === 'rejected' ? 'msg err' : 'msg ok';
      msg.textContent = r.message;
      if (r.status === 'rejected') throw new Error(r.message);
    } catch (e) {
      if (msg.textContent === 'Processando o pagamento…') { msg.className = 'msg err'; msg.textContent = e.message; }
      throw e;
    }
  }

  async logout() {
    if (this.beforeLogout) { try { if ((await this.beforeLogout()) === false) return; } catch (e) { console.warn(e); } }
    try { await this.api('/api/auth/logout', {}); } catch { /* */ }
    this.setToken(null);
    try { localStorage.removeItem(CACHE_KEY); } catch { /* */ }
    location.reload();
  }

  // ---------- durante o jogo ----------
  // o jogo avisa quando começa a valer (primeiro "Jogar") e o que fazer para pausar
  onPause(fn) { this.pauseHandlers.push(fn); }
  setStarted() { this.started = true; }
  startClock() {
    if (this.clockT) return;
    let sinceBeat = 0;
    this.clockT = setInterval(() => {
      const menu = $('#menu');
      const playing = this.started && document.visibilityState === 'visible' && menu && menu.style.display === 'none' && $('#acc').style.display !== 'flex';
      if (playing) {
        this.pending++;
        if (this.remaining != null) this.remaining--;
        if (this.user?.access === 'trial' && this.remaining <= 0) { this.user.access = 'expired'; this.expire(); }
      }
      this.renderTimer(playing);
      if (++sinceBeat >= BEAT_SEC && !this.offline) { sinceBeat = 0; this.beat(); }
    }, 1000);
    // ao fechar ou esconder a aba, manda o que faltava
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.beat(); });
  }
  async beat() {
    if (!this.token || this.beating) return;
    const seconds = this.pending;
    this.pending = 0;
    this.beating = true;
    try {
      const r = await this.api('/api/heartbeat', { seconds });
      this.setUser(r.user);
      if (!this.canPlay()) this.expire();
    } catch (e) {
      this.pending += seconds; // tenta de novo no próximo
      if (e.status === 401 || e.status === 403) { this.setToken(null); this.expire(); }
    } finally { this.beating = false; }
  }
  // tempo acabou (ou conta bloqueada): pausa o jogo e mostra o pagamento
  expire() {
    if (this.waitUser) return;
    for (const fn of this.pauseHandlers) { try { fn(); } catch (e) { console.warn(e); } }
    if (!this.token) { this.showAuth('login').then(() => this.openUserSpace()).then(() => { if (!this.canPlay()) this.showPaywall(); }); return; }
    this.showPaywall();
  }
  renderTimer(playing) {
    const el = $('#acc-timer');
    if (!el) return;
    const show = playing && this.user?.access === 'trial' && this.remaining != null;
    el.style.display = show ? 'block' : 'none';
    if (show) {
      el.textContent = `⏳ Tempo grátis: ${fmtTime(this.remaining)}`;
      el.classList.toggle('low', this.remaining <= 120);
    }
  }
  // nome do jogador e "Sair" na tela inicial do menu
  renderWho() {
    const home = $('#menu .home');
    if (!home || !this.user) return;
    let el = $('#acc-who');
    if (!el) {
      el = document.createElement('div');
      el.id = 'acc-who';
      $('#world-title')?.after(el);
    }
    const u = this.user;
    const status = u.access === 'full' ? (u.admin ? '⭐ admin' : '✅ jogo liberado')
      : u.access === 'trial' ? `⏳ ${fmtTime(this.remaining ?? u.remainingSec)} grátis` : '';
    el.innerHTML = `<span>👤 ${escapeHtml(u.name)} ${status ? '· ' + status : ''}${this.offline ? ' · sem internet' : ''}</span>`
      + (u.admin ? `<a href="${API || '.'}/admin.html" style="color:#9cf;font-size:12px">painel</a>` : '')
      + '<button type="button">Sair</button>';
    $('button', el).onclick = () => this.logout();
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function loadScript(src) {
  if (window.MercadoPago) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('falha ao carregar ' + src));
    document.head.appendChild(s);
  });
}

export const account = new Account();
