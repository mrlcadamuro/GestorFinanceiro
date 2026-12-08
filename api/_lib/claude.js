// Conversa com o Claude rodando as ferramentas aqui no servidor, sobre os dados já carregados (WhatsApp).
import Anthropic from '@anthropic-ai/sdk';
import { C } from './core.js';

let client;
export const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

export async function claudeTurn({ S, today, history = [], content, maxSteps = 6 }) {
  client = client || new Anthropic();
  const drafts = [];
  const messages = [...history, { role: 'user', content }];
  let text = '';
  for (let i = 0; i < maxSteps; i++) {
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      system: [
        { type: 'text', text: C.SYSTEM + '\nVocê está respondendo pelo WhatsApp: texto curto, sem tabelas nem títulos; use *negrito* do WhatsApp com moderação.', cache_control: { type: 'ephemeral' } },
        { type: 'text', text: C.aiContext(S, today) },
      ],
      tools: C.TOOL_DEFS,
      messages,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    messages.push({ role: 'assistant', content: msg.content });
    text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('\n\n').trim();
    if (msg.stop_reason === 'refusal') return { text: 'Não posso ajudar com isso por aqui. Sigo à disposição para suas contas.', drafts };
    const uses = msg.content.filter(b => b.type === 'tool_use');
    if (msg.stop_reason !== 'tool_use' || !uses.length) break;
    const results = uses.map(u => {
      try { const out = C.runTool(S, today, u.name, u.input || {}, drafts); return { type: 'tool_result', tool_use_id: u.id, content: (typeof out === 'string' ? out : JSON.stringify(out)).slice(0, 30000) } }
      catch (e) { return { type: 'tool_result', tool_use_id: u.id, content: 'Erro: ' + e.message, is_error: true } }
    });
    messages.push({ role: 'user', content: results });
  }
  return { text, drafts };
}
