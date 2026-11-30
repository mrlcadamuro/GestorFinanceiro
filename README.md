# Gestor Financeiro

App pessoal de finanças, em português, que funciona como site e pode ser instalado no celular como app (PWA).

- Contas, poupança, dinheiro e cartões de crédito (com fatura e limite)
- Todo lançamento com **origem e destino**: de qual conta ou cartão saiu e para quem foi; de quem veio e em qual conta entrou
- **Gastos fixos** cadastrados uma vez, com aviso do que vence e do que atrasou, e previsão de como o mês fecha
- Orçamento por categoria, gráfico dos últimos 6 meses e o **Caminho do dinheiro** do mês
- **Compras parceladas**: lance o valor total e escolha em quantas vezes; cada parcela vai para o seu mês e o limite do cartão mostra o que já está comprometido
- **Avisos de vencimento** no Início (fixos, pendentes e faturas), com antecedência ajustável, e opção de colocar os fixos na agenda do celular com alarme na véspera
- **Metas de economia** (ex.: reserva de emergência), com quanto guardar por mês para chegar no prazo; cada "Guardar" vira uma transferência com origem e destino
- **Importar extrato ou fatura** em OFX ou CSV (Nubank, Itaú, Inter, BB e outros), com categoria sugerida, aviso de duplicados e revisão antes de entrar
- **Exportar** relatório completo (para imprimir ou salvar em PDF) e planilha CSV (Excel/Google Planilhas)
- **Lançar em segundos**: botão "+ Lançar" com quatro jeitos: digitar, falar, foto do comprovante (a IA lê) ou colar o aviso do banco/Pix. No Android, dá para compartilhar o print ou a notificação direto para o app
- **Conferir saldo com o banco**: digita o saldo (ou a fatura) que o banco mostra; se não bater, o app ajuda a achar o que faltou ou ajusta a diferença
- **Sua semana**: quanto gastou em 7 dias, quanto ainda pode gastar até o fim do mês (por dia) e um resumo curto da IA
- **Começo guiado**: bancos, cartões e fixos em 3 passos
- **Privacidade**: esconder valores com um toque e desbloqueio por digital ou rosto no site instalado
- **Assistente com IA (Claude)**: escreva "gastei 42,90 no almoço no cartão" e o lançamento vem pronto para você conferir

## Como está organizado

| Pasta | O que tem |
|---|---|
| `public/` | O app em si (HTML, CSS, JS, ícones, manifest e service worker). Não precisa de build. |
| `api/config.js` | Entrega ao navegador o endereço do Supabase e a chave pública dele. |
| `api/ai.js` | Conversa com o Claude. A chave da API fica só no servidor e só usuários logados (e, se quiser, só o seu e-mail) podem usar. |
| `supabase/schema.sql` | Tabela onde ficam seus dados, com regra para cada pessoa ver só os próprios. |
| `scripts/build-claude.mjs` | Gera a versão de arquivo único que roda dentro do Claude. |

Sem Supabase configurado, o app funciona igual, salvando só no aparelho.

## Publicar (uma vez, uns 15 minutos)

### 1. Supabase (login e banco de dados, gratuito)
1. Crie uma conta em https://supabase.com e um projeto novo (região São Paulo).
2. Em **SQL Editor > New query**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Project Settings > API**, copie a **Project URL** e a chave **anon public**.

### 2. Chave da API do Claude (paga pelo uso)
1. Entre em https://platform.claude.com, adicione créditos e crie uma chave em **API Keys**.
2. Uso pessoal costuma custar poucos reais por mês. Dá para definir um limite de gasto no próprio console.

### 3. Vercel (hospedagem, gratuito)
1. Entre em https://vercel.com com sua conta do GitHub e clique em **Add New > Project**.
2. Escolha o repositório `GestorFinanceiro`. Não mude nada nas configurações de build.
3. Em **Environment Variables**, adicione:

| Nome | Valor |
|---|---|
| `SUPABASE_URL` | Project URL do Supabase |
| `SUPABASE_ANON_KEY` | chave anon public do Supabase |
| `ANTHROPIC_API_KEY` | sua chave da API do Claude |
| `ALLOWED_EMAILS` | seu e-mail (só ele poderá usar a IA) |

4. Clique em **Deploy**. Ao terminar, a Vercel mostra o endereço do site.
5. De volta ao Supabase, em **Authentication > URL Configuration**, coloque esse endereço em **Site URL** (é para onde o link de login leva).

### 4. Instalar no celular
- **Android (Chrome):** abra o site e toque em **Instalar app** (ou menu ⋮ > Instalar app).
- **iPhone (Safari):** abra o site, toque em Compartilhar > **Adicionar à Tela de Início**.

## Levar os dados da versão do Claude para o site
Na versão do Claude, vá em **Contas > Copiar backup**. No site, já logado, vá em **Contas > Restaurar backup** e cole.

## Desenvolvimento
Os arquivos de `public/` são servidos como estão. Para testar as rotas `api/` localmente, use `npx vercel dev`.
Para atualizar a versão do Claude: `npm run build:claude` gera `dist/claude.html`.
