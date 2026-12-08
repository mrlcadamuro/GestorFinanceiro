-- Rode uma vez no Supabase: SQL Editor > New query > cole e clique em Run.
-- Cada pessoa só enxerga e altera as próprias linhas.
create table if not exists public.user_data (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,          -- 'config' ou 'm-AAAA-MM' (lançamentos do mês)
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.user_data enable row level security;

drop policy if exists "dono le e escreve" on public.user_data;
create policy "dono le e escreve" on public.user_data
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Planos (Grátis / Premium) e uso da IA. Só o servidor altera (com a chave service_role);
-- cada pessoa pode apenas ler o próprio plano.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'premium')),
  premium_until timestamptz,          -- até quando o Premium vale (null = sem data)
  ai_month text,                      -- 'AAAA-MM' do contador abaixo
  ai_used integer not null default 0, -- perguntas à IA no mês (plano Grátis)
  billing_customer text,              -- id do pagador no provedor de pagamento
  billing_subscription text,          -- id da assinatura no provedor de pagamento
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "dono le o proprio plano" on public.profiles;
create policy "dono le o proprio plano" on public.profiles
  for select using (auth.uid() = user_id);

-- Evita contar duas vezes o mesmo pagamento avisado pelo Mercado Pago.
alter table public.profiles add column if not exists last_payment_id text;

-- Assessor no WhatsApp: qual número é de qual conta, e o estado da conversa (rascunho esperando confirmação).
-- Só o servidor lê e grava (chave service_role); por isso não há regra de acesso para o navegador.
create table if not exists public.wa_users (
  phone text primary key,                       -- número no formato da Meta, ex.: 5511999998888
  user_id uuid not null unique references auth.users (id) on delete cascade,
  state jsonb not null default '{}'::jsonb,     -- rascunhos na fila, último lançamento (para desfazer)
  last_in timestamptz,                          -- última mensagem da pessoa (janela de 24h da Meta)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.wa_users enable row level security;

-- Códigos de 6 dígitos para conectar o número (valem 15 minutos).
create table if not exists public.wa_codes (
  code text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.wa_codes enable row level security;
