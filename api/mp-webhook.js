// Avisos do Mercado Pago. Nunca confiamos no conteúdo do aviso: buscamos o
// pagamento ou a assinatura direto na API com a nossa chave e só então
// mudamos o plano de quem está em external_reference.
import { billingOn, getProfile, updateProfile } from './_lib/account.js';
import { mpOn, mp, PRICES, addMonths } from './_lib/mp.js';

const GRACE_DAYS = 3; // tolerância caso a cobrança do mês atrase um pouco

async function onPayment(id) {
  const p = await mp(`/v1/payments/${encodeURIComponent(id)}`);
  if (p.status !== 'approved' || !p.external_reference) return;
  if (Number(p.transaction_amount) + 0.001 < PRICES.ano) return; // não é o plano anual
  if (p.metadata?.plano && p.metadata.plano !== 'ano') return;
  const profile = await getProfile(p.external_reference);
  if (profile.last_payment_id === String(p.id)) return; // aviso repetido
  const from = profile.premium_until && new Date(profile.premium_until) > new Date() ? profile.premium_until : new Date();
  await updateProfile(profile.user_id, {
    plan: 'premium',
    premium_until: addMonths(from, 12).toISOString(),
    billing_customer: p.payer?.id ? String(p.payer.id) : profile.billing_customer,
    last_payment_id: String(p.id),
  });
}

async function onSubscription(id) {
  const s = await mp(`/preapproval/${encodeURIComponent(id)}`);
  if (!s.external_reference) return;
  const profile = await getProfile(s.external_reference);
  if (s.status === 'authorized') {
    const next = s.next_payment_date ? new Date(s.next_payment_date) : addMonths(new Date(), 1);
    next.setDate(next.getDate() + GRACE_DAYS);
    const keep = profile.premium_until && new Date(profile.premium_until) > next ? profile.premium_until : next.toISOString();
    await updateProfile(profile.user_id, { plan: 'premium', premium_until: keep, billing_subscription: s.id, billing_customer: s.payer_id ? String(s.payer_id) : profile.billing_customer });
  } else if (s.status === 'cancelled' || s.status === 'paused') {
    // continua Premium até o fim do que já foi pago (premium_until) e depois volta ao Grátis
    if (profile.billing_subscription === s.id) await updateProfile(profile.user_id, { billing_subscription: null });
  }
}

export default async function handler(req, res) {
  if (!billingOn() || !mpOn()) return res.status(200).end();
  const q = req.query || {}; const b = req.body || {};
  const type = b.type || q.type || q.topic;
  const id = b.data?.id || q['data.id'] || q.id;
  if (!type || !id) return res.status(200).end();
  try {
    if (type === 'payment') await onPayment(id);
    else if (type === 'subscription_preapproval') await onSubscription(id);
    else if (type === 'subscription_authorized_payment') {
      const ap = await mp(`/authorized_payments/${encodeURIComponent(id)}`);
      if (ap.preapproval_id) await onSubscription(ap.preapproval_id);
    }
    return res.status(200).end();
  } catch (e) {
    console.error('mp-webhook', type, id, e.status, JSON.stringify(e.body || e.message));
    return res.status(500).end(); // o Mercado Pago tenta de novo
  }
}
