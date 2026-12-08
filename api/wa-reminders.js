// Lembretes diários no WhatsApp (a Vercel chama todo dia às 8h de Brasília; veja vercel.json).
// Dentro da janela de 24h da última mensagem da pessoa: texto com botões "Paguei".
// Fora dela: o modelo aprovado na Meta (WA_TEMPLATE_REMINDER, padrão "rumo_lembrete").
import * as data from './_lib/data.js';
import * as wa from './_lib/wa.js';
import { C, todayBR } from './_lib/core.js';
import { reminders, reminderText } from './_lib/assessor-wa.js';

export async function run({ data: D = data, wa: W = wa, today = todayBR(), now = Date.now() } = {}) {
  let sent = 0;
  for (const u of await D.waAll()) {
    try {
      const L = await D.loadUser(u.user_id); if (!L || L.S.settings?.waRemind === false) continue;
      const list = reminders(L.S, today); if (!list.length) continue;
      const body = reminderText(L.S, list, today);
      const open = u.last_in && now - new Date(u.last_in).getTime() < 23.5 * 3600e3;
      if (open) {
        const btns = list.filter(x => x.kind === 'rec').slice(0, 3).map(x => ({ id: `pay:${x.r.id}:${x.m}`, title: 'Paguei ' + x.name }));
        const cards = list.filter(x => x.kind === 'card' && btns.length < 3).slice(0, 3 - btns.length).map(x => ({ id: `inv:${x.a.id}:${x.inv}`, title: 'Pagar fatura' }));
        const all = [...btns, ...cards];
        if (all.length) await W.sendButtons(u.phone, '⏰ *Lembretes de hoje*\n' + body, all); else await W.sendText(u.phone, '⏰ *Lembretes de hoje*\n' + body);
      } else await W.sendTemplate(u.phone, process.env.WA_TEMPLATE_REMINDER || 'rumo_lembrete', [body]);
      sent++;
    } catch (e) { console.error('lembrete', u.phone?.slice(-4), e.message) }
  }
  return sent;
}

export default async function handler(req, res) {
  if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  if (!process.env.WA_TOKEN || !process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(200).json({ skipped: 'wa_not_configured' });
  const sent = await run();
  return res.status(200).json({ sent });
}
