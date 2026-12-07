// Cancela a renovação da assinatura mensal. O Premium continua até o fim do mês já pago.
import { billingOn, currentUser, getProfile, updateProfile } from './_lib/account.js';
import { mpOn, mp } from './_lib/mp.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!billingOn() || !mpOn()) return res.status(501).json({ error: 'billing_not_ready' });
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'login' });
  try {
    const p = await getProfile(user.id);
    if (!p.billing_subscription) return res.status(404).json({ error: 'no_subscription' });
    await mp(`/preapproval/${encodeURIComponent(p.billing_subscription)}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) });
    await updateProfile(user.id, { billing_subscription: null });
    return res.status(200).json({ ok: true, until: p.premium_until });
  } catch (e) {
    console.error('cancel', e.status, JSON.stringify(e.body || e.message));
    return res.status(502).json({ error: 'payment_provider' });
  }
}
