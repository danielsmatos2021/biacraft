import { userLS } from './userspace.js';
// Missões: uma trilha de tarefas que ensina o jogo (madeira → mesa → picareta → pedra → fornalha → ferro →
// cavernas → cristal). Todas contam ao mesmo tempo; o painel mostra a próxima não feita. J abre a lista.
import { B } from './blocks.js';
import { I, nameOf } from './items.js';
import { blockIcon } from './icons.js';

// goal: [evento, valor, quantidade]. Eventos: gain (item entrou no inventário), place, eat, kill, sleep,
// birth, treasure, equip, depth
export const QUESTS = [
  { id: 'wood', title: 'Pegue madeira', desc: 'Segure o clique esquerdo numa árvore até o tronco soltar.', goal: ['gain', B.LOG, 4], reward: [[I.APPLE, 2]] },
  { id: 'planks', title: 'Faça tábuas', desc: 'Abra o inventário (E) e clique na receita de tábuas.', goal: ['gain', B.PLANKS, 4] },
  { id: 'table', title: 'Mesa de trabalho', desc: 'Fabrique uma mesa de trabalho e coloque no chão (clique direito).', goal: ['place', B.TABLE, 1] },
  { id: 'pick', title: 'A primeira picareta', desc: 'Clique direito na mesa e faça uma picareta de madeira.', goal: ['gain', I.WOOD_PICKAXE, 1] },
  { id: 'stone', title: 'Quebrando pedra', desc: 'Com a picareta, minere 8 pedras.', goal: ['gain', B.COBBLE, 8], reward: [[B.TORCH, 4]] },
  { id: 'stonepick', title: 'Ferramentas de pedra', desc: 'Faça uma picareta de pedra (mais rápida e forte).', goal: ['gain', I.STONE_PICKAXE, 1] },
  { id: 'sword', title: 'Proteção', desc: 'Faça uma espada: os monstros aparecem no escuro.', goal: ['gain', [I.WOOD_SWORD, I.STONE_SWORD, I.IRON_SWORD], 1] },
  { id: 'furnace', title: 'Fornalha', desc: 'Faça uma fornalha com 8 pedregulhos (na mesa).', goal: ['gain', B.FURNACE, 1] },
  { id: 'coal', title: 'Carvão', desc: 'Ache e minere carvão: pedra com manchas pretas.', goal: ['gain', I.COAL, 3] },
  { id: 'torch', title: 'Luz!', desc: 'Faça tochas. Perto de tochas os monstros não aparecem.', goal: ['gain', B.TORCH, 4] },
  { id: 'cook', title: 'Comida quente', desc: 'Asse carne na fornalha e coma (segure o clique direito).', goal: ['eat', I.COOKED_MEAT, 1], reward: [[I.BREAD, 2]] },
  { id: 'bed', title: 'Hora de dormir', desc: 'Faça uma cama (3 lãs + 3 tábuas) e durma nela à noite.', goal: ['sleep', 0, 1] },
  { id: 'farm', title: 'Fazendeiro', desc: 'Sementes saem do capim. Are a terra com a enxada, plante e colha o trigo maduro.', goal: ['gain', I.WHEAT, 3], reward: [[I.SEEDS, 6]] },
  { id: 'bread', title: 'Padaria', desc: 'Faça pão com 3 trigos (na mesa).', goal: ['gain', I.BREAD, 1] },
  { id: 'baby', title: 'Família', desc: 'Dê trigo a duas vacas ou ovelhas (sementes para galinhas) e veja nascer um filhote.', goal: ['birth', 0, 1] },
  { id: 'iron', title: 'Idade do ferro', desc: 'Minere ferro (pedra com pintas alaranjadas) e derreta na fornalha.', goal: ['gain', I.IRON_INGOT, 3] },
  { id: 'monster', title: 'Valente', desc: 'Derrote um monstro da noite (Sombra ou Lodo).', goal: ['kill', 'hostile', 1], reward: [[I.IRON_INGOT, 2]] },
  { id: 'armor', title: 'Armadura', desc: 'Faça uma armadura e vista (clique direito com ela na mão).', goal: ['equip', 0, 1] },
  { id: 'cave', title: 'Explorador', desc: 'Desça numa caverna até 15 m abaixo do nível do mar.', goal: ['depth', 0, 1] },
  { id: 'treasure', title: 'Caçador de tesouros', desc: 'Ache um baú escondido numa caverna (perto de pedras com musgo).', goal: ['treasure', 0, 1] },
  { id: 'crystal', title: 'Cristal raro', desc: 'No fundo das cavernas há cristais que brilham. Precisa de picareta de ferro.', goal: ['gain', I.CRYSTAL, 1], reward: [[I.CRYSTAL, 2]] },
  { id: 'master', title: 'Mestre do Craft', desc: 'Faça uma espada de cristal.', goal: ['gain', I.CRYSTAL_SWORD, 1] },
];

export class Quests {
  // give(id, n): entrega a recompensa; toast(texto); sound()
  constructor(key, { give, toast, sound }) {
    this.key = key; this.give = give; this.toast = toast; this.sound = sound;
    this.progress = {}; // id -> contagem
    this.done = new Set();
    this.hidden = false;
    try {
      const d = JSON.parse(userLS.getItem(key) || 'null');
      if (d) { this.progress = d.p || {}; this.done = new Set(d.d || []); this.hidden = !!d.h; }
    } catch { /* */ }
    this.box = document.getElementById('quest');
    this.listEl = document.getElementById('quest-list');
    this.box.addEventListener('click', () => this.toggleList());
    this.render();
  }
  save() { try { userLS.setItem(this.key, JSON.stringify({ p: this.progress, d: [...this.done], h: this.hidden })); } catch { /* */ } }

  emit(type, value, n = 1) {
    for (const q of QUESTS) {
      if (this.done.has(q.id)) continue;
      const [t, v, need] = q.goal;
      if (t !== type) continue;
      const ok = Array.isArray(v) ? v.includes(value) : v === 0 || v === value;
      if (!ok) continue;
      this.progress[q.id] = Math.min(need, (this.progress[q.id] || 0) + n);
      if (this.progress[q.id] >= need) this.complete(q);
    }
    this.save();
    this.render();
  }

  complete(q) {
    this.done.add(q.id);
    let txt = `✔ Missão cumprida: ${q.title}`;
    if (q.reward) {
      for (const [id, n] of q.reward) this.give(id, n);
      txt += ` — ganhou ${q.reward.map(([id, n]) => `${n}× ${nameOf(id)}`).join(', ')}`;
    }
    this.toast(txt);
    this.sound();
  }

  current() { return QUESTS.find((q) => !this.done.has(q.id)); }

  render() {
    const q = this.current();
    const box = this.box;
    if (!q) { box.innerHTML = '<b>🏆 Todas as missões cumpridas!</b>'; return; }
    const [, , need] = q.goal;
    const n = this.progress[q.id] || 0;
    const icon = typeof q.goal[1] === 'number' && q.goal[1] > 0 ? `<img src="${blockIcon(q.goal[1])}">` : Array.isArray(q.goal[1]) ? `<img src="${blockIcon(q.goal[1][0])}">` : '<span>🎯</span>';
    box.innerHTML = `${icon}<div><b>${q.title}</b>${need > 1 ? ` <em>${n}/${need}</em>` : ''}<small>${q.desc}</small></div>`;
    box.style.display = this.hidden ? 'none' : 'flex';
    if (this.listEl.classList.contains('open')) this.renderList();
  }
  renderList() {
    const cur = this.current();
    this.listEl.innerHTML = `<h3>Missões <small>${this.done.size}/${QUESTS.length}</small></h3>` + QUESTS.map((q) => {
      const st = this.done.has(q.id) ? 'done' : q === cur ? 'cur' : '';
      return `<div class="${st}"><i>${this.done.has(q.id) ? '✔' : q === cur ? '▶' : '•'}</i><span><b>${q.title}</b><small>${q.desc}</small></span></div>`;
    }).join('') + '<p>J: abrir/fechar · H: esconder o painel</p>';
  }
  toggleList() {
    const open = !this.listEl.classList.contains('open');
    this.listEl.classList.toggle('open', open);
    if (open) this.renderList();
  }
  toggleHidden() { this.hidden = !this.hidden; this.save(); this.render(); }
}
