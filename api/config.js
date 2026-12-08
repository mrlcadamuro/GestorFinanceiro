// Entrega ao navegador só as configurações públicas (a chave "anon" do Supabase é pública por design).
export default function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.status(200).json({
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    ai: Boolean(process.env.ANTHROPIC_API_KEY),
    wa: Boolean(process.env.WA_TOKEN && process.env.WA_PHONE_ID && process.env.SUPABASE_SERVICE_ROLE_KEY),
  });
}
