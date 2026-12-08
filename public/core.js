/* Rumo · núcleo das contas.
   Mesmo arquivo no app (navegador), no WhatsApp e na IA do servidor, para que os três
   façam exatamente a mesma conta: saldos, faturas por ciclo, fixos, avisos e a leitura
   de frases como "gastei 45 no mercado no nubank".
   Nada aqui mexe na tela nem na rede: recebe os dados (S) e a data de hoje. */
(function (G) {
'use strict';
const pad = n => String(n).padStart(2, '0');
const ym = d => String(d).slice(0, 7);
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const addM = (m, n) => { let [y, mo] = m.split('-').map(Number); mo += n; while (mo > 12) { mo -= 12; y++ } while (mo < 1) { mo += 12; y-- } return `${y}-${pad(mo)}` };
const dim = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate() };
const addDays = (d, n) => { const [y, m, da] = d.split('-').map(Number); const x = new Date(y, m - 1, da + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}` };
const daysBetween = (a, b) => { const [y, m, d] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number); return Math.round((new Date(y2, m2 - 1, d2) - new Date(y, m - 1, d)) / 864e5) };
const dayIn = (m, d) => `${m}-${pad(Math.min(Number(d) || 1, dim(m)))}`;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesNome = m => MESES[Number(m.slice(5, 7)) - 1];
const brDate = d => `${d.slice(8)}/${d.slice(5, 7)}`;
const fmt = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const TYPES = { despesa: 'Despesa', receita: 'Receita', transferencia: 'Transferência' };
const ACCT_TYPES = { corrente: 'Conta corrente', poupanca: 'Poupança', carteira: 'Dinheiro', investimento: 'Investimento', cartao: 'Cartão de crédito' };

const acct = (S, id) => S.accounts.find(a => a.id === id);
const cat = (S, id) => S.categories.find(c => c.id === id);
const acctName = (S, id) => acct(S, id)?.name || '—';

/* ---------- saldos ---------- */
// Saldo de hoje: lançamentos futuros (como parcelas dos próximos meses) ainda não contam.
function balance(S, id, today) { const a = acct(S, id); let b = Number(a?.initial) || 0; for (const t of S.tx) { if (!t.paid || t.date > today) continue; if (t.to === id) b += t.amount; if (t.from === id) b -= t.amount } return r2(b) }
function totals(S, today) { let contas = 0, cartoes = 0; for (const a of S.accounts) { const b = balance(S, a.id, today); if (a.type === 'cartao') cartoes += b; else contas += b } return { contas: r2(contas), cartoes: r2(cartoes), liq: r2(contas + cartoes) } }
function route(S, t) {
  if (t.type === 'despesa') return `${acctName(S, t.from)} → ${t.payee || cat(S, t.cat)?.name || 'despesa'}`;
  if (t.type === 'receita') return `${t.payee || cat(S, t.cat)?.name || 'receita'} → ${acctName(S, t.to)}`;
  return `${acctName(S, t.from)} → ${acctName(S, t.to)}`;
}
function monthTx(S, m) { return S.tx.filter(t => ym(t.date) === m) }
function summary(S, m) { const tx = monthTx(S, m).filter(t => !t.adj); let inc = 0, exp = 0; for (const t of tx) { if (t.type === 'receita') inc += t.amount; if (t.type === 'despesa') exp += t.amount } return { inc: r2(inc), exp: r2(exp), res: r2(inc - exp), tx } }

/* ---------- cartão: fatura por ciclo ----------
   Compra feita ANTES do dia de fechamento entra na fatura que fecha neste mês;
   no dia do fechamento ou depois, vai para a seguinte. A fatura leva o nome do mês
   em que vence (como os bancos fazem). Sem dia de fechamento cadastrado, usamos
   7 dias antes do vencimento e avisamos que é uma estimativa. */
function cardDays(a) {
  const due = Math.min(31, Math.max(1, Number(a.dueDay) || 10));
  let close = Number(a.closeDay);
  const estimated = !(close >= 1 && close <= 31);
  if (estimated) { close = due - 7; if (close < 1) close += 30 }
  return { due, close, estimated };
}
// Mês (AAAA-MM) em que vence a fatura onde cai uma compra feita na data d.
function invoiceKey(a, d) {
  const { due, close } = cardDays(a);
  const m = ym(d), day = Number(d.slice(8));
  const closeM = day < Math.min(close, dim(m)) ? m : addM(m, 1);
  return due > close ? closeM : addM(closeM, 1);
}
function invoiceDates(a, key) {
  const { due, close } = cardDays(a);
  const closeM = due > close ? key : addM(key, -1);
  return { close: dayIn(closeM, close), due: dayIn(key, due) };
}
// Todas as faturas de um cartão, da mais antiga à mais nova, com o que foi pago de cada uma.
function invoices(S, id, today) {
  const a = acct(S, id); if (!a || a.type !== 'cartao') return [];
  const map = {}; const get = k => map[k] || (map[k] = { key: k, items: [], charges: 0, credits: 0, paid: 0 });
  const pays = [];
  for (const t of S.tx) {
    if (t.from === id) { const v = get(t.inv || invoiceKey(a, t.date)); v.items.push(t); v.charges += t.amount }
    else if (t.to === id) {
      if (t.type === 'transferencia') { if (t.paid && t.date <= today) pays.push(t) }
      else { const v = get(t.inv || invoiceKey(a, t.date)); v.items.push(t); v.credits += t.amount } // estorno
    }
  }
  const opening = -(Number(a.initial) || 0); // "fatura atual" informada ao cadastrar o cartão
  const openKey = invoiceKey(a, today);
  if (opening > 0.004) {
    const first = a.since || S.tx.filter(t => t.from === id || t.to === id).map(t => t.date).sort()[0] || today;
    get(invoiceKey(a, first)).charges += opening;
  }
  get(openKey);
  const list = Object.values(map).sort((x, y) => x.key < y.key ? -1 : 1);
  for (const v of list) { v.total = r2(v.charges - v.credits); Object.assign(v, invoiceDates(a, v.key)) }
  // pagamentos: primeiro na fatura indicada; o resto vai para a fatura em aberto mais antiga
  pays.sort((x, y) => x.date < y.date ? -1 : 1);
  let spare = 0;
  for (const p of pays) { const v = p.inv && map[p.inv]; if (v) v.paid += p.amount; else spare += p.amount }
  for (const v of list) { const over = v.paid - v.total; if (over > 0) { spare += over; v.paid = v.total } }
  for (const v of list) { if (spare <= 0) break; const need = v.total - v.paid; if (need > 0) { const k = Math.min(need, spare); v.paid += k; spare -= k } }
  for (const v of list) {
    v.paid = r2(v.paid); v.left = r2(Math.max(0, v.total - v.paid));
    v.status = v.key > openKey ? 'futura' : v.key === openKey && today < v.close ? 'aberta'
      : v.left <= 0.009 ? 'paga' : today > v.due ? 'atrasada' : 'fechada';
    v.name = `Fatura de ${mesNome(v.key)}`;
  }
  list.credit = r2(spare); // pago a mais: abate das próximas
  return list;
}
// Resumo do cartão para a tela e para as respostas: aberta, fechada a pagar, próximas, limite.
function cardState(S, id, today) {
  const a = acct(S, id); const L = invoices(S, id, today);
  const open = L.find(v => v.status === 'aberta') || null;
  const toPay = L.filter(v => v.status === 'fechada' || v.status === 'atrasada');
  const future = L.filter(v => v.status === 'futura');
  const used = r2(L.reduce((s, v) => s + Math.max(0, v.total - v.paid), 0));
  return { a, list: L, open, toPay, future, used, free: a.limit ? r2(a.limit - used) : null, days: cardDays(a) };
}
// Qual fatura pagar agora: a fechada mais antiga; se não houver, a aberta.
function invoiceToPay(S, id, today) { const c = cardState(S, id, today); return c.toPay[0] || (c.open && c.open.left > 0.009 ? c.open : null) }

/* ---------- fixos e avisos ---------- */
function recStatus(S, r, m, today) { if (r.start && m < r.start) return null; const t = S.tx.find(t => t.rec === r.id && ym(t.date) === m); const due = dayIn(m, r.day); if (t) return { st: 'pago', t, due }; if (due < today) return { st: 'atrasado', due }; return { st: 'pendente', due } }
function alerts(S, today, days) {
  const lim = addDays(today, Number(days ?? S.settings?.alertDays ?? 3)); const out = []; const cur = ym(today);
  for (const m of [addM(cur, -1), cur, addM(cur, 1)]) for (const r of S.recurring) { if (!r.active || r.type === 'receita') continue; const s = recStatus(S, r, m, today); if (!s || s.st === 'pago' || s.due > lim) continue; out.push({ kind: 'rec', r, m, due: s.due, amount: r.amount, name: r.desc, from: acctName(S, r.from) }) }
  for (const t of S.tx) { if (t.paid || t.type === 'receita' || t.date > lim) continue; out.push({ kind: 'tx', t, due: t.date, amount: t.amount, name: t.desc || cat(S, t.cat)?.name || 'Conta', from: acctName(S, t.from) }) }
  for (const a of S.accounts) {
    if (a.type !== 'cartao') continue;
    const c = cardState(S, a.id, today);
    for (const v of c.toPay) if (v.due <= lim) out.push({ kind: 'card', a, inv: v.key, due: v.due, amount: v.left, name: `${v.name} do ${a.name}`, from: '' });
    // fecha amanhã ou hoje: bom momento para lembrar (compras a partir do fechamento vão para a próxima)
    if (c.open && c.open.total > 0 && daysBetween(today, c.open.close) <= 1 && daysBetween(today, c.open.close) >= 0) out.push({ kind: 'close', a, inv: c.open.key, due: c.open.close, amount: c.open.total, name: `${c.open.name} do ${a.name} fecha`, from: '' });
  }
  return out.sort((x, y) => x.due < y.due ? -1 : 1);
}
function whenTxt(due, today) { const n = daysBetween(today, due); return n < 0 ? (n === -1 ? 'venceu ontem' : `venceu há ${-n} dias`) : n === 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : `vence em ${n} dias` }
// Quanto ainda entra (+) e sai (−) das contas até o fim do mês: fixos, pendentes e faturas de cartão que vencem no mês.
function forecast(S, m, today) {
  let f = 0;
  for (const r of S.recurring) { if (!r.active) continue; const s = recStatus(S, r, m, today); if (!s || s.st === 'pago') continue; if (r.type === 'receita') f += r.amount; else if (r.type === 'despesa' && acct(S, r.from)?.type !== 'cartao') f -= r.amount }
  for (const t of monthTx(S, m)) if (!t.paid) { if (t.type === 'receita') f += t.amount; if (t.type === 'despesa' && acct(S, t.from)?.type !== 'cartao') f -= t.amount }
  for (const a of S.accounts) if (a.type === 'cartao') for (const v of invoices(S, a.id, today)) if (ym(v.due) === m && v.status !== 'paga' && v.status !== 'futura') f -= v.left;
  return r2(f);
}

/* ---------- metas ---------- */
function goalSaved(S, g, today) { let v = Number(g.base) || 0; for (const t of S.tx) { if (t.goal !== g.id || !t.paid || t.date > today) continue; if (t.to === g.acct) v += t.amount; else if (t.from === g.acct) v -= t.amount } return r2(v) }
function goalInfo(S, g, today) { const saved = goalSaved(S, g, today), left = Math.max(0, g.target - saved), pct = g.target ? Math.min(100, saved / g.target * 100) : 0; let per = null, n = null; if (g.deadline && left > 0) { const [y1, m1] = ym(today).split('-').map(Number), [y2, m2] = g.deadline.split('-').map(Number); n = Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1); per = left / n } return { saved, left, pct, per, n } }

/* ---------- categorias por palavra-chave ---------- */
const KEYWORDS = [
  ['Mercado', /supermerc|mercado|atacad|carrefour|assai|pao de acucar|hortifruti|sacolao|feira|extra hiper|big bompreco|savegnago|zaffari|condor|muffato/],
  ['Alimentação', /ifood|rappi|restaurante|lanchonete|padaria|burger|mcdonald|bk |pizza|cafe|cafeteria|sushi|bar e rest|churrasc|delivery|subway|starbucks|outback|lanche|almoco|jantar|marmita|acai/],
  ['Transporte', /uber|99 ?app|99 ?pop|99 ?taxi|\b99\b|posto|combust|gasolina|etanol|shell|ipiranga|petrobras|br mania|estacion|sem parar|conectcar|veloe|pedagio|metro|cptm|onibus|bilhete unico|cabify|localiza|movida|taxi/],
  ['Saúde', /farmacia|drogaria|droga|raia|pacheco|panvel|hospital|clinica|laborat|odonto|dentista|medic|remedio|consulta|exame|unimed|amil|sulamerica|bradesco saude|hapvida|smartfit|academia|wellhub|gympass/],
  ['Assinaturas', /netflix|spotify|prime video|amazon prime|disney|youtube|hbo|max\.com|globoplay|apple\.com|icloud|google one|deezer|paramount|chatgpt|openai|claude|anthropic|microsoft|adobe|canva|dropbox|assinatura/],
  ['Compras', /amazon|mercado ?livre|mercadolivre|magalu|magazine|shopee|shein|americanas|aliexpress|casas bahia|renner|riachuelo|c ?& ?a|zara|centauro|netshoes|kabum|leroy|decathlon|roupa|tenis|sapato|presente/],
  ['Moradia', /aluguel|condominio|imobiliaria|quintoandar/],
  ['Contas da casa', /energia|conta de luz|\bluz\b|enel|cemig|copel|celesc|light|neoenergia|coelba|sabesp|copasa|sanepar|cedae|agua|esgoto|gas natural|comgas|\bgas\b|claro|vivo|tim |oi fibra|net servicos|internet|telefon|celular/],
  ['Educação', /escola|colegio|curso|faculdade|universidade|udemy|alura|livraria|livro|mensalidade escolar/],
  ['Impostos e taxas', /\biof\b|tarifa|juros|anuidade|imposto|darf|ipva|iptu|multa|encargo|taxa/],
  ['Lazer', /cinema|cinemark|ingresso|sympla|eventim|show|teatro|steam|playstation|xbox|nintendo|hotel|airbnb|booking|decolar|latam|gol linhas|azul linhas|viagem|cerveja|balada/],
  ['Salário', /salario|folha de pag|pagamento de salario|proventos|remuneracao/],
  ['Rendimentos', /rendimento|rend pago|juros sobre|dividendo|resgate|rendeu/],
  ['Reembolsos', /estorno|reembolso|cashback|devolucao/]];
function guessCat(S, desc, type) {
  const kind = type === 'receita' ? 'receita' : 'despesa';
  const n = norm(desc); const key = n.split(' ').slice(0, 2).join(' ');
  for (const c of S.categories) if (c.kind === kind && n && new RegExp('\\b' + norm(c.name) + '\\b').test(n)) return c.id;
  for (let i = S.tx.length - 1; i >= 0; i--) { const t = S.tx[i]; if (t.type === type && t.cat && key && norm(t.payee || t.desc).startsWith(key)) return t.cat }
  for (const [name, re] of KEYWORDS) { const c = S.categories.find(c => c.name === name && c.kind === kind); if (c && re.test(n)) return c.id }
  const fb = S.categories.find(c => c.name === (type === 'receita' ? 'Outras receitas' : 'Outros gastos')); return fb?.id || '';
}

/* ---------- entender frases ---------- */
const NUM = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
const RX_REC = /\b(recebi|ganhei|caiu|cairam|entrou|entraram|salario|me pagou|me pagaram|me pagaram|reembolso|rendeu|rendimento|vendi|deposit(?:aram|ou) pra mim|pix recebido|recebido)\b/;
const RX_TR = /\b(transferi|transferencia|guardei|apliquei|investi|resgatei|saquei|paguei a fatura|paguei fatura|pagamento da fatura|pagar a fatura|pagar fatura|mandei pra poupanca|coloquei na poupanca|tirei da poupanca)\b/;
const RX_VERB = /\b(gastei|paguei|comprei|torrei|custou|foi|deu|pix|recebi|ganhei|caiu|entrou|transferi|guardei|apliquei|investi|saquei|vendi|almocei|jantei|abasteci|lancei|lanca|lancar|anota|anote|registra|registre)\b/;
const RX_ASK = /^(quanto|qual|quais|como|onde|quando|posso|devo|consigo|o que|oque|me (mostra|diz|fala|explica)|mostra|resumo|saldo|fatura|e o|e a|tenho|ja paguei|por que|pq|vale)\b|\?\s*$/;
const HINT_CARD = /\b(cartao|credito|no credito|crediario)\b/, HINT_DEB = /\b(debito|pix|conta corrente|na conta|transferencia)\b/, HINT_CASH = /\b(dinheiro|especie|carteira|em maos|vivo)\b/;
const STOP = new Set('eu hoje ontem anteontem gastei paguei comprei torrei custou foi deu de do da dos das no na nos nas em um uma uns umas o a os as com pra pro para por pelo pela reais real r conto contos pila mil x vezes parcelas parcelado parcela vista a vista cartao credito debito pix dinheiro especie carteira conta corrente recebi ganhei caiu entrou transferi guardei apliquei investi saquei me lanca lancar anota anote registra registre ai aí que sao sao meu minha meus minhas mes dia'.split(' '));

function parseMoney(s) { s = String(s).trim(); if (/,/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = Number(s); return isFinite(n) ? n : NaN }
// Acha contas citadas no texto, pela ordem em que aparecem. "cartão inter" casa com o cartão; "inter" sozinho, com a conta.
function findAccounts(S, n) {
  const hits = [];
  for (const a of S.accounts) {
    const nm = norm(a.name); const words = nm.split(' ').filter(w => w.length >= 3 && !['conta', 'cartao', 'banco', 'corrente', 'credito'].includes(w));
    let pos = n.search(new RegExp('\\b' + nm + '\\b'));
    let score = 2;
    if (pos < 0) for (const w of words) { const p = n.search(new RegExp('\\b' + w + '\\b')); if (p >= 0) { pos = p; score = 1; break } }
    if (pos >= 0) hits.push({ a, pos, score });
  }
  return hits.sort((x, y) => x.pos - y.pos || y.score - x.score);
}
function pickBy(hits, type) { return hits.find(h => (h.a.type === 'cartao') === (type === 'cartao')) }
function defaultAccount(S, kind) {
  const pref = kind === 'cartao' ? S.settings?.defaultCard : S.settings?.defaultAccount;
  if (pref && acct(S, pref)) return acct(S, pref);
  if (kind === 'cartao') { const cs = S.accounts.filter(a => a.type === 'cartao'); return cs.length === 1 ? cs[0] : null }
  if (kind === 'carteira') return S.accounts.find(a => a.type === 'carteira') || null;
  return S.accounts.find(a => a.type === 'corrente') || S.accounts.find(a => a.type !== 'cartao') || null;
}
function parseDateWords(n, today, raw) {
  if (/\banteontem\b/.test(n)) return addDays(today, -2);
  if (/\bontem\b/.test(n)) return addDays(today, -1);
  let m = n.match(/\b(\d{1,2}) (\d{1,2})(?: (\d{2,4}))?\b/); // 05/12 vira "05 12" depois do norm
  if (m && /\d{1,2}\/\d{1,2}/.test(raw || '')) { let y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : today.slice(0, 4); const d = `${y}-${pad(m[2])}-${pad(m[1])}`; if (Number(m[2]) <= 12 && Number(m[1]) <= 31) return d > today && !m[3] ? `${Number(y) - 1}-${pad(m[2])}-${pad(m[1])}` : d }
  m = n.match(/\bdia (\d{1,2})\b/);
  if (m) { const d = Number(m[1]); if (d >= 1 && d <= 31) { let mm = ym(today); if (d > Number(today.slice(8))) mm = addM(mm, -1); return dayIn(mm, d) } }
  return null;
}
// Uma frase → um lançamento (ou null se não parece lançamento).
function parseOne(S, raw, today) {
  const rawL = String(raw).toLowerCase();
  const n = norm(raw);
  // parcelas
  let parcelas = 1; let pm = rawL.match(/\b(\d{1,2})\s*x\b/) || rawL.match(/\bem\s+(\d{1,2})\s*(?:vezes|parcelas|x)\b/) || rawL.match(/\b(\d{1,2})\s*parcelas\b/);
  if (pm) parcelas = Math.max(1, Math.min(24, Number(pm[1])));
  // valor: tira datas, parcelas e horários antes de procurar
  let clean = rawL.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ').replace(/\b\d{1,2}\s*x\b/g, ' ').replace(/\bem\s+\d{1,2}\s*(?:vezes|parcelas|x)\b/g, ' ').replace(/\b\d{1,2}\s*parcelas\b/g, ' ').replace(/\bdia\s+\d{1,2}\b/g, ' ').replace(/\b\d{1,2}h(\d{2})?\b/g, ' ').replace(/\b\d{1,2}:\d{2}\b/g, ' ');
  const re = new RegExp('(?:r\\$\\s*)?' + NUM + '(\\s*mil\\b)?', 'g'); let mm, amount = NaN;
  const found = [];
  while ((mm = re.exec(clean))) { let v = parseMoney(mm[1]); if (mm[2]) v *= 1000; if (v > 0) found.push({ v, hasR: /r\$/.test(mm[0]) }) }
  if (found.length) amount = (found.find(f => f.hasR) || found[0]).v;
  const looksLanc = RX_VERB.test(n) || (found.length && !RX_ASK.test(rawL.trim()));
  if (!(amount > 0) || !looksLanc || (RX_ASK.test(rawL.trim()) && !/\b(gastei|paguei|comprei|recebi|ganhei|transferi|guardei)\b/.test(n))) return null;
  const type = RX_TR.test(n) ? 'transferencia' : RX_REC.test(n) ? 'receita' : 'despesa';
  const hits = findAccounts(S, n);
  const wantCard = HINT_CARD.test(n), wantCash = HINT_CASH.test(n) && !/\bvivo\b/.test(n), wantDeb = HINT_DEB.test(n);
  const guessed = [];
  let from = '', to = '';
  const chooseOwn = () => {
    let h = wantCard ? pickBy(hits, 'cartao') : wantDeb || wantCash ? pickBy(hits, 'conta') : hits[0];
    if (!h && hits.length) h = hits[0];
    if (h) return h.a;
    const a = defaultAccount(S, wantCard ? 'cartao' : wantCash ? 'carteira' : 'conta'); if (a && !wantCard && !wantCash) guessed.push('conta'); return a;
  };
  if (type === 'despesa') from = chooseOwn()?.id || '';
  else if (type === 'receita') to = (pickBy(hits, 'conta')?.a || (hits[0]?.a?.type !== 'cartao' && hits[0]?.a) || (() => { const a = defaultAccount(S, wantCash ? 'carteira' : 'conta'); if (a) guessed.push('conta'); return a })())?.id || '';
  else {
    const fatura = /fatura/.test(n);
    if (fatura) {
      to = (pickBy(hits, 'cartao')?.a || defaultAccount(S, 'cartao'))?.id || '';
      from = (pickBy(hits, 'conta')?.a || (() => { const a = defaultAccount(S, 'conta'); if (a) guessed.push('conta'); return a })())?.id || '';
    } else {
      // "da X para Y": o que vem depois de para/pra/na/no é o destino
      const own = hits.filter(h => h.a.type !== 'cartao');
      const dest = own.find(h => /\b(para|pra|pro|na|no|em)\s*$/.test(n.slice(0, h.pos).trim().split(' ').slice(-1)[0] + ' ') || /\b(para|pra|pro|na|no|em)\s+(a\s+|o\s+)?$/.test(n.slice(Math.max(0, h.pos - 8), h.pos)));
      if (own.length >= 2) { to = (dest || own[1]).a.id; from = own.find(h => h.a.id !== to).a.id }
      else if (own.length === 1) { const poup = /\b(guardei|apliquei|investi|poupanca)\b/.test(n) && !/\b(resgatei|tirei)\b/.test(n); const other = /\b(resgatei|tirei|saquei)\b/.test(n); if (poup && own[0].a.type === 'corrente') { from = own[0].a.id; to = (S.accounts.find(a => a.type === 'poupanca' || a.type === 'investimento'))?.id || '' } else if (other) { from = own[0].a.id; to = defaultAccount(S, /saquei/.test(n) ? 'carteira' : 'conta')?.id || '' } else { to = own[0].a.id; from = (S.accounts.find(a => a.type === 'corrente' && a.id !== to))?.id || ''; guessed.push('conta') } }
      else { from = defaultAccount(S, 'conta')?.id || ''; to = (S.accounts.find(a => a.type === 'poupanca' || a.type === 'investimento'))?.id || ''; guessed.push('conta') }
      if (from === to) to = '';
    }
  }
  // descrição: o que sobra tirando verbos, valores, contas e palavras de ligação
  let rest = ' ' + n + ' ';
  for (const h of hits) { rest = rest.replace(new RegExp('\\b' + norm(h.a.name) + '\\b', 'g'), ' '); for (const w of norm(h.a.name).split(' ')) if (w.length >= 3) rest = rest.replace(new RegExp('\\b' + w + '\\b', 'g'), ' ') }
  rest = rest.replace(/\b\d+x?\b/g, ' ').split(' ').filter(w => w && !STOP.has(w)).join(' ').trim();
  const words = String(raw).split(/\s+/); // recupera acentos e maiúsculas do texto original
  const nice = rest.split(' ').map(w => words.find(o => norm(o) === w) || w).join(' ').replace(/[.,;!]+$/, '');
  let desc = nice ? nice[0].toUpperCase() + nice.slice(1) : '';
  if (type === 'transferencia' && /fatura/.test(n)) desc = 'Pagamento da fatura';
  if (!desc) desc = type === 'receita' ? 'Receita' : type === 'transferencia' ? 'Transferência' : 'Gasto';
  desc = desc.slice(0, 60);
  const date = parseDateWords(n, today, rawL) || today;
  const c = type === 'transferencia' ? '' : guessCat(S, desc + ' ' + n, type);
  const d = { type, amount: r2(amount), desc, cat: c, from, to, payee: '', date, paid: true, parcelas: type === 'despesa' ? parcelas : 1 };
  if (type === 'transferencia' && /fatura/.test(n) && to) { const v = invoiceToPay(S, to, today); if (v) d.inv = v.key }
  // é um fixo cadastrado ("paguei o aluguel")? liga ao fixo do mês, para ele sair de "a pagar"
  if (type !== 'transferencia') {
    const r = S.recurring.find(r => r.active && r.type === type && norm(r.desc).length >= 3 && (norm(desc).includes(norm(r.desc)) || norm(r.desc).includes(norm(desc))) && recStatus(S, r, ym(date), today)?.st !== 'pago');
    if (r) { d.rec = r.id; if (r.cat) d.cat = r.cat; if (guessed.includes('conta')) { if (type === 'despesa' && r.from) d.from = r.from; if (type === 'receita' && r.to) d.to = r.to; guessed.splice(guessed.indexOf('conta'), 1) } }
  }
  d.guessed = guessed;
  d.missing = [];
  if (type !== 'receita' && !d.from) d.missing.push('de qual conta saiu');
  if (type !== 'despesa' && !d.to) d.missing.push('em qual conta entrou');
  return d;
}
// Texto → lista de rascunhos. "gastei 30 no uber e 50 no mercado" vira dois.
function parseText(S, text, today) {
  const parts = String(text || '').split(/\n|;|\s+e\s+(?=(?:(?:gastei|paguei|comprei|recebi|ganhei|transferi|guardei|mais)\b|r?\$?\s*\d))/i).map(s => s.trim()).filter(Boolean);
  const out = []; let last = null;
  for (const p of parts) {
    let src = p;
    // "e 50 no mercado" herda o verbo e a conta da frase anterior quando não diz outro
    if (last && !RX_VERB.test(norm(p))) src = (last.type === 'receita' ? 'recebi ' : 'gastei ') + p + (findAccounts(S, norm(p)).length || HINT_CARD.test(norm(p)) || HINT_CASH.test(norm(p)) || HINT_DEB.test(norm(p)) ? '' : ' ' + (acct(S, last.from || last.to)?.name || ''));
    const d = parseOne(S, src, today);
    if (d) { out.push(d); last = d } else if (!out.length) return [];
  }
  return out;
}
// Correção por texto de um rascunho pendente: "foi 52", "no inter", "ontem", "em 3x", "categoria mercado".
function applyFix(S, d, text, today) {
  const raw = String(text).toLowerCase(), n = norm(text); const ch = [];
  if (/^(nao|errado|cancela|cancelar|esquece|apaga)\b/.test(n) && n.split(' ').length <= 2) return null;
  const nd = { ...d };
  const am = raw.replace(/\b\d{1,2}\s*x\b/g, ' ').replace(/\bdia\s+\d{1,2}\b/g, ' ').match(new RegExp('(?:r\\$\\s*)?' + NUM + '(\\s*mil\\b)?'));
  if (am) { let v = parseMoney(am[1]); if (am[2]) v *= 1000; if (v > 0 && v !== d.amount) { nd.amount = r2(v); ch.push('valor ' + fmt(v)) } }
  const pm = raw.match(/\b(\d{1,2})\s*x\b/) || raw.match(/\bem\s+(\d{1,2})\s*(?:vezes|parcelas)\b/); if (pm && nd.type === 'despesa') { nd.parcelas = Math.min(24, Number(pm[1])); ch.push(nd.parcelas > 1 ? nd.parcelas + 'x' : 'à vista') }
  if (/\ba vista\b/.test(n) && nd.parcelas > 1) { nd.parcelas = 1; ch.push('à vista') }
  const dt = parseDateWords(n, today, raw) || (/\bhoje\b/.test(n) ? today : null); if (dt && dt !== d.date) { nd.date = dt; ch.push('data ' + brDate(dt)) }
  const hits = findAccounts(S, n);
  const wantCard = HINT_CARD.test(n);
  let h = wantCard ? pickBy(hits, 'cartao') : hits[0];
  if (!h && wantCard) { const a = defaultAccount(S, 'cartao'); if (a) h = { a } }
  if (!h && HINT_CASH.test(n)) { const a = defaultAccount(S, 'carteira'); if (a) h = { a } }
  if (h) { if (nd.type === 'receita') nd.to = h.a.id; else if (nd.type === 'despesa') nd.from = h.a.id; else { if (/\b(de|da|do)\s*$/.test(n.slice(0, n.search(new RegExp('\\b' + norm(h.a.name).split(' ')[0]))).trim() + ' ')) nd.from = h.a.id; else nd.to = h.a.id } ch.push(h.a.name); nd.guessed = (nd.guessed || []).filter(x => x !== 'conta') }
  for (const c of S.categories) if (c.kind === (nd.type === 'receita' ? 'receita' : 'despesa') && new RegExp('\\b' + norm(c.name) + '\\b').test(n) && nd.type !== 'transferencia') { if (c.id !== d.cat) { nd.cat = c.id; ch.push('categoria ' + c.name) } break }
  if (/\b(e|era|foi) (uma )?receita\b|\brecebi\b/.test(n) && nd.type !== 'receita') { nd.type = 'receita'; nd.to = nd.from && acct(S, nd.from)?.type !== 'cartao' ? nd.from : defaultAccount(S, 'conta')?.id || ''; nd.from = ''; nd.parcelas = 1; nd.cat = guessCat(S, nd.desc, 'receita'); ch.push('receita') }
  const dm = String(text).match(/\b(?:descri[cç][aã]o|nome|chama|era|foi)\s*(?:é|e|:)?\s*["“]?([^"”]{3,40})["”]?$/i);
  if (dm && !am && !h && !dt && !ch.length) { nd.desc = dm[1].trim(); ch.push('descrição ' + nd.desc) }
  if (!ch.length) return null;
  nd.missing = [];
  if (nd.type !== 'receita' && !nd.from) nd.missing.push('de qual conta saiu');
  if (nd.type !== 'despesa' && !nd.to) nd.missing.push('em qual conta entrou');
  return { d: nd, changes: ch };
}

/* ---------- gravar (igual no app e no WhatsApp) ---------- */
// Rascunho → lançamentos prontos. Compra parcelada vira uma parcela por mês (centavos que sobram vão na 1ª).
function draftToTx(S, d, uid) {
  const o = { id: d.id || uid(), type: d.type, amount: r2(d.amount), desc: String(d.desc || '').slice(0, 80), cat: d.type === 'transferencia' ? '' : d.cat || '', from: d.type === 'receita' ? '' : d.from || '', to: d.type === 'despesa' ? '' : d.to || '', payee: String(d.payee || '').slice(0, 60), date: d.date, paid: d.paid !== false };
  if (d.rec) o.rec = d.rec; if (d.inv) o.inv = d.inv; if (d.goal) o.goal = d.goal; if (d.via) o.via = d.via;
  const n = Number(d.parcelas) || 1;
  if (!(n > 1 && o.type === 'despesa')) return [o];
  const grp = uid(), cents = Math.round(o.amount * 100), each = Math.floor(cents / n), base = String(o.desc || cat(S, o.cat)?.name || 'Compra'), day = Number(o.date.slice(8)), out = [];
  for (let k = 0; k < n; k++) { const m = addM(ym(o.date), k); out.push({ ...o, id: k ? uid() : o.id, amount: (each + (k ? 0 : cents - each * n)) / 100, desc: `${base} (${k + 1}/${n})`, date: dayIn(m, day), inst: { g: grp, n: k + 1, of: n, total: o.amount } }) }
  return out;
}
function checkDraft(S, d) {
  if (!(Number(d.amount) > 0)) return 'Falta o valor.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) return 'Data inválida.';
  if (d.type !== 'receita' && !acct(S, d.from)) return 'Falta dizer de qual conta ou cartão saiu.';
  if (d.type !== 'despesa' && !acct(S, d.to)) return 'Falta dizer em qual conta entrou.';
  if (d.type === 'transferencia' && d.from === d.to) return 'Origem e destino são a mesma conta.';
  return '';
}
// Linhas do "comprovante": o que foi gravado e como ficou a conta ou a fatura.
function receipt(S, txs, today) {
  const t = txs[0]; const lines = [];
  const v = fmt(t.inst ? t.inst.total : t.amount);
  lines.push(`${TYPES[t.type]}: ${t.inst ? t.desc.replace(/ \(\d+\/\d+\)$/, '') : t.desc} · ${v}`);
  lines.push(`${route(S, t)} · ${brDate(t.date)}${t.date > today ? ' (agendado)' : ''}`);
  if (t.inst) lines.push(`${t.inst.of}x de ${fmt(txs[txs.length - 1].amount)}${txs[0].amount !== txs[txs.length - 1].amount ? ` (a 1ª de ${fmt(t.amount)})` : ''}`);
  if (t.cat) lines.push(`Categoria: ${cat(S, t.cat)?.name || '—'}`);
  if (t.rec) { const r = S.recurring.find(r => r.id === t.rec); if (r) lines.push(`Fixo ${r.desc} de ${mesNome(ym(t.date))}: pago ✓`) }
  const show = id => {
    const a = acct(S, id); if (!a) return;
    if (a.type === 'cartao') {
      const st = cardState(S, id, today);
      if (t.from === id) {
        const k = invoiceKey(a, t.date); const v = st.list.find(x => x.key === k); const lastK = t.inst ? invoiceKey(a, txs[txs.length - 1].date) : k;
        lines.push(`Entra na fatura de ${mesNome(k)}${t.inst ? ` até a de ${mesNome(lastK)}` : ''} (fecha ${brDate(v.close)}, vence ${brDate(v.due)})${st.days.estimated ? ' *' : ''}`);
        lines.push(`${v.name} do ${a.name} agora: ${fmt(v.total)}`);
      } else { const p = st.toPay[0] || st.open; if (p) lines.push(`${p.name} do ${a.name}: falta ${fmt(p.left)}`); else lines.push(`${a.name}: nenhuma fatura em aberto`) }
      if (a.limit) lines.push(`Limite livre: ${fmt(st.free)}`);
      if (st.days.estimated) lines.push('* Fechamento estimado. Informe o dia em que a fatura fecha no cadastro do cartão.');
    } else lines.push(`Saldo ${a.type === 'carteira' ? 'da' : 'do'} ${a.name}: ${fmt(balance(S, id, today))}${t.date > today ? ' (o lançamento entra na data)' : t.paid ? '' : ' (pendente, ainda não conta)'}`);
  };
  if (t.type !== 'receita') show(t.from);
  if (t.type !== 'despesa') show(t.to);
  return lines;
}


/* ---------- respostas rápidas sem IA ----------
   Perguntas comuns respondidas direto dos dados, sem gastar IA e sem chance de inventar. */
function answer(S, text, today) {
  const n = norm(text); const cur = ym(today); const L = [];
  if (!RX_ASK.test(String(text).toLowerCase().trim()) && !/\b(saldo|fatura|vence|vencimento|previsao|sobra)\b/.test(n)) return null;
  const named = findAccounts(S, n).map(h => h.a);
  if (/\bfatura|cartao|limite\b/.test(n)) {
    const cs = (named.filter(a => a.type === 'cartao').length ? named.filter(a => a.type === 'cartao') : S.accounts.filter(a => a.type === 'cartao'));
    if (!cs.length) return 'Você ainda não tem cartão de crédito cadastrado.';
    for (const a of cs) {
      const c = cardState(S, a.id, today);
      L.push(`*${a.name}*`);
      for (const v of c.toPay) L.push(`• ${v.name}: falta ${fmt(v.left)}, ${v.status === 'atrasada' ? 'venceu' : 'vence'} ${brDate(v.due)}${v.status === 'atrasada' ? ' (atrasada)' : ''}`);
      if (c.open) L.push(`• ${c.open.name} (aberta): ${fmt(c.open.total)}, fecha ${brDate(c.open.close)} e vence ${brDate(c.open.due)}`);
      const fut = r2(c.future.reduce((s, v) => s + v.total, 0)); if (fut) L.push(`• Parcelas nas próximas faturas: ${fmt(fut)}`);
      if (a.limit) L.push(`• Limite livre: ${fmt(c.free)} de ${fmt(a.limit)}`);
      if (c.days.estimated) L.push('  (fechamento estimado: informe o dia em que fecha no cadastro do cartão)');
    }
    return L.join('\n');
  }
  if (/\b(vence|vencimento|vencem|pagar essa semana|pagar esta semana|contas a pagar|atrasad|lembrete)\b/.test(n)) {
    const al = alerts(S, today, 7);
    if (!al.length) return 'Nada vence nos próximos 7 dias e não há nada atrasado. 👌';
    return 'Nos próximos 7 dias:\n' + al.map(x => `• ${x.name}: ${fmt(x.amount)}, ${x.kind === 'close' ? (x.due === today ? 'hoje' : 'amanhã') : whenTxt(x.due, today)}${x.from && x.from !== '—' ? ` (${x.from})` : ''}`).join('\n');
  }
  if (/\b(fecha o mes|fechar o mes|previsao|sobrar|sobra|vai sobrar|fim do mes)\b/.test(n)) {
    const T = totals(S, today), f = forecast(S, cur, today);
    return `Hoje você tem ${fmt(T.contas)} nas contas. Contando fixos que faltam, pendentes e faturas que vencem este mês, deve fechar ${mesNome(cur)} com *${fmt(T.contas + f)}*.`;
  }
  if (/\bsaldo|quanto tenho|quanto eu tenho\b/.test(n)) {
    const own = named.filter(a => a.type !== 'cartao');
    const list = own.length ? own : S.accounts.filter(a => a.type !== 'cartao');
    const T = totals(S, today);
    return list.map(a => `• ${a.name}: ${fmt(balance(S, a.id, today))}`).join('\n') + (own.length ? '' : `\nTotal nas contas: *${fmt(T.contas)}*`);
  }
  const gm = n.match(/\bquanto (?:eu )?gastei(?: (?:com|de|no|na|em))? ?(.*)$/);
  if (gm) {
    const m = /\bmes passado\b/.test(n) ? addM(cur, -1) : cur;
    const rest = gm[1].replace(/\b(esse|este|nesse|neste|no|na|o|a|mes|passado|ate agora|hoje)\b/g, ' ').trim();
    const s = summary(S, m); const c = rest && S.categories.find(c => c.kind === 'despesa' && (norm(c.name).includes(rest) || rest.includes(norm(c.name))));
    if (c) { const v = r2(s.tx.filter(t => t.type === 'despesa' && t.cat === c.id).reduce((a, t) => a + t.amount, 0)); return `Em ${mesNome(m)} você gastou ${fmt(v)} com ${c.name}${c.budget ? ` (orçamento de ${fmt(c.budget)})` : ''}.` }
    if (!rest) { const by = {}; s.tx.filter(t => t.type === 'despesa').forEach(t => { const k = cat(S, t.cat)?.name || 'Sem categoria'; by[k] = r2((by[k] || 0) + t.amount) }); const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3); return `Em ${mesNome(m)} saíram ${fmt(s.exp)}${top.length ? '. Onde mais foi: ' + top.map(([k, v]) => `${k} ${fmt(v)}`).join(', ') : ''}.` }
    return null; // busca livre: deixa para a IA
  }
  return null;
}

/* ---------- ferramentas da IA (as mesmas no app e no servidor) ---------- */
const mes = { type: 'string', description: 'Mês no formato AAAA-MM' };
const TOOL_DEFS = [
  { name: 'resumo_mes', description: 'Resumo de um mês: entradas, saídas, resultado, gastos por categoria e orçamentos.', input_schema: { type: 'object', properties: { mes }, required: ['mes'] } },
  { name: 'listar_lancamentos', description: 'Lista lançamentos de um mês, opcionalmente por tipo (despesa, receita, transferencia), conta e texto. Até 150 itens com origem e destino.', input_schema: { type: 'object', properties: { mes, tipo: { type: 'string' }, conta: { type: 'string', description: 'nome da conta ou cartão' }, busca: { type: 'string' } }, required: ['mes'] } },
  { name: 'saldos', description: 'Saldo de hoje de cada conta e, para cartões, a fatura aberta, a fechada a pagar e o limite livre.', input_schema: { type: 'object', properties: {} } },
  { name: 'faturas', description: 'Faturas de um cartão por ciclo (aberta, fechada, paga, atrasada, futura): datas de fechamento e vencimento, total, pago, quanto falta e as compras de cada uma.', input_schema: { type: 'object', properties: { cartao: { type: 'string', description: 'nome do cartão; vazio = todos' } } } },
  { name: 'gastos_fixos', description: 'Gastos e receitas fixos com a situação no mês: pago, pendente ou atrasado.', input_schema: { type: 'object', properties: { mes }, required: ['mes'] } },
  { name: 'proximos_vencimentos', description: 'Contas atrasadas ou que vencem nos próximos dias (fixos, pendentes, faturas de cartão) e faturas que fecham.', input_schema: { type: 'object', properties: { dias: { type: 'integer', description: 'quantos dias à frente (padrão 7)' } } } },
  { name: 'previsao_mes', description: 'Como o saldo das contas deve fechar o mês atual, contando fixos que faltam, pendentes e faturas que vencem.', input_schema: { type: 'object', properties: {} } },
  { name: 'metas', description: 'Metas de economia: objetivo, quanto já foi guardado, prazo e quanto guardar por mês.', input_schema: { type: 'object', properties: {} } },
  { name: 'propor_lancamento', description: 'Mostra ao usuário um rascunho de lançamento com botões Confirmar e Corrigir. Você NÃO grava: só a pessoa confirma. Nunca diga que registrou.', input_schema: { type: 'object', properties: {
    type: { type: 'string', enum: ['despesa', 'receita', 'transferencia'] }, amount: { type: 'number', description: 'valor total' },
    desc: { type: 'string' }, cat: { type: 'string', description: 'id da categoria' },
    from: { type: 'string', description: 'id da conta de onde sai' }, to: { type: 'string', description: 'id da conta onde entra' },
    payee: { type: 'string', description: 'para quem / de quem' }, date: { type: 'string', description: 'AAAA-MM-DD' },
    parcelas: { type: 'integer', description: 'parcelas de uma compra parcelada (amount é o total); 1 = à vista' } }, required: ['type', 'amount'] } },
];
function txBrief(S, t) { return { data: t.date, tipo: t.type, valor: t.amount, descricao: t.desc, categoria: cat(S, t.cat)?.name || '', sai_de: acct(S, t.from)?.name || '', entra_em: acct(S, t.to)?.name || '', para_de_quem: t.payee || '', pago: !!t.paid } }
function monthReport(S, m) { const s = summary(S, m); const byCat = {}; s.tx.filter(t => t.type === 'despesa').forEach(t => { const n = cat(S, t.cat)?.name || 'Sem categoria'; byCat[n] = r2((byCat[n] || 0) + t.amount) }); const bud = {}; S.categories.filter(c => c.budget).forEach(c => bud[c.name] = c.budget); return { mes: m, entradas: s.inc, saidas: s.exp, resultado: s.res, gastos_por_categoria: byCat, orcamentos: bud, qtd_lancamentos: s.tx.length } }
function sanitizeDraft(S, r, today) {
  r = r || {}; const type = TYPES[r.type] ? r.type : 'despesa'; const okA = id => acct(S, id) ? id : (S.accounts.find(a => norm(a.name) === norm(id))?.id || ''); const okC = id => cat(S, id) ? id : (S.categories.find(c => norm(c.name) === norm(id))?.id || '');
  const d = { type, amount: Math.abs(parseMoney(r.amount)) || 0, desc: String(r.desc || '').slice(0, 80), cat: okC(r.cat), from: okA(r.from), to: okA(r.to), payee: String(r.payee || '').slice(0, 60), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : today, paid: true, parcelas: Math.max(1, Math.min(24, Math.round(Number(r.parcelas) || 1))) };
  if (type === 'despesa' && !d.cat) d.cat = guessCat(S, d.desc + ' ' + d.payee, type);
  if (type === 'receita') d.from = ''; if (type === 'despesa') d.to = '';
  if (type !== 'despesa') d.parcelas = 1;
  d.guessed = []; d.missing = [];
  if (type !== 'receita' && !d.from) d.missing.push('de qual conta saiu');
  if (type !== 'despesa' && !d.to) d.missing.push('em qual conta entrou');
  return d;
}
function runTool(S, today, name, i, drafts) {
  i = i || {}; const M = /^\d{4}-\d{2}$/.test(String(i.mes)) ? String(i.mes) : ym(today);
  const cards = () => S.accounts.filter(a => a.type === 'cartao' && (!i.cartao || norm(a.name).includes(norm(i.cartao)) || norm(i.cartao).includes(norm(a.name))));
  switch (name) {
    case 'resumo_mes': return monthReport(S, M);
    case 'listar_lancamentos': { let t = monthTx(S, M); if (i.tipo) t = t.filter(x => x.type === i.tipo); if (i.conta) { const ids = S.accounts.filter(a => norm(a.name).includes(norm(i.conta))).map(a => a.id); t = t.filter(x => ids.includes(x.from) || ids.includes(x.to)) } if (i.busca) { const q = norm(i.busca); t = t.filter(x => norm(JSON.stringify(txBrief(S, x))).includes(q)) } return t.slice(0, 150).map(x => txBrief(S, x)) }
    case 'saldos': return { contas: S.accounts.map(a => { if (a.type !== 'cartao') return { nome: a.name, tipo: ACCT_TYPES[a.type], saldo: balance(S, a.id, today) }; const c = cardState(S, a.id, today); return { nome: a.name, tipo: 'Cartão de crédito', fatura_aberta: c.open ? { nome: c.open.name, total: c.open.total, fecha: c.open.close, vence: c.open.due } : null, a_pagar: c.toPay.map(v => ({ nome: v.name, falta: v.left, vence: v.due, situacao: v.status })), parcelas_futuras: r2(c.future.reduce((s, v) => s + v.total, 0)), limite: a.limit || null, limite_livre: c.free } }), ...totals(S, today) };
    case 'faturas': return cards().map(a => ({ cartao: a.name, fechamento_estimado: cardDays(a).estimated, faturas: invoices(S, a.id, today).filter(v => v.key >= addM(ym(today), -3)).map(v => ({ nome: v.name, situacao: v.status, fecha: v.close, vence: v.due, total: v.total, pago: v.paid, falta: v.left, compras: v.items.slice(0, 60).map(t => ({ data: t.date, descricao: t.desc, valor: t.from === a.id ? t.amount : -t.amount })) })) }));
    case 'gastos_fixos': return S.recurring.map(r => { const s = recStatus(S, r, M, today); return { descricao: r.desc, tipo: r.type, valor: r.amount, dia: r.day, origem_destino: route(S, r), ativo: r.active, situacao: s ? s.st : 'fora do período' } });
    case 'proximos_vencimentos': return alerts(S, today, i.dias ?? 7).map(x => ({ nome: x.name, data: x.due, valor: r2(x.amount), situacao: x.kind === 'close' ? 'fecha ' + (x.due === today ? 'hoje' : 'amanhã') : whenTxt(x.due, today), de: x.from || undefined }));
    case 'previsao_mes': { const T = totals(S, today); const f = forecast(S, ym(today), today); return { saldo_contas_hoje: T.contas, ainda_entra_menos_sai: f, saldo_previsto_fim_do_mes: r2(T.contas + f) } }
    case 'metas': return (S.goals || []).map(g => { const x = goalInfo(S, g, today); return { meta: g.name, objetivo: g.target, guardado: x.saved, falta: r2(x.left), prazo: g.deadline || 'sem prazo', guardar_por_mes: x.per ? r2(x.per) : null, conta: acctName(S, g.acct) } });
    case 'propor_lancamento': { const d = sanitizeDraft(S, i, today); if (!d.amount) throw new Error('valor inválido'); drafts.push(d); return 'Rascunho mostrado com os botões Confirmar e Corrigir. Ainda NÃO foi gravado: diga só que está esperando a confirmação.' }
  }
  throw new Error('ferramenta desconhecida');
}
function aiContext(S, today) {
  return `Hoje é ${today}. Contas (id|nome|tipo): ${S.accounts.map(a => `${a.id}|${a.name}|${a.type}`).join('; ')}. Categorias (id|nome|tipo): ${S.categories.map(c => `${c.id}|${c.name}|${c.kind}`).join('; ')}.`;
}
const SYSTEM = `Você é o assessor financeiro do app "Rumo". Só fala das finanças da própria pessoa, com os dados dela.
Responda em português do Brasil, direto e curto (até 8 linhas), com valores em R$.
Regra de ouro: nunca invente números. Consulte as ferramentas antes de responder sobre saldos, gastos, faturas ou vencimentos.
Para registrar um gasto, receita ou transferência, use propor_lancamento. Você não grava nada: a pessoa confirma. Nunca diga "registrei", "anotei" ou "lancei"; diga que o rascunho está esperando a confirmação.
Em propor_lancamento: "cartão" ou "crédito" indica a conta de tipo cartao; "pix", "débito" ou nada indica a conta corrente principal; "dinheiro" indica a carteira; "ontem" é a véspera de hoje; "em 10x" vira parcelas: 10 com amount igual ao total; pagar fatura é transferencia da conta para o cartão.
Cartão de crédito: compras antes do dia de fechamento entram na fatura que fecha no mês; a partir do fechamento, na seguinte. Use a ferramenta faturas para responder sobre fatura.
Fotos de comprovante, nota fiscal ou Pix e avisos de banco: extraia o lançamento e use propor_lancamento. Pix enviado ou compra = despesa; recebido = receita.
Se perguntarem algo fora das finanças da pessoa, diga gentilmente que você só cuida das contas dela no Rumo.`;

G.RumoCore = { pad, ym, r2, addM, dim, addDays, daysBetween, dayIn, mesNome, brDate, fmt, norm, TYPES, ACCT_TYPES, acct, cat, acctName,
  balance, totals, route, monthTx, summary, cardDays, invoiceKey, invoiceDates, invoices, cardState, invoiceToPay,
  recStatus, alerts, whenTxt, forecast, goalSaved, goalInfo, KEYWORDS, guessCat, parseText, parseOne, applyFix,
  draftToTx, checkDraft, receipt, answer, TOOL_DEFS, runTool, sanitizeDraft, monthReport, txBrief, aiContext, SYSTEM };
})(typeof globalThis !== 'undefined' ? globalThis : this);
