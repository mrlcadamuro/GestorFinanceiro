// Webhook do WhatsApp (Meta Cloud API). Configure no painel da Meta:
// URL de retorno: https://SEU-SITE/api/wa-webhook · Token de verificação: WA_VERIFY_TOKEN · Campo: messages
import { waitUntil } from '@vercel/functions';
import * as data from './_lib/data.js';
import * as wa from './_lib/wa.js';
import { handle } from './_lib/assessor-wa.js';
import { claudeTurn } from './_lib/claude.js';
import { billingOn, getProfile, isPremium, aiLeft, countAI } from './_lib/account.js';

export const config = { api: { bodyParser: false } };

async function rawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  const chunks = []; for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

// IA no WhatsApp: mesma cota do app no plano Grátis (lançar e respostas rápidas não contam).
export const ai = process.env.ANTHROPIC_API_KEY ? {
  turn: claudeTurn,
  async allowed(userId) {
    if (!billingOn()) return true;
    try {
      const p = await getProfile(userId); const email = await data.userEmail(userId);
      if (isPremium(p, { email })) return true;
      if (aiLeft(p) <= 0) return false;
      await countAI(p); return true;
    } catch (e) { return true }
  },
} : null;

// Converte o aviso da Meta em mensagens simples.
export function parse(body) {
  const out = [];
  for (const e of body?.entry || []) for (const ch of e.changes || []) {
    for (const m of ch.value?.messages || []) {
      const x = { id: m.id, from: m.from, type: m.type };
      if (m.type === 'text') x.text = m.text?.body;
      else if (m.type === 'interactive') x.button = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id;
      else if (m.type === 'button') { x.text = m.button?.text; x.button = m.button?.payload } // botão de modelo (lembrete)
      else if (m.type === 'image') { x.imageId = m.image?.id; x.caption = m.image?.caption }
      out.push(x);
    }
  }
  return out;
}

export async function processBody(body) {
  for (const m of parse(body)) {
    try { wa.markRead(m.id); await handle(m, { data, wa, ai }) }
    catch (e) { console.error('wa', e); try { await wa.sendText(m.from, 'Tive um problema aqui e nada foi gravado. Tente de novo em instantes.') } catch (e2) {} }
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') { // verificação do webhook pela Meta
    const q = req.query || {};
    if (q['hub.mode'] === 'subscribe' && process.env.WA_VERIFY_TOKEN && q['hub.verify_token'] === process.env.WA_VERIFY_TOKEN) return res.status(200).send(q['hub.challenge']);
    return res.status(403).send('forbidden');
  }
  if (req.method !== 'POST') return res.status(405).end();
  const raw = await rawBody(req);
  if (!wa.validSignature(raw, req.headers['x-hub-signature-256'])) return res.status(401).end();
  let body; try { body = JSON.parse(raw) } catch (e) { return res.status(400).end() }
  // responde logo para a Meta e continua o trabalho em segundo plano
  waitUntil(processBody(body));
  return res.status(200).json({ ok: true });
}
