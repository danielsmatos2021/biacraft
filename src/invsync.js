// Inventário compartilhado no multijogador.
// Cada mudança vira uma lista de operações por espaço; o servidor aplica na ordem em que chegam.
// Mudanças simultâneas se somam (dois jogadores pegando itens ao mesmo tempo ficam com os dois).
// Usado pelo cliente e pelo servidor (sem dependências).
//
//   { i, id, d }        soma d unidades do item id no espaço i (d < 0 tira)
//   { i, from, to }     troca o conteúdo do espaço i (mover itens, ferramenta gastando, etc.)

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const extras = (s) => { if (!s) return null; const { count, ...rest } = s; return JSON.stringify(rest); };
export const cloneSlots = (slots) => slots.map((s) => (s ? { ...s } : null));

// operações que transformam a em b
export function diffSlots(a, b) {
  const ops = [];
  for (let i = 0; i < b.length; i++) {
    const x = a[i] || null, y = b[i] || null;
    if (same(x, y)) continue;
    if (x && y && extras(x) === extras(y)) ops.push({ i, id: y.id, d: y.count - x.count });
    else ops.push({ i, from: x, to: y });
  }
  return ops;
}

// coloca um item fora do lugar (espaço já ocupado por outra coisa): junta com igual ou usa um vazio
function place(slots, item) {
  const plain = extras(item) === JSON.stringify({ id: item.id });
  if (plain) {
    const j = slots.findIndex((s) => s && extras(s) === extras(item));
    if (j >= 0) { slots[j].count += item.count; return; }
  }
  const e = slots.findIndex((s) => !s);
  if (e >= 0) slots[e] = { ...item };
  // inventário cheio: o item se perde (raro)
}
function take(slots, id, n) {
  for (let j = 0; j < slots.length && n > 0; j++) {
    const s = slots[j];
    if (!s || s.id !== id) continue;
    const k = Math.min(n, s.count);
    s.count -= k; n -= k;
    if (s.count <= 0) slots[j] = null;
  }
}

export function applyOps(slots, ops) {
  for (const op of ops) {
    const i = op.i;
    if (!Number.isInteger(i) || i < 0 || i >= slots.length) continue;
    const cur = slots[i];
    if ('d' in op) {
      if (!Number.isFinite(op.d) || !op.d) continue;
      if (cur && cur.id === op.id) {
        cur.count += op.d;
        if (cur.count <= 0) slots[i] = null;
      } else if (op.d > 0) {
        if (!cur) slots[i] = { id: op.id, count: op.d };
        else place(slots, { id: op.id, count: op.d });
      } else take(slots, op.id, -op.d);
    } else {
      if (same(cur, op.from)) { slots[i] = op.to ? { ...op.to } : null; continue; }
      // outro jogador mexeu neste espaço antes: não apaga o que ele pôs
      if (op.from) take(slots, op.from.id, Math.min(op.from.count, cur && cur.id === op.from.id ? cur.count : 0));
      if (op.to) {
        if (!slots[i]) slots[i] = { ...op.to };
        else place(slots, op.to);
      }
    }
  }
  return slots;
}
