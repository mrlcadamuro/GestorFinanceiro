// Plano da pessoa logada, para o app mostrar o que está liberado.
import { billingOn, currentUser, getProfile, isPremium, aiLeft, FREE_AI } from './_lib/account.js';

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'login' });
  if (!billingOn()) return res.status(200).json({ billing: false, plan: 'premium' });
  try {
    const p = await getProfile(user.id);
    const prem = isPremium(p, user);
    return res.status(200).json({
      billing: true,
      plan: prem ? 'premium' : 'free',
      until: prem ? p.premium_until || null : null,
      aiLeft: prem ? null : aiLeft(p),
      aiLimit: FREE_AI,
      renews: prem && Boolean(p.billing_subscription), // assinatura mensal ativa (pode cancelar)
    });
  } catch (e) {
    return res.status(200).json({ billing: false, plan: 'premium' }); // nunca trava o app por falha no plano
  }
}
