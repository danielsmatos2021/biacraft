// Controles de toque (tablet/celular): joystick à esquerda, arrastar o dedo para olhar e botões na tela.
// Para testar no computador com o mouse: abra o jogo com ?touch=1 no endereço.

export const IS_TOUCH = (() => {
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('touch')) return q.get('touch') !== '0';
    return matchMedia('(pointer: coarse)').matches;
  } catch { return false; }
})();

const STICK_R = 60; // raio do joystick em px
const LOOK_SENS = 0.0055; // radianos por pixel arrastado

export class TouchControls {
  // cb: { press(button), release(), inventory(), menu(), view(), chat?() }
  constructor(player, cb) {
    this.player = player;
    this.cb = cb;
    this.stick = null; // { id, x0, y0 }
    this.look = null; // { id, x, y }
    player.touchMove = { x: 0, y: 0 };

    const ui = document.createElement('div');
    ui.id = 'touch-ui';
    ui.innerHTML = `
      <div id="t-top">
        <button data-k="menu" aria-label="Menu">☰</button>
        <button data-k="inv" aria-label="Inventário">🎒</button>
        <button data-k="fly" aria-label="Voar">🕊️</button>
        <button data-k="run" aria-label="Correr">🏃</button>
        <button data-k="view" aria-label="Câmera">🎥</button>
        ${cb.chat ? '<button data-k="chat" aria-label="Conversar">💬</button>' : ''}
      </div>
      <div id="t-stick"><i></i></div>
      <div id="t-actions">
        <button data-k="place" class="big" aria-label="Colocar / usar">🧱<small>colocar</small></button>
        <button data-k="break" class="big" aria-label="Quebrar">⛏️<small>quebrar</small></button>
        <button data-k="rotate" aria-label="Girar">🔄</button>
        <button data-k="down" aria-label="Descer">⬇️</button>
        <button data-k="jump" class="big" aria-label="Pular">⬆️<small>pular</small></button>
      </div>`;
    document.querySelector('#hud').appendChild(ui);
    this.ui = ui;
    this.stickEl = ui.querySelector('#t-stick');
    this.knob = this.stickEl.querySelector('i');
    this.btn = {};
    ui.querySelectorAll('button').forEach((b) => { this.btn[b.dataset.k] = b; });

    // botões: segurar (quebrar, colocar, pular, descer) ou tocar (os de cima)
    const hold = (k, down, up) => {
      const b = this.btn[k];
      let pid = null;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        pid = e.pointerId;
        try { b.setPointerCapture(pid); } catch { /* */ }
        b.classList.add('on');
        down();
      });
      const end = (e) => {
        if (e.pointerId !== pid) return;
        pid = null;
        b.classList.remove('on');
        up();
      };
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
    };
    const tap = (k, fn) => {
      const b = this.btn[k];
      if (!b) return;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
    };
    const keys = player.keys;
    hold('break', () => cb.press(0), () => cb.release());
    hold('place', () => cb.press(2), () => cb.release());
    hold('jump', () => keys.add('Space'), () => keys.delete('Space'));
    hold('down', () => keys.add('ShiftLeft'), () => keys.delete('ShiftLeft'));
    tap('menu', () => cb.menu());
    tap('inv', () => cb.inventory());
    tap('view', () => cb.view());
    tap('rotate', () => cb.rotate && cb.rotate());
    tap('chat', () => cb.chat && cb.chat());
    tap('fly', () => { player.flying = !player.flying; player.vel.y = 0; });
    tap('run', () => { player.sprintToggle = !player.sprintToggle; });
    ui.addEventListener('contextmenu', (e) => e.preventDefault());

    // joystick e olhar: dedos que tocam fora dos botões
    const canvas = cb.canvas;
    canvas.addEventListener('pointerdown', (e) => {
      if (!player.locked) return;
      e.preventDefault();
      const leftZone = e.clientX < innerWidth * 0.4 && e.clientY > innerHeight * 0.3;
      if (leftZone && !this.stick) {
        this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
        this.stickEl.classList.add('active');
        this.stickEl.style.left = e.clientX + 'px';
        this.stickEl.style.top = e.clientY + 'px';
        this.stickEl.style.bottom = 'auto';
        this._moveStick(e.clientX, e.clientY);
      } else if (!this.look) {
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      } else return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.stick && e.pointerId === this.stick.id) this._moveStick(e.clientX, e.clientY);
      else if (this.look && e.pointerId === this.look.id) {
        const dx = e.clientX - this.look.x, dy = e.clientY - this.look.y;
        this.look.x = e.clientX; this.look.y = e.clientY;
        if (!player.locked) return;
        player.yaw -= dx * LOOK_SENS;
        player.pitch -= dy * LOOK_SENS;
        player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, player.pitch));
      }
    });
    const end = (e) => {
      if (this.stick && e.pointerId === this.stick.id) this._resetStick();
      if (this.look && e.pointerId === this.look.id) this.look = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  _moveStick(x, y) {
    let dx = x - this.stick.x0, dy = y - this.stick.y0;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // zona morta pequena para não andar sozinho
    const k = d < 8 ? 0 : 1;
    this.player.touchMove.x = dx / STICK_R * k;
    this.player.touchMove.y = dy / STICK_R * k;
  }

  _resetStick() {
    this.stick = null;
    this.player.touchMove.x = 0; this.player.touchMove.y = 0;
    this.knob.style.transform = '';
    this.stickEl.classList.remove('active');
    this.stickEl.style.left = ''; this.stickEl.style.top = ''; this.stickEl.style.bottom = '';
  }

  // ao pausar / abrir o inventário: solta tudo
  reset() {
    if (this.stick) this._resetStick();
    this.look = null;
    this.player.keys.clear();
    this.ui.querySelectorAll('button.on').forEach((b) => b.classList.remove('on'));
  }

  // a cada quadro: mostra o botão de descer só voando e marca os botões ligados
  update() {
    const p = this.player;
    this.btn.down.style.display = p.flying ? '' : 'none';
    this.btn.jump.querySelector('small').textContent = p.flying ? 'subir' : p.inWater ? 'nadar' : 'pular';
    this.btn.fly.classList.toggle('lit', p.flying);
    this.btn.run.classList.toggle('lit', !!p.sprintToggle);
  }
}
