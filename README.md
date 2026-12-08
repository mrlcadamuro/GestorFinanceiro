# Rumo (Gestor Financeiro)

App de finanças pessoais, em português, que funciona como site e pode ser instalado no celular como app (PWA). Pode ser usado só por você ou vendido como assinatura (plano Grátis + Premium).

- Página de vendas em `/`, o app em `/app`, termos em `/termos` e privacidade em `/privacidade`
- Marca e cores em `DESIGN.md`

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
- **Assessor que não erra a conta** (aba Assessor e WhatsApp): escreva "gastei 42,90 no almoço no cartão" e ele mostra o rascunho. Só grava quando você confirma, relê o que gravou e mostra o comprovante com o saldo ou a fatura como ficaram, com Desfazer. Corrige por texto ("foi 52", "no Inter", "ontem", "em 3x"). A frase é entendida no próprio aparelho, sem IA; a IA (Claude) entra para perguntas abertas e fotos
- **Fatura do cartão por ciclo**: cada cartão tem dia de fechamento e de vencimento; compra a partir do fechamento vai para a fatura seguinte. Faturas aberta, fechada, paga, atrasada e próximas, com as compras de cada uma, e "Pagar" sempre na fatura certa
- **Respostas na hora, sem IA**: "qual a fatura?", "o que vence?", "quanto gastei com mercado?", "como fecha o mês?"
- **WhatsApp**: o mesmo assessor no WhatsApp, com lembretes diários de contas e de fatura que fecha. Configuração em [`docs/whatsapp.md`](docs/whatsapp.md)

## Como está organizado

| Pasta | O que tem |
|---|---|
| `public/index.html`, `site.css` | Página de vendas. Preços ficam aqui e em `PRICE` no `app.js`. |
| `public/termos.html`, `privacidade.html` | Modelos de Termos de uso e Política de privacidade (preencha os campos entre colchetes). |
| `public/core.js` | O núcleo das contas: saldos, faturas por ciclo, fixos, avisos, leitura de frases e as ferramentas da IA. O mesmo arquivo roda no app, na IA e no WhatsApp, então os três fazem a mesma conta. Testes em `test/`. |
| `public/app/`, `app.js`, `styles.css` | O app em si (mais ícones, manifest e service worker). Não precisa de build. |
| `api/me.js` | Diz ao app o plano da pessoa (Grátis ou Premium) e quantas perguntas à IA ainda restam. |
| `api/checkout.js`, `api/mp-webhook.js`, `api/cancel.js` | Cobrança pelo Mercado Pago: abre o pagamento, recebe o aviso de pago e cancela a renovação. |
| `api/config.js` | Entrega ao navegador o endereço do Supabase e a chave pública dele. |
| `api/ai.js` | Conversa com o Claude. A chave da API fica só no servidor, só usuários logados usam, e no plano Grátis há um limite de perguntas por mês. |
| `api/wa-webhook.js`, `api/wa-link.js`, `api/wa-reminders.js`, `api/_lib/assessor-wa.js` | Assessor no WhatsApp: recebe mensagens, conecta o número à conta e manda lembretes. Veja `docs/whatsapp.md`. |
| `supabase/schema.sql` | Tabelas dos dados de cada pessoa e dos planos, com regra para cada um ver só o que é seu. |
| `scripts/build-claude.mjs` | Gera a versão de arquivo único que roda dentro do Claude. |

Sem Supabase configurado, o app funciona igual, salvando só no aparelho.

## Publicar (uma vez, uns 15 minutos)

### 1. Supabase (login e banco de dados, gratuito)
1. Crie uma conta em https://supabase.com e um projeto novo (região São Paulo).
2. Em **SQL Editor > New query**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Project Settings > API**, copie a **Project URL**, a chave **anon public** e a chave **service_role** (secreta).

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
| `SUPABASE_SERVICE_ROLE_KEY` | chave service_role do Supabase (liga os planos; **nunca** coloque no navegador) |
| `PREMIUM_EMAILS` | seu e-mail (você usa tudo de graça); separe vários por vírgula |
| `MP_ACCESS_TOKEN` | Access Token do Mercado Pago (liga a cobrança; veja abaixo) |
| `SITE_URL` | opcional: endereço do site, ex. `https://rumo.com.br` (padrão: o endereço acessado) |
| `FREE_AI_PER_MONTH` | perguntas grátis à IA por mês no plano Grátis (padrão 5) |

Sem `SUPABASE_SERVICE_ROLE_KEY`, o site funciona como uso pessoal: tudo liberado, sem planos. Para continuar só para você, use também `ALLOWED_EMAILS` com o seu e-mail (só ele poderá usar a IA).

4. Clique em **Deploy**. Ao terminar, a Vercel mostra o endereço do site.
5. De volta ao Supabase, em **Authentication > URL Configuration**, coloque esse endereço em **Site URL** e adicione `https://SEU-ENDERECO/app` em **Redirect URLs** (é para onde o link de login leva).

### 4. Instalar no celular
- **Android (Chrome):** abra o site em `/app` e toque em **Instalar app** (ou menu ⋮ > Instalar app).
- **iPhone (Safari):** abra o site em `/app`, toque em Compartilhar > **Adicionar à Tela de Início**.

## Levar os dados da versão do Claude para o site
Na versão do Claude, vá em **Contas > Copiar backup**. No site, já logado, vá em **Contas > Restaurar backup** e cole.

## Desenvolvimento
Os arquivos de `public/` são servidos como estão. `npm test` roda os testes das contas, das faturas e da conversa do WhatsApp (sem rede). Para testar as rotas `api/` localmente, use `npx vercel dev`.
Para atualizar a versão do Claude: `npm run build:claude` gera `dist/claude.html`.

## Cobrança (Mercado Pago)
Dois jeitos de assinar o Premium:
- **Anual**: pagamento único por Pix ou cartão (até 12x), libera 12 meses. Ao pagar de novo, soma mais 12 meses.
- **Mensal**: assinatura no cartão que renova sozinha. A pessoa cancela em Contas > Seu plano e continua Premium até o fim do mês pago.

Para ligar:
1. Crie uma conta vendedor em https://www.mercadopago.com.br e, em **Suas integrações**, crie uma aplicação (produto: pagamentos online / assinaturas).
2. Copie o **Access Token de produção** e coloque na Vercel como `MP_ACCESS_TOKEN`. (Para testar antes, use o de teste e contas de teste.)
3. Na mesma aplicação, em **Webhooks**, cadastre `https://SEU-ENDERECO/api/mp-webhook` e marque **Pagamentos** e **Planos e assinaturas**.
4. Rode de novo o `supabase/schema.sql` (cria a tabela de planos) e confira `SUPABASE_SERVICE_ROLE_KEY` na Vercel.
5. Opcional: `PRICE_MONTH` e `PRICE_YEAR` (padrão 14.90 e 119). Se mudar, troque também em `public/index.html` e em `PRICE` no `app.js`.

O aviso do Mercado Pago nunca é aceito como veio: o servidor busca o pagamento ou a assinatura direto na API antes de mudar o plano.

## Antes de vender
2. **Domínio próprio** na Vercel (ex.: `rumo...com.br`) e o mesmo endereço no Supabase.
3. **Termos e privacidade**: preencher os campos entre colchetes em `public/termos.html` e `public/privacidade.html` e revisar com um advogado.
4. **Formalização**: vender assinatura exige CPF/CNPJ no meio de pagamento; MEI costuma bastar no começo (confirme com um contador).
5. **Contato**: trocar `contato@SEU-DOMINIO.com.br` no rodapé da página de vendas.
6. **Nome**: confira se a marca está livre no INPI e se o domínio está disponível antes de investir em divulgação.
