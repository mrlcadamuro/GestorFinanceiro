// Conta, plano e cota da IA. Arquivos que começam com "_" não viram rotas na Vercel.
const SB = process.env.SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Cobrança ligada = o servidor consegue gravar planos (precisa da chave service_role).
// Sem ela, o app funciona como uso pessoal: tudo liberado.
export const billingOn = () => Boolean(SB && SERVICE);
export const FREE_AI = Math.max(0, Number(process.env.FREE_AI_PER_MONTH ?? 5) || 0);

const list = v => (v || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const monthBR = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);

export async function currentUser(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token || !SB) return null;
  const r = await fetch(`${SB}/auth/v1/user`, {
    headers: { authorization: `Bearer ${token}`, apikey: process.env.SUPABASE_ANON_KEY },
  });
  return r.ok ? r.json() : null;
}

const rest = (path, init = {}) => fetch(`${SB}/rest/v1/${path}`, {
  ...init,
  headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json', ...(init.headers || {}) },
});

export async function getProfile(userId) {
  const r = await rest(`profiles?user_id=eq.${encodeURIComponent(userId)}&select=*`);
  if (!r.ok) throw new Error('profiles ' + r.status);
  const [row] = await r.json();
  if (row) return row;
  const c = await rest('profiles', { method: 'POST', headers: { prefer: 'return=representation,resolution=ignore-duplicates' }, body: JSON.stringify({ user_id: userId }) });
  const [created] = c.ok ? await c.json() : [];
  return created || { user_id: userId, plan: 'free', ai_used: 0 };
}

export async function updateProfile(userId, patch) {
  const r = await rest(`profiles?user_id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('profiles update ' + r.status);
}

export function isPremium(profile, user) {
  if (!billingOn()) return true;
  if (list(process.env.PREMIUM_EMAILS).includes(String(user?.email || '').toLowerCase())) return true; // você e convidados
  if (profile?.plan !== 'premium') return false;
  return !profile.premium_until || new Date(profile.premium_until) > new Date();
}

export function aiLeft(profile) {
  const used = profile?.ai_month === monthBR() ? Number(profile.ai_used) || 0 : 0;
  return Math.max(0, FREE_AI - used);
}

export async function countAI(profile) {
  const m = monthBR();
  const used = (profile.ai_month === m ? Number(profile.ai_used) || 0 : 0) + 1;
  await updateProfile(profile.user_id, { ai_month: m, ai_used: used });
  return Math.max(0, FREE_AI - used);
}
