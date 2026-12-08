// Assistente do app. A chave da API do Claude fica só aqui no servidor.
// O navegador manda a conversa; quando o Claude pede uma ferramenta, o app
// executa no aparelho (onde estão os dados) e chama esta rota de novo.
import Anthropic from '@anthropic-ai/sdk';
import { billingOn, currentUser, getProfile, isPremium, aiLeft, countAI } from './_lib/account.js';
import { C } from './_lib/core.js';

const client = new Anthropic(); // lê ANTHROPIC_API_KEY do ambiente
const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

// Mesmo texto de instruções e mesmas ferramentas do app e do WhatsApp (public/core.js).
const SYSTEM = C.SYSTEM;
const TOOLS = C.TOOL_DEFS;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'ai_not_configured' });

  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'login' });
  const allowed = (process.env.ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(String(user.email).toLowerCase())) return res.status(403).json({ error: 'forbidden' });

  const { messages, context } = req.body || {};
  if (!Array.isArray(messages) || !messages.length || messages.length > 80 || JSON.stringify(messages).length > 4000000 /* fotos de comprovante vêm reduzidas no aparelho */) {
    return res.status(400).json({ error: 'bad_request' });
  }

  // Plano Grátis: algumas perguntas por mês. Só conta quando a pessoa escreve
  // (as idas e voltas das ferramentas dentro da mesma pergunta não contam).
  let profile = null, left = null;
  if (billingOn()) {
    try { profile = await getProfile(user.id); } catch (e) { profile = null; }
    if (profile && !isPremium(profile, user)) {
      const last = messages[messages.length - 1];
      const fresh = last?.role === 'user' && !(Array.isArray(last.content) && last.content.some(b => b?.type === 'tool_result'));
      left = aiLeft(profile);
      if (fresh) {
        if (left <= 0) return res.status(402).json({ error: 'upgrade', ai_left: 0 });
        try { left = await countAI(profile); } catch (e) { /* não bloqueia por falha ao contar */ }
      }
    }
  }

  try {
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: [
        { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: String(context || '').slice(0, 20000) },
      ],
      tools: TOOLS,
      messages,
      output_config: { effort: 'low' }, // conversa do dia a dia: rápido e econômico
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    return res.status(200).json({ content: msg.content, stop_reason: msg.stop_reason, ai_left: left });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'rate_limited' });
    if (e instanceof Anthropic.BadRequestError) return res.status(400).json({ error: 'bad_request', detail: e.message });
    if (e instanceof Anthropic.APIError) return res.status(502).json({ error: 'upstream', status: e.status });
    return res.status(500).json({ error: 'server' });
  }
}
