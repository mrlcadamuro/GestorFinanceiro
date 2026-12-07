// Mercado Pago: assinatura mensal no cartão (renova sozinha) e plano anual
// em pagamento único por Pix ou cartão. A chave fica só no servidor.
const API = 'https://api.mercadopago.com';
export const mpOn = () => Boolean(process.env.MP_ACCESS_TOKEN);
export const PRICES = {
  mes: Number(process.env.PRICE_MONTH || 14.9),
  ano: Number(process.env.PRICE_YEAR || 119),
};

export async function mp(path, init = {}) {
  const r = await fetch(API + path, {
    ...init,
    headers: {
      authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
      'content-type': 'application/json',
      ...(init.method && init.method !== 'GET' ? { 'x-idempotency-key': crypto.randomUUID() } : {}),
      ...(init.headers || {}),
    },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`mercadopago ${r.status}`); e.status = r.status; e.body = body; throw e; }
  return body;
}

export function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  return `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
}

export const addMonths = (date, n) => { const d = new Date(date); d.setMonth(d.getMonth() + n); return d; };
