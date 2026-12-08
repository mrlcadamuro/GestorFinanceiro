import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/core.js';
const C = globalThis.RumoCore;
let n = 0; const uid = () => 'id' + (++n);
const cats = ['Mercado','Alimentação','Transporte','Saúde','Moradia','Contas da casa','Lazer','Outros gastos'].map((x,i)=>({id:'c'+i,name:x,kind:'despesa'})).concat(['Salário','Outras receitas'].map((x,i)=>({id:'r'+i,name:x,kind:'receita'})));
const base = () => ({ accounts: [
  { id: 'nu', name: 'Nubank', type: 'corrente', initial: 1000 },
  { id: 'ct', name: 'Carteira', type: 'carteira', initial: 50 },
  { id: 'pp', name: 'Poupança', type: 'poupanca', initial: 0 },
  { id: 'ci', name: 'Cartão Inter', type: 'cartao', initial: 0, dueDay: 10, closeDay: 3, limit: 2000 },
], categories: cats, recurring: [], goals: [], settings: {}, tx: [] });
const T = '2026-12-08';

test('frase simples vira despesa na conta citada', () => {
  const S = base(); const [d] = C.parseText(S, 'gastei 45,90 no mercado no nubank', T);
  assert.equal(d.type, 'despesa'); assert.equal(d.amount, 45.9); assert.equal(d.from, 'nu'); assert.equal(d.cat, 'c0'); assert.equal(d.date, T);
  assert.deepEqual(d.missing, []);
});
test('cartão, parcelas e ontem', () => {
  const S = base(); const [d] = C.parseText(S, 'comprei um tênis de 300 em 3x no cartão ontem', T);
  assert.equal(d.from, 'ci'); assert.equal(d.parcelas, 3); assert.equal(d.amount, 300); assert.equal(d.date, '2026-12-07');
});
test('receita e valores com milhar', () => {
  const S = base(); const [d] = C.parseText(S, 'recebi 2.500 de salário', T);
  assert.equal(d.type, 'receita'); assert.equal(d.amount, 2500); assert.equal(d.to, 'nu'); assert.equal(d.cat, 'r0');
  assert.equal(C.parseText(S, 'caiu 1,5 mil do freela', T)[0].amount, 1500);
});
test('duas coisas na mesma frase', () => {
  const S = base(); const L = C.parseText(S, 'gastei 30 no uber e 50 no mercado', T);
  assert.equal(L.length, 2); assert.equal(L[0].amount, 30); assert.equal(L[1].amount, 50); assert.equal(L[1].cat, 'c0');
});
test('pergunta não vira lançamento', () => {
  const S = base();
  assert.deepEqual(C.parseText(S, 'quanto gastei no mercado esse mês?', T), []);
  assert.deepEqual(C.parseText(S, 'qual a fatura do inter?', T), []);
});
test('pagar fatura é transferência da conta para o cartão', () => {
  const S = base(); const [d] = C.parseText(S, 'paguei a fatura do inter 120', T);
  assert.equal(d.type, 'transferencia'); assert.equal(d.from, 'nu'); assert.equal(d.to, 'ci');
});
test('guardar na poupança', () => {
  const S = base(); const [d] = C.parseText(S, 'guardei 200 na poupança', T);
  assert.equal(d.type, 'transferencia'); assert.equal(d.from, 'nu'); assert.equal(d.to, 'pp');
});
test('correção por texto', () => {
  const S = base(); const [d] = C.parseText(S, 'gastei 45 no mercado', T);
  const f = C.applyFix(S, d, 'foi 52 no cartão', T);
  assert.equal(f.d.amount, 52); assert.equal(f.d.from, 'ci');
  assert.equal(C.applyFix(S, d, 'blá', T), null);
});

test('fatura por ciclo: antes e depois do fechamento', () => {
  const S = base(); const a = S.accounts[3];
  assert.equal(C.invoiceKey(a, '2026-12-02'), '2026-12'); // fecha 03/12, vence 10/12
  assert.equal(C.invoiceKey(a, '2026-12-03'), '2027-01'); // no dia do fechamento já vai para a próxima
  assert.deepEqual(C.invoiceDates(a, '2027-01'), { close: '2027-01-03', due: '2027-01-10' });
  // fechamento depois do vencimento (fecha 28, vence 5 do mês seguinte)
  const b = { ...a, closeDay: 28, dueDay: 5 };
  assert.equal(C.invoiceKey(b, '2026-12-27'), '2027-01'); assert.equal(C.invoiceKey(b, '2026-12-28'), '2027-02');
});
test('fatura paga não volta como conta a pagar; próxima fatura não aparece como paga', () => {
  const S = base();
  S.tx.push({ id: 'a', type: 'despesa', amount: 100, from: 'ci', date: '2026-11-20', paid: true });   // fatura de dez
  S.tx.push({ id: 'b', type: 'despesa', amount: 40, from: 'ci', date: '2026-12-05', paid: true });    // fatura de jan (aberta)
  S.tx.push({ id: 'p', type: 'transferencia', amount: 100, from: 'nu', to: 'ci', date: '2026-12-09', paid: true });
  let L = C.invoices(S, 'ci', T);
  const dez = L.find(v => v.key === '2026-12'), jan = L.find(v => v.key === '2027-01');
  assert.equal(dez.status, 'fechada'); assert.equal(dez.left, 100); // pagamento é amanhã: ainda não conta
  assert.equal(jan.status, 'aberta'); assert.equal(jan.total, 40);
  L = C.invoices(S, 'ci', '2026-12-09');
  assert.equal(L.find(v => v.key === '2026-12').status, 'paga');
  assert.equal(L.find(v => v.key === '2027-01').status, 'aberta');
  assert.equal(L.find(v => v.key === '2027-01').left, 40);
  assert.ok(!C.alerts(S, '2026-12-09', 5).some(x => x.kind === 'card'));
});
test('fatura atrasada aparece nos avisos', () => {
  const S = base(); S.tx.push({ id: 'a', type: 'despesa', amount: 100, from: 'ci', date: '2026-11-20', paid: true });
  const al = C.alerts(S, '2026-12-12', 3).filter(x => x.kind === 'card');
  assert.equal(al.length, 1); assert.equal(al[0].amount, 100);
  assert.equal(C.invoices(S, 'ci', '2026-12-12').find(v => v.key === '2026-12').status, 'atrasada');
});
test('parcelas caem em faturas seguidas e ocupam o limite', () => {
  const S = base(); const [d] = C.parseText(S, 'comprei geladeira 1000 em 10x no cartão', T);
  const txs = C.draftToTx(S, d, uid); S.tx.push(...txs);
  assert.equal(txs.length, 10); assert.equal(txs.reduce((s, t) => s + t.amount, 0), 1000);
  const keys = txs.map(t => C.invoiceKey(S.accounts[3], t.date));
  assert.equal(new Set(keys).size, 10); assert.equal(keys[0], '2027-01');
  assert.equal(C.cardState(S, 'ci', T).free, 1000);
});
test('previsão do mês desconta a fatura que vence no mês', () => {
  const S = base(); S.tx.push({ id: 'a', type: 'despesa', amount: 300, from: 'ci', date: '2026-11-20', paid: true });
  assert.equal(C.forecast(S, '2026-12', T), -300);
});
test('comprovante mostra a fatura e o saldo', () => {
  const S = base(); const [d] = C.parseText(S, 'gastei 45 no mercado no nubank', T); const txs = C.draftToTx(S, d, uid); S.tx.push(...txs);
  const L = C.receipt(S, txs, T).join('\n'); assert.match(L, /Saldo do Nubank: R\$\s?955,00/);
  const [e] = C.parseText(S, 'jantar 80 no cartão', T); const t2 = C.draftToTx(S, e, uid); S.tx.push(...t2);
  assert.match(C.receipt(S, t2, T).join('\n'), /Entra na fatura de janeiro \(fecha 03\/01, vence 10\/01\)/);
});
test('ferramentas da IA', () => {
  const S = base(); S.tx.push({ id: 'a', type: 'despesa', amount: 100, from: 'ci', date: '2026-11-20', paid: true, desc: 'x' });
  const f = C.runTool(S, T, 'faturas', {}); assert.equal(f[0].faturas.find(v => v.nome === 'Fatura de dezembro').falta, 100);
  const drafts = []; C.runTool(S, T, 'propor_lancamento', { type: 'despesa', amount: 10, from: 'Nubank', desc: 'pão' }, drafts);
  assert.equal(drafts[0].from, 'nu');
});
test('pagar um fixo pela frase liga ao fixo do mês', () => {
  const S = base(); S.recurring.push({ id: 'al', desc: 'Aluguel', type: 'despesa', amount: 1500, from: 'nu', cat: 'c4', day: 9, active: true });
  const [d] = C.parseText(S, 'paguei 1500 de aluguel', T); assert.equal(d.rec, 'al'); assert.equal(d.cat, 'c4');
  S.tx.push(...C.draftToTx(S, d, uid)); assert.equal(C.recStatus(S, S.recurring[0], '2026-12', T).st, 'pago');
  const L = C.parseText(S, 'gastei 20 de aluguel e 23,50 de uber em dinheiro', T); assert.equal(L[1].from, 'ct');
});
