// Dados de cada pessoa no Supabase, lidos e gravados pelo servidor (chave service_role).
// Lançamentos vindos do WhatsApp vão para a linha "inbox"; o app junta nos meses quando abre.
// Assim o servidor nunca sobrescreve o que o app está salvando ao mesmo tempo.
const SB = process.env.SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const rest = (path, init = {}) => fetch(`${SB}/rest/v1/${path}`, {
  ...init,
  headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json', ...(init.headers || {}) },
});
const q = encodeURIComponent;
async function ok(r, what) { if (!r.ok) throw new Error(`${what} ${r.status} ${await r.text().catch(() => '')}`); return r }

export async function loadUser(userId) {
  const r = await ok(await rest(`user_data?user_id=eq.${q(userId)}&select=key,value,updated_at`), 'load');
  const rows = await r.json();
  let cfg = null; const tx = []; let inbox = { items: [], del: [] };
  for (const { key, value } of rows) {
    if (!value) continue;
    if (key === 'config') cfg = value;
    else if (key === 'inbox') inbox = { items: value.items || [], del: value.del || [] };
    else if (key.startsWith('m-') && Array.isArray(value.items)) tx.push(...value.items);
  }
  if (!cfg) return null;
  const have = new Set(tx.map(t => t.id));
  const del = new Set(inbox.del);
  const all = [...tx, ...inbox.items.filter(t => !have.has(t.id))].filter(t => !del.has(t.id));
  return { S: { accounts: cfg.accounts || [], categories: cfg.categories || [], recurring: cfg.recurring || [], goals: cfg.goals || [], settings: cfg.settings || {}, tx: all }, months: have, inbox };
}

async function readInbox(userId) {
  const r = await ok(await rest(`user_data?user_id=eq.${q(userId)}&key=eq.inbox&select=value`), 'inbox');
  const [row] = await r.json();
  return { items: row?.value?.items || [], del: row?.value?.del || [] };
}
async function writeInbox(userId, value) {
  await ok(await rest('user_data?on_conflict=user_id,key', {
    method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, key: 'inbox', value, updated_at: new Date().toISOString() }),
  }), 'inbox write');
}
// Grava e RELÊ para conferir. Só devolve true se os lançamentos estão lá de verdade.
export async function addTx(userId, txs) {
  const box = await readInbox(userId);
  const ids = new Set(box.items.map(t => t.id));
  box.items.push(...txs.filter(t => !ids.has(t.id)));
  box.del = box.del.filter(id => !txs.some(t => t.id === id));
  await writeInbox(userId, box);
  const check = await readInbox(userId);
  return txs.every(t => check.items.some(x => x.id === t.id));
}
export async function removeTx(userId, ids, inMonths) {
  const box = await readInbox(userId);
  box.items = box.items.filter(t => !ids.includes(t.id));
  // já foi para os meses (o app juntou): pede para o app apagar
  for (const id of ids) if (inMonths.has(id) && !box.del.includes(id)) box.del.push(id);
  await writeInbox(userId, box);
  const check = await readInbox(userId);
  return ids.every(id => !check.items.some(t => t.id === id) && (!inMonths.has(id) || check.del.includes(id)));
}

/* ---------- vínculo número ↔ conta ---------- */
export async function waUserByPhone(phone) {
  const r = await ok(await rest(`wa_users?phone=eq.${q(phone)}&select=*`), 'wa_users');
  return (await r.json())[0] || null;
}
export async function waUserById(userId) {
  const r = await ok(await rest(`wa_users?user_id=eq.${q(userId)}&select=*`), 'wa_users');
  return (await r.json())[0] || null;
}
export async function waSave(phone, patch) {
  await ok(await rest(`wa_users?phone=eq.${q(phone)}`, { method: 'PATCH', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) }), 'wa_users save');
}
export async function waLink(phone, userId) {
  await rest(`wa_users?user_id=eq.${q(userId)}`, { method: 'DELETE' }); // um número por conta
  await ok(await rest('wa_users?on_conflict=phone', {
    method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ phone, user_id: userId, state: {}, last_in: new Date().toISOString(), updated_at: new Date().toISOString() }),
  }), 'wa link');
}
export async function waUnlink(userId) { await ok(await rest(`wa_users?user_id=eq.${q(userId)}`, { method: 'DELETE' }), 'wa unlink') }
export async function waAll() { const r = await ok(await rest('wa_users?select=*'), 'wa all'); return r.json() }
export async function codeCreate(userId) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await rest(`wa_codes?user_id=eq.${q(userId)}`, { method: 'DELETE' });
  await ok(await rest('wa_codes', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ code, user_id: userId, expires_at: new Date(Date.now() + 15 * 60000).toISOString() }) }), 'code');
  return code;
}
export async function codeUse(code) {
  const r = await ok(await rest(`wa_codes?code=eq.${q(code)}&expires_at=gt.${q(new Date().toISOString())}&select=user_id`), 'code use');
  const [row] = await r.json(); if (!row) return null;
  await rest(`wa_codes?code=eq.${q(code)}`, { method: 'DELETE' });
  return row.user_id;
}
export async function userEmail(userId) {
  const r = await fetch(`${SB}/auth/v1/admin/users/${encodeURIComponent(userId)}`, { headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}` } });
  return r.ok ? (await r.json()).email || '' : '';
}
