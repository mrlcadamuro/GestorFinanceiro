// Conectar o WhatsApp à conta: o app pede um código e a pessoa manda "Conectar 123456" para o número do Rumo.
import { currentUser } from './_lib/account.js';
import * as data from './_lib/data.js';

const number = () => String(process.env.WA_NUMBER || '').replace(/\D/g, '');
const link = text => `https://wa.me/${number()}${text ? '?text=' + encodeURIComponent(text) : ''}`;

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (!process.env.WA_TOKEN || !process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: 'wa_not_configured' });
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'login' });
  try {
    if (req.method === 'GET') { const w = await data.waUserById(user.id); return res.status(200).json({ phone: w?.phone || null, link: link() }) }
    if (req.method === 'POST') { const code = await data.codeCreate(user.id); return res.status(200).json({ code, link: link('Conectar ' + code) }) }
    if (req.method === 'DELETE') { await data.waUnlink(user.id); return res.status(200).json({ ok: true }) }
    return res.status(405).end();
  } catch (e) { return res.status(500).json({ error: 'server' }) }
}
