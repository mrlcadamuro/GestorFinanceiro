# Assessor do Rumo no WhatsApp

O código já está pronto: webhook (`api/wa-webhook.js`), conexão do número pelo app (`api/wa-link.js`), lembretes diários (`api/wa-reminders.js`) e a conversa (`api/_lib/assessor-wa.js`). Falta só configurar a Meta e as variáveis na Vercel. Sem essas variáveis, o app funciona normal e o cartão "Assessor no WhatsApp" simplesmente não aparece.

## Como a conversa funciona

1. A pessoa escreve "gastei 45 no mercado no Nubank". O Rumo responde com o rascunho (valor, conta, categoria, data e, se for cartão, em qual fatura cai) e três botões: **Confirmar**, **Corrigir**, **Descartar**.
2. Nada é gravado antes do Confirmar. Para corrigir, basta escrever "foi 52", "no cartão Inter", "ontem", "em 3x" ou "categoria lazer".
3. Ao confirmar, o servidor grava, **relê o que gravou** e só então responde "✅ Gravado e conferido", com o saldo da conta ou a fatura do cartão como ficaram, e um botão **Desfazer**. Se a gravação falhar, a resposta é "nada entrou". O assessor nunca diz que gravou sem ter conferido.
4. Perguntas comuns ("qual a fatura?", "o que vence?", "quanto gastei com mercado?", "como fecha o mês?", "saldo") são respondidas direto dos dados, sem IA e sem custo. Perguntas mais abertas e fotos de comprovante usam o Claude, com a mesma cota do plano Grátis do app.
5. Lançamentos feitos no WhatsApp entram numa "caixa de entrada" e o app junta nos meses quando abre (a cada minuto com o app aberto). Assim o servidor nunca apaga algo que o app está salvando ao mesmo tempo.
6. Áudio ainda não é entendido no WhatsApp (o Claude não recebe áudio). O assessor pede para escrever ou mandar foto. No app, o botão de microfone funciona.

## Para o teste de 30 dias com 20 a 30 pessoas

Há dois caminhos. Os dois usam a API oficial (Cloud API) da Meta, que é o único jeito permitido de ter um robô no WhatsApp sem risco de o número ser banido.

| | Número de teste da Meta | Número próprio, sem verificar empresa |
|---|---|---|
| Precisa de CNPJ | Não | Não para começar |
| Quantas pessoas | Até 5 números cadastrados | Até 250 conversas iniciadas por você por dia (respostas a quem escreveu não contam) |
| Custo | Grátis | Respostas dentro de 24h grátis; lembretes fora da janela pagos por mensagem à Meta |
| Serve para | Você e mais 4 testarem | Os 20 a 30 do teste |

Para os 20 a 30, use um **chip novo** que não esteja no WhatsApp do celular (o número fica só na API). A verificação da empresa, que pede CNPJ, só vira necessária para passar desses limites ou para o selo verde. Faça quando decidir lançar.

Desde 15/01/2026 a Meta proíbe chatbots de IA de uso geral na API. O assessor do Rumo é limitado às finanças da própria pessoa (está nas instruções dele em `public/core.js`, `SYSTEM`), que é o tipo de uso permitido. Não tire essa limitação.

## Passo a passo (uns 30 minutos)

### 1. App na Meta
1. Entre em https://developers.facebook.com, **Meus apps > Criar app**, tipo **Empresa** (Business). Crie ou escolha um portfólio empresarial (pode ser no seu nome).
2. No app, adicione o produto **WhatsApp**. A Meta cria um **número de teste**. Em **API Setup**, copie o **Phone number ID** (é o `WA_PHONE_ID`).
3. Em **To**, cadastre os celulares que vão testar (até 5 no número de teste). Cada um recebe um código para confirmar.
4. Token permanente: em https://business.facebook.com > **Configurações > Usuários do sistema**, crie um usuário do sistema (Admin), clique em **Gerar token**, escolha o app e marque `whatsapp_business_messaging` e `whatsapp_business_management`. Esse é o `WA_TOKEN` (o token temporário da tela de teste expira em 24h).
5. Em **Configurações do app > Básico**, copie a **Chave secreta do app** (`WA_APP_SECRET`). Ela garante que só a Meta consegue chamar o webhook.

### 2. Webhook
1. Invente uma senha qualquer para `WA_VERIFY_TOKEN`.
2. Em **WhatsApp > Configuração**, em **Webhook**: URL de retorno `https://SEU-SITE/api/wa-webhook` e o token de verificação acima. Clique em **Verificar e salvar** (o site já precisa estar publicado com as variáveis).
3. Em **Campos do webhook**, assine **messages**.

### 3. Modelo de mensagem para os lembretes
Fora da janela de 24h desde a última mensagem da pessoa, a Meta só deixa mandar modelos aprovados. Em **WhatsApp Manager > Modelos de mensagem > Criar**:
- Categoria: **Utilidade**
- Nome: `rumo_lembrete` · Idioma: **Português (BR)**
- Corpo: `Lembretes do Rumo para hoje: {{1}}. Responda esta mensagem para marcar como pago ou tirar dúvidas.`
- Exemplo para {{1}}: `Aluguel: R$ 1.500,00, vence amanhã`

A aprovação costuma sair em minutos. Dentro da janela de 24h, o lembrete vai como texto normal com botões "Paguei".

### 4. Variáveis na Vercel
Além das que já existem (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`):

| Nome | Valor |
|---|---|
| `WA_TOKEN` | token permanente do usuário do sistema |
| `WA_PHONE_ID` | Phone number ID |
| `WA_NUMBER` | o número do Rumo com DDI e DDD, ex. `5511999998888` (usado no link "Abrir o WhatsApp") |
| `WA_VERIFY_TOKEN` | a senha que você inventou para o webhook |
| `WA_APP_SECRET` | chave secreta do app |
| `WA_TEMPLATE_REMINDER` | opcional, nome do modelo (padrão `rumo_lembrete`) |
| `CRON_SECRET` | uma senha longa qualquer; a Vercel usa para chamar os lembretes |

Depois, **Redeploy**.

### 5. Banco
No Supabase, **SQL Editor**, rode de novo o `supabase/schema.sql` inteiro (ele só cria o que falta: tabelas `wa_users` e `wa_codes`).

### 6. Conectar cada pessoa
No app: **Contas > Assessor no WhatsApp > Conectar WhatsApp**. O app mostra "Conectar 123456" e abre o WhatsApp com a mensagem pronta para o número do Rumo. Enviou, conectou. O código vale 15 minutos.

### 7. Lembretes
O `vercel.json` agenda `/api/wa-reminders` todo dia às 11h UTC (8h em Brasília). Vai: contas que vencem hoje ou amanhã, atrasadas (no 1º, 3º e 7º dia, para não virar spam) e fatura de cartão que fecha hoje ou amanhã. Cada pessoa liga ou desliga em **Contas > Assessor no WhatsApp**.

## Custos do teste
- Respostas a quem escreveu (dentro de 24h): grátis na Meta.
- Lembretes fora da janela: cobrados por mensagem conforme a tabela da Meta para o Brasil (modelos de utilidade custam centavos). Com 30 pessoas e um lembrete por dia, a conta fica baixa, mas confira a tabela atual em https://developers.facebook.com/docs/whatsapp/pricing antes.
- IA: só perguntas abertas e fotos chamam o Claude. Lançar e as perguntas comuns não chamam.
