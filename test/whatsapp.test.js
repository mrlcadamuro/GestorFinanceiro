import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, reminders } from '../api/_lib/assessor-wa.js';
import { parse } from '../api/wa-webhook.js';
import { run } from '../api/wa-reminders.js';

const T = '2026-12-08';
// Banco em memória com a mesma "cara" do api/_lib/data.js
function fakeData({ failWrite = false } = {}) {
  const cfg = { accounts: [
    { id: 'nu', name: 'Nubank', type: 'corrente', initial: 1000 },
    { id: 'ci', name: 'Cartão Inter', type: 'cartao', initial: 0, dueDay: 10, closeDay: 3, limit: 2000 }],
    categories: [{ id: 'c0', name: 'Mercado', kind: 'despesa' }, { id: 'c9', name: 'Outros gastos', kind: 'despesa' }, { id: 'r0', name: 'Salário', kind: 'receita' }],
    recurring: [{ id: 'al', desc: 'Aluguel', type: 'despesa', amount: 1500, from: 'nu', cat: 'c9', day: 9, active: true }], settings: {} };
  const db = { months: [], inbox: { items: [], del: [] }, wa: {}, codes: { '123456': 'u1' } };
  return { db,
    async waUserByPhone(p) { return db.wa[p] || null },
    async waLink(p, u) { db.wa[p] = { phone: p, user_id: u, state: {} } },
    async codeUse(c) { const u = db.codes[c]; delete db.codes[c]; return u || null },
    async waSave(p, patch) { db.wa[p] = { ...db.wa[p], ...JSON.parse(JSON.stringify(patch)) } },
    async waAll() { return Object.values(db.wa) },
    async loadUser() { const have = new Set(db.months.map(t => t.id)); return { S: JSON.parse(JSON.stringify({ ...cfg, tx: [...db.months, ...db.inbox.items].filter(t => !db.inbox.del.includes(t.id)) })), months: have } },
    async addTx(u, txs) { if (failWrite) return false; db.inbox.items.push(...txs); return true },
    async removeTx(u, ids) { db.inbox.items = db.inbox.items.filter(t => !ids.includes(t.id)); return true },
  };
}
function fakeWa() { const out = []; const rec = k => async (to, ...a) => { out.push({ k, to, a }) }; return { out, sendText: rec('text'), sendButtons: rec('buttons'), sendList: rec('list'), sendTemplate: rec('template'), media: async () => ({ data: 'x', mime: 'image/jpeg' }) } }
const last = w => w.out[w.out.length - 1];
const body = x => x.a[0];

test('número sem conta recebe instrução; código conecta', async () => {
  const data = fakeData(), wa = fakeWa(), P = '5511999';
  await handle({ from: P, id: 'm1', type: 'text', text: 'oi' }, { data, wa, today: T });
  assert.match(body(last(wa)), /Conectar WhatsApp/);
  await handle({ from: P, id: 'm2', type: 'text', text: 'Conectar 123456' }, { data, wa, today: T });
  assert.match(body(last(wa)), /conectado/);
  assert.equal(data.db.wa[P].user_id, 'u1');
});

test('frase → rascunho com botões → Confirmar → gravado, conferido e com saldo', async () => {
  const data = fakeData(), wa = fakeWa(), P = '55';
  await data.waLink(P, 'u1');
  await handle({ from: P, id: 'a', type: 'text', text: 'gastei 45,90 no mercado no nubank' }, { data, wa, today: T });
  let m = last(wa); assert.equal(m.k, 'buttons'); assert.match(body(m), /Confere antes de eu gravar/); assert.match(body(m), /R\$\s?45,90/);
  assert.equal(data.db.inbox.items.length, 0, 'nada grava antes de confirmar');
  await handle({ from: P, id: 'b', type: 'interactive', button: 'ok' }, { data, wa, today: T });
  m = last(wa); assert.match(body(m), /Gravado e conferido/); assert.match(body(m), /Saldo do Nubank: R\$\s?954,10/);
  assert.equal(data.db.inbox.items.length, 1); assert.equal(data.db.inbox.items[0].via, 'whatsapp');
  // desfazer
  await handle({ from: P, id: 'c', type: 'interactive', button: 'undo' }, { data, wa, today: T });
  assert.match(body(last(wa)), /Desfeito/); assert.equal(data.db.inbox.items.length, 0);
});

test('correção por texto antes de confirmar', async () => {
  const data = fakeData(), wa = fakeWa(), P = '55';
  await data.waLink(P, 'u1');
  await handle({ from: P, id: 'a', type: 'text', text: 'gastei 45 no mercado' }, { data, wa, today: T });
  await handle({ from: P, id: 'b', type: 'text', text: 'foi 52 no cartão' }, { data, wa, today: T });
  const m = last(wa); assert.match(body(m), /R\$\s?52,00/); assert.match(body(m), /Cartão Inter/); assert.match(body(m), /fatura de janeiro/);
  await handle({ from: P, id: 'c', type: 'text', text: 'sim' }, { data, wa, today: T });
  assert.match(body(last(wa)), /Entra na fatura de janeiro/);
});

test('se não conseguir gravar, diz que nada entrou (nunca finge)', async () => {
  const data = fakeData({ failWrite: true }), wa = fakeWa(), P = '55';
  await data.waLink(P, 'u1');
  await handle({ from: P, id: 'a', type: 'text', text: 'gastei 10 no mercado' }, { data, wa, today: T });
  await handle({ from: P, id: 'b', type: 'interactive', button: 'ok' }, { data, wa, today: T });
  assert.match(body(last(wa)), /nada entrou/); assert.doesNotMatch(body(last(wa)), /Gravado/);
});

test('mensagem repetida pela Meta não duplica', async () => {
  const data = fakeData(), wa = fakeWa(), P = '55';
  await data.waLink(P, 'u1');
  await handle({ from: P, id: 'a', type: 'text', text: 'gastei 10 no mercado' }, { data, wa, today: T });
  await handle({ from: P, id: 'b', type: 'interactive', button: 'ok' }, { data, wa, today: T });
  await handle({ from: P, id: 'b', type: 'interactive', button: 'ok' }, { data, wa, today: T });
  assert.equal(data.db.inbox.items.length, 1);
});

test('pergunta é respondida pelos dados, sem IA', async () => {
  const data = fakeData(), wa = fakeWa(), P = '55';
  await data.waLink(P, 'u1');
  await handle({ from: P, id: 'a', type: 'text', text: 'o que vence essa semana?' }, { data, wa, today: T });
  assert.match(body(last(wa)), /Aluguel: R\$\s?1\.500,00, vence amanhã/);
});

test('conta faltando vira lista para escolher', async () => {
  const data = fakeData(), wa = fakeWa(), P = '55';
  data.db.wa[P] = { phone: P, user_id: 'u1', state: {} };
  const d2 = { ...data, loadUser: async () => { const L = await data.loadUser(); L.S.accounts.push({ id: 'c2', name: 'Cartão Nubank', type: 'cartao', dueDay: 15 }); return L } };
  await handle({ from: P, id: 'a', type: 'text', text: 'jantar 80 no cartão' }, { data: d2, wa, today: T });
  assert.equal(last(wa).k, 'list');
  await handle({ from: P, id: 'b', type: 'interactive', button: 'acc:from:ci' }, { data: d2, wa, today: T });
  assert.equal(last(wa).k, 'buttons'); assert.match(body(last(wa)), /Sai de: Cartão Inter/);
});

test('lembretes: botão Paguei dentro da janela, modelo fora dela', async () => {
  const data = fakeData(), wa = fakeWa();
  data.db.wa['55'] = { phone: '55', user_id: 'u1', state: {}, last_in: new Date().toISOString() };
  data.db.wa['66'] = { phone: '66', user_id: 'u1', state: {}, last_in: '2026-01-01T00:00:00Z' };
  const n = await run({ data, wa, today: T });
  assert.equal(n, 2);
  const a = wa.out.find(x => x.to === '55'); assert.equal(a.k, 'buttons'); assert.equal(a.a[1][0].id, 'pay:al:2026-12');
  assert.equal(wa.out.find(x => x.to === '66').k, 'template');
  // tocar em Paguei grava o fixo
  await handle({ from: '55', id: 'p', type: 'interactive', button: 'pay:al:2026-12' }, { data, wa, today: T });
  assert.match(body(last(wa)), /Gravado e conferido/); assert.equal(data.db.inbox.items[0].rec, 'al');
});

test('webhook da Meta vira mensagens simples', () => {
  const m = parse({ entry: [{ changes: [{ value: { messages: [
    { id: '1', from: '55', type: 'text', text: { body: 'oi' } },
    { id: '2', from: '55', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'ok', title: 'Confirmar' } } },
    { id: '3', from: '55', type: 'image', image: { id: 'img', caption: 'mercado' } }] } }] }] });
  assert.deepEqual(m.map(x => x.text || x.button || x.imageId), ['oi', 'ok', 'img']);
});
