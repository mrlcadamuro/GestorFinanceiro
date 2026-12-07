// Assistente do app. A chave da API do Claude fica só aqui no servidor.
// O navegador manda a conversa; quando o Claude pede uma ferramenta, o app
// executa no aparelho (onde estão os dados) e chama esta rota de novo.
import Anthropic from '@anthropic-ai/sdk';
import { billingOn, currentUser, getProfile, isPremium, aiLeft, countAI } from './_lib/account.js';

const client = new Anthropic(); // lê ANTHROPIC_API_KEY do ambiente
const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

const SYSTEM = `Você é o assistente financeiro dentro do app de finanças pessoais "Rumo".
Responda em português do Brasil, direto e curto (até 8 linhas), com valores em R$.
Consulte os dados com as ferramentas antes de responder e nunca invente números.
Para registrar um gasto, receita ou transferência, use propor_lancamento: você não salva sozinho, o usuário confere e confirma.
Em propor_lancamento: "cartão" ou "crédito" indica a conta de tipo cartao; "pix", "débito" ou nada indica a conta corrente principal; "dinheiro" indica a carteira; "ontem" é a véspera de hoje; "em 10x" ou "parcelado em 10" vira parcelas: 10 com amount igual ao valor total.
Fotos de comprovante, nota fiscal ou Pix e avisos de banco colados: extraia um lançamento e use propor_lancamento. Pix enviado ou compra = despesa; recebido = receita.`;

const mes = { type: 'string', description: 'Mês no formato AAAA-MM' };
const TOOLS = [
  { name: 'resumo_mes', description: 'Resumo de um mês: entradas, saídas, resultado, gastos por categoria e orçamentos.',
    input_schema: { type: 'object', properties: { mes }, required: ['mes'] } },
  { name: 'listar_lancamentos', description: 'Lista lançamentos de um mês, opcionalmente por tipo (despesa, receita, transferencia) e texto. Até 150 itens com origem e destino.',
    input_schema: { type: 'object', properties: { mes, tipo: { type: 'string' }, busca: { type: 'string' } }, required: ['mes'] } },
  { name: 'saldos', description: 'Saldo atual de cada conta e cartão (cartão negativo = fatura em aberto), com totais.',
    input_schema: { type: 'object', properties: {} } },
  { name: 'gastos_fixos', description: 'Gastos e receitas fixos com a situação no mês: pago, pendente ou atrasado.',
    input_schema: { type: 'object', properties: { mes }, required: ['mes'] } },
  { name: 'propor_lancamento', description: 'Mostra ao usuário um rascunho de lançamento para ele revisar e salvar.',
    input_schema: { type: 'object', properties: {
      type: { type: 'string', enum: ['despesa', 'receita', 'transferencia'] }, amount: { type: 'number' },
      desc: { type: 'string' }, cat: { type: 'string', description: 'id da categoria' },
      from: { type: 'string', description: 'id da conta de onde sai' }, to: { type: 'string', description: 'id da conta onde entra' },
      payee: { type: 'string', description: 'para quem / de quem' }, date: { type: 'string', description: 'AAAA-MM-DD' },
      parcelas: { type: 'integer', description: 'número de parcelas de uma compra parcelada (amount é o total); 1 = à vista' } },
      required: ['type', 'amount'] } },
  { name: 'metas', description: 'Metas de economia: objetivo, quanto já foi guardado, prazo e quanto guardar por mês.',
    input_schema: { type: 'object', properties: {} } },
  { name: 'proximos_vencimentos', description: 'Contas atrasadas ou que vencem nos próximos dias (fixos, pendentes, faturas de cartão) e parcelas futuras nos cartões.',
    input_schema: { type: 'object', properties: {} } },
];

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
        { type: 'text', text: SYSTEM },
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
