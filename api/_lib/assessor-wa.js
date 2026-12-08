// O assessor no WhatsApp. Mesmas regras do app:
// 1) frase vira rascunho (sem IA quando dá), 2) só grava com "Confirmar",
// 3) grava, RELÊ o que gravou e só então diz "Gravado e conferido", com saldo ou fatura.
// As dependências (dados, envio, IA) entram por parâmetro para dar para testar sem rede.
import { C, todayBR } from './core.js';

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const STRONG = /\b(gastei|paguei|comprei|recebi|ganhei|transferi|guardei|saquei|apliquei)\b/;
const YES = /^(sim|ok|confirma|confirmar|isso|pode|pode gravar|certo|beleza|blz|s|confirmado|👍)$/;
const NO = /^(nao|cancela|cancelar|esquece|descarta|descartar|apaga)$/;
const HELP = `Sou o assessor financeiro do Rumo. Exemplos:
• *gastei 45 no mercado no Nubank*
• *tênis 300 em 3x no cartão*
• *recebi 2.500 de salário*
• *paguei a fatura do Inter*
Eu mostro como entendi e só gravo quando você tocar em *Confirmar*. Depois mando o comprovante com o saldo ou a fatura.
Pergunte também: *qual a fatura?*, *o que vence?*, *quanto gastei com mercado?*, *como fecha o mês?*
Para apagar o último: *desfazer*.`;

export function draftText(S, d, today) {
  const L = ['📝 *Confere antes de eu gravar:*'];
  L.push(`${C.TYPES[d.type]}: ${d.desc || '—'} · *${C.fmt(d.amount)}*`);
  if (d.type !== 'receita') L.push(`Sai de: ${C.acct(S, d.from)?.name || '❓'}`);
  if (d.type !== 'despesa') L.push(`${d.type === 'receita' ? 'Entra em' : 'Vai para'}: ${C.acct(S, d.to)?.name || '❓'}`);
  if (d.type !== 'transferencia') L.push(`Categoria: ${C.cat(S, d.cat)?.name || '—'}`);
  L.push(`Data: ${C.brDate(d.date)}`);
  if (d.rec) { const r = S.recurring.find(r => r.id === d.rec); if (r) L.push(`Marca o fixo *${r.desc}* de ${C.mesNome(d.date.slice(0, 7))} como pago`) }
  if (d.parcelas > 1) L.push(`${d.parcelas}x de ${C.fmt(Math.floor(d.amount * 100 / d.parcelas) / 100)}`);
  const a = C.acct(S, d.from);
  if (d.type === 'despesa' && a?.type === 'cartao') { const k = C.invoiceKey(a, d.date); const v = C.invoiceDates(a, k); L.push(`Vai na fatura de ${C.mesNome(k)} (vence ${C.brDate(v.due)})`) }
  if ((d.guessed || []).includes('conta') && !(d.missing || []).length) L.push('_Usei sua conta principal. Se foi outra, responda “no Inter”, “no cartão” ou “em dinheiro”._');
  return L.join('\n');
}

export async function handle(m, deps) {
  const { data, wa, ai, today = todayBR() } = deps;
  const to = m.from;
  const say = t => wa.sendText(to, t);
  const user = await data.waUserByPhone(m.from);
  const text = String(m.text || '').trim(); const n = C.norm(text);

  if (!user) {
    const code = text.match(/\b(\d{6})\b/);
    if (code && /conectar|codigo|vincular/.test(n)) {
      const userId = await data.codeUse(code[1]);
      if (!userId) return say('Esse código não vale mais. No app, vá em *Contas > Conectar WhatsApp* e gere outro.');
      await data.waLink(m.from, userId);
      return say('✅ Pronto, este número está conectado à sua conta do Rumo.\n\n' + HELP);
    }
    return say('Oi! Este número ainda não está conectado a uma conta do Rumo. No app, vá em *Contas > Conectar WhatsApp* e mande aqui a mensagem com o código.');
  }
  const st = user.state || {};
  st.seen = st.seen || [];
  if (m.id && st.seen.includes(m.id)) return; // o WhatsApp às vezes reenvia o mesmo aviso
  if (m.id) st.seen = [...st.seen.slice(-19), m.id];
  st.queue = st.queue || [];
  const L = await data.loadUser(user.user_id);
  const finish = async () => data.waSave(m.from, { state: st, last_in: new Date().toISOString() });
  if (!L) { await say('Abra o app do Rumo uma vez para criar suas contas e depois volte aqui.'); return finish() }
  const S = L.S;

  const show = async () => {
    const d = st.queue[0]; if (!d) return;
    const need = d.type !== 'receita' && !d.from ? 'from' : d.type !== 'despesa' && !d.to ? 'to' : '';
    if (need) {
      const opts = S.accounts.filter(a => need === 'to' ? a.type !== 'cartao' || d.type === 'transferencia' : true).filter(a => a.id !== (need === 'from' ? d.to : d.from));
      return wa.sendList(to, draftText(S, d, today) + `\n\n*${need === 'from' ? 'De qual conta ou cartão saiu?' : 'Em qual conta entrou?'}*`, 'Escolher conta', opts.map(a => ({ id: `acc:${need}:${a.id}`, title: a.name, desc: C.ACCT_TYPES[a.type] })));
    }
    return wa.sendButtons(to, draftText(S, d, today) + (st.queue.length > 1 ? `\n\n(1 de ${st.queue.length})` : ''), [{ id: 'ok', title: '✅ Confirmar' }, { id: 'fix', title: '✏️ Corrigir' }, { id: 'no', title: '✖️ Descartar' }]);
  };
  const save = async () => {
    const d = st.queue[0]; if (!d) return say('Não tenho nada esperando confirmação. Me diga um gasto, por exemplo “gastei 45 no mercado”.');
    const err = C.checkDraft(S, d); if (err) { await say(err); return show() }
    const txs = C.draftToTx(S, { ...d, via: 'whatsapp' }, uid);
    let ok = false; try { ok = await data.addTx(user.user_id, txs) } catch (e) { ok = false }
    if (!ok) return say('⚠️ Não consegui gravar agora, então *nada entrou*. Toque em Confirmar de novo em instantes.');
    S.tx.push(...txs); st.queue.shift(); st.fixing = false; st.last = { ids: txs.map(t => t.id), desc: d.desc, amount: d.amount };
    await wa.sendButtons(to, '✅ *Gravado e conferido*\n' + C.receipt(S, txs, today).join('\n'), [{ id: 'undo', title: '↩️ Desfazer' }]);
    if (st.queue.length) await show();
  };
  const undo = async () => {
    if (!st.last?.ids?.length) return say('Não encontrei um lançamento recente para desfazer.');
    let ok = false; try { ok = await data.removeTx(user.user_id, st.last.ids, L.months) } catch (e) { ok = false }
    if (!ok) return say('⚠️ Não consegui desfazer agora. Tente de novo em instantes ou apague no app.');
    const was = st.last; st.last = null;
    return say(`↩️ Desfeito: ${was.desc} · ${C.fmt(was.amount)} não está mais nos seus lançamentos.`);
  };

  // botões e listas
  const b = m.button || '';
  if (b) {
    if (b === 'ok') await save();
    else if (b === 'no') { const d = st.queue.shift(); st.fixing = false; await say(d ? 'Descartei. Nada foi gravado.' : 'Ok.'); await show() }
    else if (b === 'fix') { st.fixing = true; await say('O que eu mudo? Ex.: “foi 52”, “no cartão Inter”, “ontem”, “categoria lazer”, “em 3x”.') }
    else if (b === 'undo') await undo();
    else if (b.startsWith('acc:')) { const [, k, id] = b.split(':'); const d = st.queue[0]; if (d && C.acct(S, id)) { d[k] = id; d.guessed = []; d.missing = []; if (d.type === 'transferencia' && /fatura/i.test(d.desc)) { const v = C.invoiceToPay(S, d.to, today); if (v) d.inv = v.key } } await show() }
    else if (b.startsWith('pay:')) { // "Paguei" de um lembrete de fixo
      const [, rid, mm] = b.split(':'); const r = S.recurring.find(x => x.id === rid); const s = r && C.recStatus(S, r, mm, today);
      if (!r || !s) await say('Não achei esse fixo.'); else if (s.st === 'pago') await say(`${r.desc} de ${C.mesNome(mm)} já está marcado como pago. 👍`);
      else { st.queue.unshift({ type: r.type, amount: r.amount, desc: r.desc, cat: r.cat, from: r.from || '', to: r.to || '', payee: r.payee || '', date: s.due > today ? today : s.due, paid: true, rec: r.id, parcelas: 1, guessed: [], missing: [] }); await save() }
    }
    else if (b.startsWith('inv:')) { const [, id, key] = b.split(':'); const v = C.invoices(S, id, today).find(x => x.key === key); if (v) { st.queue.unshift({ type: 'transferencia', amount: v.left, desc: `Pagamento da ${v.name.toLowerCase()}`, from: C.acct(S, S.settings?.defaultAccount)?.id || S.accounts.find(a => a.type === 'corrente')?.id || '', to: id, date: today, paid: true, inv: key, parcelas: 1, guessed: [], missing: [] }); await show() } }
    return finish();
  }

  if (m.type === 'audio') { await say('Ainda não consigo ouvir áudio por aqui. Me manda escrito, tipo “gastei 45 no mercado”, ou uma foto do comprovante.'); return finish() }

  if (m.type === 'image') {
    if (!ai) { await say('Ler foto ainda não está ligado. Me manda escrito, tipo “gastei 45 no mercado”.'); return finish() }
    if (!(await ai.allowed(user.user_id))) { await say('Suas leituras com IA deste mês acabaram no plano Grátis. Escrevendo continua liberado: “gastei 45 no mercado”.'); return finish() }
    try {
      const img = await wa.media(m.imageId);
      const r = await ai.turn({ S, today, content: [{ type: 'image', source: { type: 'base64', media_type: img.mime || 'image/jpeg', data: img.data } }, { type: 'text', text: 'Este é um comprovante, nota fiscal, recibo, Pix ou aviso de banco. Extraia UM lançamento e use propor_lancamento, sem perguntas.' + (m.caption ? '\nLegenda: ' + m.caption : '') }] });
      if (r.drafts.length) { st.queue = r.drafts; await show() } else await say('Não consegui ler esse comprovante. Me diz escrito: valor, onde e qual conta.');
    } catch (e) { await say('Não consegui ler a foto agora. Me diz escrito: valor, onde e qual conta.') }
    return finish();
  }

  if (!text) return finish();
  if (/^(ajuda|menu|oi|ola|bom dia|boa tarde|boa noite|help|comandos)$/.test(n)) { await say(HELP); return finish() }
  if (/^(desfazer|desfaz|apaga o ultimo|apagar o ultimo)$/.test(n)) { await undo(); return finish() }

  const p = st.queue[0];
  if (p && !STRONG.test(n)) {
    if (YES.test(n)) { await save(); return finish() }
    if (NO.test(n)) { st.queue.shift(); st.fixing = false; await say('Descartei. Nada foi gravado.'); await show(); return finish() }
    const f = C.applyFix(S, p, text, today);
    if (f) { st.queue[0] = f.d; st.fixing = false; await say(`Corrigi: ${f.changes.join(', ')}.`); await show(); return finish() }
    if (st.fixing) { await say('Não entendi a correção. Exemplos: “foi 52”, “no cartão Inter”, “ontem”, “categoria lazer”. Ou toque em Descartar.'); return finish() }
  }
  const drafts = C.parseText(S, text, today);
  if (drafts.length) { st.queue = drafts; st.fixing = false; if (drafts.length > 1) await say(`Entendi ${drafts.length} lançamentos. Vou mostrar um de cada vez.`); await show(); return finish() }
  const a = C.answer(S, text, today);
  if (a) { await say(a); return finish() }
  if (ai && (await ai.allowed(user.user_id))) {
    try {
      const r = await ai.turn({ S, today, history: (st.hist || []).slice(-6), content: text });
      st.hist = [...(st.hist || []), { role: 'user', content: text }, { role: 'assistant', content: r.text || '(rascunho mostrado)' }].slice(-8);
      if (r.text) await say(r.text);
      if (r.drafts.length) { st.queue = r.drafts; await show() }
      if (!r.text && !r.drafts.length) await say(HELP);
    } catch (e) { await say('Não consegui pensar nisso agora. Tente de novo em instantes.') }
    return finish();
  }
  await say('Não entendi. ' + HELP);
  return finish();
}

// Lembretes do dia: o que vence hoje ou amanhã, atrasados (no 1º, 3º e 7º dia) e fatura que fecha.
export function reminders(S, today) {
  const out = [];
  for (const x of C.alerts(S, today, 1)) {
    const late = C.daysBetween(x.due, today);
    if (x.kind !== 'close' && late > 0 && ![1, 3, 7].includes(late)) continue;
    out.push(x);
  }
  return out;
}
export function reminderText(S, list, today) {
  return list.map(x => x.kind === 'close'
    ? `• ${x.name} ${x.due === today ? 'hoje' : 'amanhã'} (${C.fmt(x.amount)}). Compras a partir daí vão para a próxima.`
    : `• ${x.name}: ${C.fmt(x.amount)}, ${C.whenTxt(x.due, today)}`).join('\n');
}
