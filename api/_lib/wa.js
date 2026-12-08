// WhatsApp Cloud API (Meta). Variáveis: WA_TOKEN, WA_PHONE_ID, WA_APP_SECRET, WA_VERIFY_TOKEN.
import crypto from 'node:crypto';
const V = process.env.WA_API_VERSION || 'v23.0';
const G = `https://graph.facebook.com/${V}`;
const auth = () => ({ authorization: `Bearer ${process.env.WA_TOKEN}` });

async function post(body) {
  const r = await fetch(`${G}/${process.env.WA_PHONE_ID}/messages`, {
    method: 'POST', headers: { ...auth(), 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
  });
  if (!r.ok) throw new Error('wa send ' + r.status + ' ' + (await r.text().catch(() => '')));
  return r.json();
}
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
export const sendText = (to, text) => post({ to, type: 'text', text: { body: cut(text, 4000), preview_url: false } });
// Até 3 botões de resposta (vale dentro da janela de 24h depois da última mensagem da pessoa).
export const sendButtons = (to, text, buttons) => post({ to, type: 'interactive', interactive: {
  type: 'button', body: { text: cut(text, 1000) },
  action: { buttons: buttons.slice(0, 3).map(b => ({ type: 'reply', reply: { id: b.id, title: cut(b.title, 20) } })) } } });
// Lista de até 10 opções (ex.: escolher a conta).
export const sendList = (to, text, button, rows) => post({ to, type: 'interactive', interactive: {
  type: 'list', body: { text: cut(text, 1000) },
  action: { button: cut(button, 20), sections: [{ title: 'Opções', rows: rows.slice(0, 10).map(r => ({ id: r.id, title: cut(r.title, 24), description: r.desc ? cut(r.desc, 72) : undefined })) }] } } });
// Fora da janela de 24h só vale modelo aprovado pela Meta (lembretes).
export const sendTemplate = (to, name, params, lang = 'pt_BR') => post({ to, type: 'template', template: {
  name, language: { code: lang }, components: [{ type: 'body', parameters: params.map(p => ({ type: 'text', text: cut(String(p).replace(/\n+/g, ' · '), 900) })) }] } });
export async function markRead(id) { try { await post({ status: 'read', message_id: id }) } catch (e) {} }
export async function media(id) {
  const m = await fetch(`${G}/${id}`, { headers: auth() }); if (!m.ok) throw new Error('media ' + m.status);
  const { url, mime_type } = await m.json();
  const f = await fetch(url, { headers: auth() }); if (!f.ok) throw new Error('media get ' + f.status);
  return { data: Buffer.from(await f.arrayBuffer()).toString('base64'), mime: mime_type };
}
export function validSignature(raw, header) {
  const secret = process.env.WA_APP_SECRET; if (!secret) return true; // sem segredo configurado (só em teste local)
  if (!header || !raw) return false;
  const want = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(want), b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
