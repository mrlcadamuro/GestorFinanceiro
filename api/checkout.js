// Abre o pagamento do Premium no Mercado Pago e devolve o link para o app.
//   mes: assinatura no cartão que renova todo mês (pode cancelar no app)
//   ano: pagamento único por Pix ou cartão que libera 12 meses
import { billingOn, currentUser, getProfile, isPremium } from './_lib/account.js';
import { mpOn, mp, PRICES, siteUrl } from './_lib/mp.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!billingOn() || !mpOn()) return res.status(501).json({ error: 'billing_not_ready' });
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'login' });
  const period = req.body?.period === 'mes' ? 'mes' : 'ano';
  const site = siteUrl(req);

  try {
    const profile = await getProfile(user.id);
    if (period === 'mes' && isPremium(profile, user) && profile.billing_subscription) {
      return res.status(409).json({ error: 'already_subscribed' });
    }
    if (period === 'mes') {
      const sub = await mp('/preapproval', { method: 'POST', body: JSON.stringify({
        reason: 'Rumo Premium mensal',
        external_reference: user.id,
        payer_email: user.email,
        back_url: `${site}/app?assinatura=ok`,
        status: 'pending',
        auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: PRICES.mes, currency_id: 'BRL' },
      }) });
      return res.status(200).json({ url: sub.init_point });
    }
    const pref = await mp('/checkout/preferences', { method: 'POST', body: JSON.stringify({
      items: [{ id: 'premium-anual', title: 'Rumo Premium por 12 meses', quantity: 1, unit_price: PRICES.ano, currency_id: 'BRL' }],
      payer: { email: user.email },
      external_reference: user.id,
      metadata: { plano: 'ano' },
      back_urls: { success: `${site}/app?assinatura=ok`, pending: `${site}/app?assinatura=pendente`, failure: `${site}/app?assinatura=erro` },
      auto_return: 'approved',
      notification_url: `${site}/api/mp-webhook`,
      statement_descriptor: 'RUMO',
      payment_methods: { installments: 12 },
    }) });
    return res.status(200).json({ url: pref.init_point });
  } catch (e) {
    console.error('checkout', e.status, JSON.stringify(e.body || e.message));
    return res.status(502).json({ error: 'payment_provider' });
  }
}
