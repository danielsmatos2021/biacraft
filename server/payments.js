// Mercado Pago — Checkout Transparente (cartão), pela Orders API (/v1/orders).
// O navegador usa o "Card Payment Brick" para transformar os dados do cartão num token (o número do cartão nunca
// passa pelo nosso servidor); aqui o servidor cria o pedido com esse token usando o Access Token secreto.
// (Aplicações novas de Checkout Transparente só aceitam a Orders API: a antiga /v1/payments responde
//  401 "Unauthorized use of live credentials".)
//
// Variáveis de ambiente:
//   MP_PUBLIC_KEY       chave pública (vai para o navegador)
//   MP_ACCESS_TOKEN     token secreto (só no servidor!)
//   MP_WEBHOOK_SECRET   (opcional) assinatura secreta das notificações, para conferir que vieram do Mercado Pago
//   PUBLIC_URL          endereço público do servidor (https), para o Mercado Pago avisar pagamentos em análise
//   MP_TEST_PAYER_EMAIL (só em teste) e-mail do comprador de teste, usado no lugar do e-mail do jogador
import crypto from 'node:crypto';
import { PRICE, ApiError, recordPayment, paymentById } from './accounts.js';

const API = 'https://api.mercadopago.com';
export const mpPublicKey = () => process.env.MP_PUBLIC_KEY || '';
export const mpEnabled = () => !!(process.env.MP_PUBLIC_KEY && process.env.MP_ACCESS_TOKEN);

// chamada à API. Pedido recusado volta 402 com o pedido em "data": isso não é erro, é resposta.
async function mp(method, pathName, body, extraHeaders = {}) {
  const res = await fetch(API + pathName, {
    method,
    headers: { authorization: 'Bearer ' + process.env.MP_ACCESS_TOKEN, 'content-type': 'application/json', ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 402 && data.data?.id) return data.data;
  if (!res.ok) {
    console.warn('Mercado Pago', res.status, JSON.stringify(data).slice(0, 500));
    throw res.status === 401 || res.status === 403
      ? new ApiError(502, 'O pagamento está com problema de configuração no servidor. Avise o administrador.')
      : new ApiError(res.status >= 500 ? 502 : 400, 'O pagamento não foi aceito pelo Mercado Pago. Confira os dados do cartão.');
  }
  return data;
}

// mensagens amigáveis para os motivos de recusa (aceita os nomes da Orders API e os antigos "cc_rejected_…")
const REJECT = {
  bad_filled_card_number: 'Confira o número do cartão.',
  bad_filled_date: 'Confira a data de validade.',
  bad_filled_security_code: 'Confira o código de segurança (CVV).',
  invalid_security_code: 'Confira o código de segurança (CVV).',
  bad_filled_other: 'Confira os dados do cartão.',
  insufficient_amount: 'O cartão não tem limite suficiente.',
  call_for_authorize: 'Autorize o pagamento com o banco do cartão e tente de novo.',
  card_disabled: 'Ligue para o banco para ativar o cartão.',
  duplicated_payment: 'Você já fez um pagamento com este valor. Se precisar pagar de novo, use outro cartão.',
  high_risk: 'O pagamento foi recusado. Tente outro cartão.',
  max_attempts: 'Muitas tentativas. Use outro cartão.',
  blacklist: 'O pagamento foi recusado. Tente outro cartão.',
  rejected_by_issuer: 'O banco recusou o pagamento. Tente outro cartão.',
  other_reason: 'O banco recusou o pagamento. Tente outro cartão.',
};
const rejectMsg = (d) => REJECT[String(d || '').replace(/^cc_rejected_/, '')] || 'O pagamento foi recusado. Tente outro cartão.';
const PENDING = {
  pending_contingency: 'Estamos processando o pagamento. Em até 2 dias úteis avisamos o resultado.',
  pending_review_manual: 'O pagamento está em análise. Em até 2 dias úteis ele é liberado.',
};

// situação do pedido → a nossa: approved | in_process | rejected | cancelled | refunded | charged_back
function statusOf(o) {
  switch (o.status) {
    case 'processed': return 'approved';
    case 'failed': return 'rejected';
    case 'canceled': case 'cancelled': case 'expired': return 'cancelled';
    case 'refunded': return 'refunded';
    case 'charged_back': return 'charged_back';
    default: return 'in_process'; // created, processing, action_required
  }
}

function store(userId, o, extra = {}) {
  const pay = o.transactions?.payments?.[0] || {};
  return recordPayment(userId, {
    id: String(o.id), status: statusOf(o), statusDetail: pay.status_detail || o.status_detail,
    amount: +o.total_amount || PRICE, method: pay.payment_method?.id || null, installments: pay.payment_method?.installments || 1,
    ...extra,
  });
}

// cria o pedido com o token do cartão gerado pelo Brick
export async function payWithCard(user, f) {
  if (!mpEnabled()) throw new ApiError(503, 'O pagamento ainda não foi configurado no servidor.');
  if (!f || typeof f.token !== 'string' || typeof f.payment_method_id !== 'string') throw new ApiError(400, 'Dados do cartão incompletos.');
  const ident = f.payer?.identification;
  const amount = PRICE.toFixed(2); // o valor vem do servidor, nunca do navegador
  const body = {
    type: 'online',
    processing_mode: 'automatic',
    total_amount: amount,
    external_reference: user.id,
    description: 'BiaCraft — acesso completo (pagamento único)',
    payer: {
      email: String(process.env.MP_TEST_PAYER_EMAIL || f.payer?.email || user.email).slice(0, 120),
      identification: ident && ident.type && ident.number ? { type: String(ident.type), number: String(ident.number).replace(/\D/g, '') } : undefined,
    },
    transactions: {
      payments: [{
        amount,
        payment_method: {
          id: f.payment_method_id,
          type: f.payment_type_id === 'debit_card' ? 'debit_card' : 'credit_card',
          token: f.token,
          installments: 1,
          statement_descriptor: 'BIACRAFT',
        },
      }],
    },
  };
  if (process.env.PUBLIC_URL) body.notification_url = process.env.PUBLIC_URL.replace(/\/$/, '') + '/api/mp/webhook';
  const o = await mp('POST', '/v1/orders', body, { 'x-idempotency-key': crypto.randomUUID() });
  const last4 = /^\d{4}$/.test(String(f.last4 || '')) ? String(f.last4) : null;
  const rec = store(user.id, o, last4 ? { last4 } : {});
  return {
    status: rec.status,
    id: rec.id,
    message: rec.status === 'approved' ? 'Pagamento aprovado! Bom jogo! 🎉'
      : rec.status === 'rejected' || rec.status === 'cancelled' ? rejectMsg(rec.statusDetail)
      : (PENDING[rec.statusDetail] || 'O pagamento está em análise. Assim que for aprovado, o jogo continua.'),
  };
}

// consulta o pedido no Mercado Pago e atualiza a conta (webhook e botão "verificar" do admin)
export async function refreshPayment(id) {
  if (!mpEnabled()) throw new ApiError(503, 'Mercado Pago não configurado.');
  const o = await mp('GET', '/v1/orders/' + encodeURIComponent(id));
  const userId = paymentById(String(o.id))?.userId || o.external_reference;
  if (!userId) return null;
  return store(userId, o);
}

// confere a assinatura "x-signature" da notificação (quando MP_WEBHOOK_SECRET está definido)
export function webhookSignatureOk(req, dataId) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return true;
  const sig = String(req.headers['x-signature'] || '');
  const parts = Object.fromEntries(sig.split(',').map((kv) => kv.trim().split('=')));
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${req.headers['x-request-id'] || ''};ts:${parts.ts};`;
  const want = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return want.length === parts.v1.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(parts.v1));
}
