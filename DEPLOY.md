# Guia de deploy e integrações — APHAM

Passo a passo para colocar o site no ar (Vercel + GitHub) e ligar banco de dados
(Supabase), e-mail automático (Resend) e Instagram. Faça na ordem. Onde eu puder
ajudar/configurar o código, está indicado.

> 🔐 **Regra de ouro de segurança:** chaves **públicas** (Supabase URL e anon key)
> podem ser enviadas no chat. Chaves **secretas** (Resend, tokens, service_role)
> **nunca** vão no chat nem no código — só nas *Environment Variables* do Vercel.

---

## 1) GitHub + Vercel (colocar no ar)

1. Crie uma conta no **GitHub** (github.com) e no **Vercel** (vercel.com — entre com o GitHub).
2. Me avise: podemos subir o código de dois jeitos:
   - **Você loga no terminal** aqui (`gh auth login` e `vercel login`) e eu crio o
     repositório, faço o push e o deploy — sem ver suas senhas; **ou**
   - Você cria um repositório vazio no GitHub, me passa o endereço, eu faço o push, e
     você clica em **Import Project** no Vercel.
3. No Vercel, o build é automático (`npm run build`, saída `dist`). Já existe o
   `vercel.json` com as rotas e o cron do keep-alive.

Pronto: o site fica no ar num endereço `*.vercel.app`. (O domínio próprio fica para depois.)

---

## 1.1) Domínio próprio — www.handebolmarajo.org

O código já está pronto para o domínio (endereço oficial nas tags de compartilhamento,
em `public/robots.txt` e no `sitemap.xml`, que o build gera sozinho). Falta ligar o domínio
no Vercel e no DNS:

1. No Vercel: **Project → Settings → Domains → Add** e adicione os dois:
   - `www.handebolmarajo.org` → domínio principal;
   - `handebolmarajo.org` → escolha **Redirect to www.handebolmarajo.org** (308).
2. O Vercel mostra os registros de DNS que faltam. No painel onde o domínio está
   registrado/gerenciado (Registro.br, Wix, GoDaddy, Hostinger…), crie **exatamente** os
   valores que o Vercel mostrar. Normalmente são:
   | Tipo | Nome | Valor |
   |---|---|---|
   | `A` | `@` (raiz) | `216.198.79.1` (o antigo `76.76.21.21` também funciona) |
   | `CNAME` | `www` | o valor que o Vercel mostrar no card do `www` (o antigo `cname.vercel-dns.com` também funciona) |

   Apague os registros `A`/`CNAME` antigos de `@` e `www` (ex.: os do Wix). **Não mexa**
   em registros `MX` (e-mail) nem `TXT` que já existirem.
3. A propagação leva de minutos a algumas horas. Quando o Vercel mostrar **Valid
   Configuration** nos dois, o HTTPS (cadeado) é emitido automaticamente.
4. Depois que o site estiver no ar, cadastre o domínio no **Google Search Console**
   (search.google.com/search-console) e envie o sitemap
   `https://www.handebolmarajo.org/sitemap.xml`.

> ⚠️ Enquanto o domínio apontar para o site antigo (Wix), mudar o DNS **tira o site
> antigo do ar** — faça a troca só quando o novo estiver aprovado.
> Se trocar de domínio no futuro, atualize `site.url` em `src/data/content.js`,
> `SITE_URL` em `src/data/paginas.js`, `index.html` e `public/robots.txt`.

---

## 2) Supabase (banco de dados + login do admin)

**Ordem dos scripts SQL** (todos em `supabase/`, rodados em **SQL Editor → New query →
cole tudo → Run**; todos podem rodar de novo sem estragar nada):

| # | Script | Para quê | Seção |
|---|---|---|---|
| 1 | `schema.sql` | tabelas básicas e permissões | 2 |
| 2 | `lojas-parceiras.sql` | lista de admins, lojas parceiras, repasses | 2.1 |
| 3 | `doacoes.sql` | painel de doações da Lei de Incentivo | 2.2 |
| 4 | `apadrinhamento.sql` | padrinhos e doações online (Mercado Pago) | 2.2.1 |
| 5 | `seguranca-loja.sql` | pedidos e mensagens só pelo servidor, cupons fechados | 2.5 |
| 6 | `fotos-storage.sql` | fotos do painel no armazenamento | 2.6 |
| 7 | `lojista-pedidos.sql` | lojista vê só os próprios itens do pedido | 2.7 |

O `migration-lives.sql` é antigo e não precisa mais (o 2 já cria a tabela das lives).

1. Crie um projeto em **supabase.com**.
2. Em **SQL Editor → New query**, cole TODO o conteúdo de [`supabase/schema.sql`](supabase/schema.sql)
   e clique em **Run**. Isso cria as tabelas e as permissões.
3. Em **Authentication → Users → Add user**, crie o usuário admin (e-mail + senha). Esse
   será o login do painel `/admin`. Depois, no SQL Editor, coloque-o na lista de admins
   (troque o e-mail): `insert into admins (user_id) select id from auth.users where email = 'email@exemplo.com';`
   Só quem está nessa lista mexe no site: ter login não basta (lojistas também têm).
4. Em **Project Settings → API**, copie **Project URL** e **anon public key**
   (são públicas) e me envie aqui — ou coloque você mesmo no Vercel como:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   (as funções de servidor também aceitam `SUPABASE_URL` e `SUPABASE_ANON_KEY`, mas não
   é preciso repetir: sem elas, usam as `VITE_`.)
5. Faça um **redeploy**. O painel `/admin` entra com o e-mail e a senha do passo 3.

> O keep-alive já está pronto: o cron no `vercel.json` chama `/api/keep-alive` a cada
> 5 dias para o banco não pausar (e o cron diário dos lembretes, `/api/lembretes`, também
> mantém o banco ativo). Nenhum clique manual necessário.

---

## 2.1) Lojas parceiras + correção de segurança (rodar uma vez)

1. No Supabase, abra **SQL Editor → New query**, cole TODO o conteúdo de
   [`supabase/lojas-parceiras.sql`](supabase/lojas-parceiras.sql) e clique em **Run**.
2. Isso faz duas coisas:
   - **Segurança:** só quem está na lista de admins pode mexer no site pelo banco
     (antes, qualquer login podia). Quem já tem login hoje vira admin automaticamente.
   - **Lojas parceiras:** cria as tabelas de lojas e repasses e as permissões do lojista
     (ele só mexe na própria loja e nos próprios produtos).
3. Para adicionar outro admin depois:
   `insert into admins (user_id) select id from auth.users where email = 'email@exemplo.com';`

Como funciona: o lojista pede cadastro em **/vender**, a APHAM aprova em **/admin → Lojas
parceiras**, o lojista cuida da loja em **/lojista**. O produto aparece com o preço do lojista
+ a comissão da APHAM (% único, na mesma tela do painel). O cliente paga a APHAM; quando o
pedido é confirmado, o valor do lojista entra em "A repassar" e a APHAM registra cada repasse.

> Antes de rodar o script, o cadastro de lojas fica fechado ("abre em breve") e o resto do
> site funciona normalmente.

## 2.2) Painel de doações — Lei de Incentivo (rodar uma vez)

1. Depois do 2.1, abra **SQL Editor → New query**, cole TODO o conteúdo de
   [`supabase/doacoes.sql`](supabase/doacoes.sql) e clique em **Run**.
2. Cadastre as doações em **/admin → Doações** (uma vez por semana). O painel aparece na
   página **/incentivo** assim que a primeira doação é cadastrada, com o total arrecadado,
   a barra até a meta (R$ 528.636,55) e a lista de doadores.

Privacidade: a tabela só é lida pelo admin. O site lê só o resumo público, em que doações
marcadas como **anônimas** aparecem como "Doador anônimo" e o valor de quem pediu sigilo
não aparece (mas entra no total).

## 2.2.1) Padrinhos e doações online (rodar uma vez)

1. Depois do 2.1, abra **SQL Editor → New query**, cole TODO o conteúdo de
   [`supabase/apadrinhamento.sql`](supabase/apadrinhamento.sql) e clique em **Run**.
2. Ele cria a tabela das doações online (padrinho mensal no cartão e doação avulsa por Pix ou
   cartão). Quem grava é o servidor; só o admin vê nome, e-mail e telefone dos doadores. O
   contador público de kits vem de `/api/doacao`.
3. As doações usam as mesmas credenciais do Mercado Pago da seção 2.3.

---

## 2.3) Pagamento automático na loja — Mercado Pago

O cliente paga **dentro do site** (Pix, cartão de crédito em até 12x ou débito) pelo
formulário oficial do Mercado Pago. Quando o pagamento é aprovado, o pedido vira
**Confirmado** sozinho, o estoque baixa e a APHAM recebe um e-mail (se o Resend estiver
configurado). O servidor recalcula preço, cupom e entrega a partir do banco: ninguém
consegue mudar o valor pelo navegador. Os dados do cartão vão direto para o Mercado Pago.

1. Crie (ou use) a conta **Mercado Pago da APHAM** (de preferência no CNPJ) e entre em
   **mercadopago.com.br/developers → Suas integrações → Criar aplicação**
   (solução **Checkout Transparente**, tipo de API **API de Orders**).
2. Em **Credenciais de produção**, copie a **Public Key** e o **Access Token**.
3. No **Vercel → Settings → Environment Variables**, cadastre:
   - `VITE_MP_PUBLIC_KEY` = Public Key (pública, pode ir no navegador)
   - `MP_ACCESS_TOKEN` = Access Token (**secreta**)
   - `SUPABASE_SERVICE_ROLE_KEY` = Supabase → Project Settings → API Keys → chave **secret** (`sb_secret_...`) ou a antiga **service_role** (`eyJ...`, aba Legacy) (**secreta**)
   - `SUPABASE_URL` (se ainda não tiver) = mesma URL do Supabase
4. No Mercado Pago, **Webhooks → Configurar notificações**: URL
   `https://www.handebolmarajo.org/api/mp-webhook`, evento **Order (Mercado Pago)**. Copie a
   **assinatura secreta** e cadastre no Vercel como `MP_WEBHOOK_SECRET` (**secreta**).
5. Faça um **redeploy**. No checkout aparece a opção **"Pix ou cartão — pagamento automático"**.

Para testar antes de valer: use as **credenciais de teste** do Mercado Pago nas mesmas
variáveis (e os cartões de teste da documentação); depois troque pelas de produção.

> Sem essas variáveis, o checkout continua como antes (PIX manual / WhatsApp).
> O dinheiro cai na conta Mercado Pago da APHAM; os repasses às lojas parceiras
> continuam registrados em **/admin → Lojas parceiras**.

## 2.4) Frete automático — Correios pelo Melhor Envio

Para fora de Breves, o cliente digita o CEP (no carrinho ou no checkout), vê as opções
dos Correios com preço e prazo (ex.: PAC e SEDEX) e **paga o frete junto com o pedido**.
O servidor refaz a cotação ao criar o pedido, com o peso, as medidas e os preços do
banco: ninguém consegue mudar o valor do frete pelo navegador.

1. Crie a conta da APHAM em **melhorenvio.com.br** (de preferência no CNPJ). Não tem
   mensalidade: paga-se só a etiqueta de cada envio.
2. No painel do Melhor Envio, na área de **integrações / permissões de acesso**, gere um
   **token** com permissão de **cálculo de fretes**.
3. No **Vercel → Settings → Environment Variables**, cadastre `MELHOR_ENVIO_TOKEN` =
   o token (**secreta**). Faça um **redeploy**.
4. Em **/admin → Configurações → Frete pelos Correios**: confira o **CEP de onde os
   pacotes saem**, a **embalagem padrão**, os **dias para separar e postar** e a **taxa de
   embalagem**. O cartão mostra "✓ Melhor Envio conectado" quando o token está certo.
5. Em **/admin → Produtos**, preencha **peso e medidas** de cada produto (opcional; sem
   eles vale a embalagem padrão).
6. A cada pedido com envio, o painel mostra o serviço escolhido: compre a etiqueta no
   Melhor Envio (com crédito na carteira de lá) e poste na agência dos Correios.

Para testar sem gastar: crie a conta e o token em **sandbox.melhorenvio.com.br** e
cadastre também `MELHOR_ENVIO_SANDBOX` = `true`; depois troque pelo token de produção e
apague essa variável.

> Sem o token (ou com o frete desligado no painel, ou se o Melhor Envio sair do ar), a
> loja segue como antes: o frete para fora de Breves é calculado depois da compra e
> cobrado à parte pelo WhatsApp.

## 2.5) Segurança da loja e do contato (rodar uma vez)

1. Depois do 2.1, abra **SQL Editor → New query**, cole TODO o conteúdo de
   [`supabase/seguranca-loja.sql`](supabase/seguranca-loja.sql) e clique em **Run**.
2. O resultado tem que aparecer **vazio** ("No rows returned"). Se aparecer alguma linha,
   é uma regra antiga que ainda deixa qualquer login mexer no site: me mande o print.
3. O que muda: visitantes não gravam mais pedidos e mensagens direto no banco. Quem grava
   é o servidor do site (`/api/pedido` e `/api/mensagem`), que refaz os preços, limita as
   tentativas por IP e manda o e-mail para a APHAM. Antes, dava para gravar um pedido
   falso já marcado como pago.
4. Os **cupons** deixam de ser públicos: o site confere o código no servidor, e só o painel
   vê a lista. Rode o script **depois** de publicar o site novo (o site antigo lia os cupons
   direto do banco). Rodar de novo não tem problema.

## 2.6) Fotos do painel no armazenamento (rodar uma vez)

1. Abra **SQL Editor → New query**, cole TODO o conteúdo de
   [`supabase/fotos-storage.sql`](supabase/fotos-storage.sql) e clique em **Run**. Ele cria
   o espaço de fotos `fotos` (em **Storage**) e as permissões: o admin envia qualquer foto;
   o lojista, só na pasta dele; todo mundo vê. Rodar de novo não tem problema.
2. Em **/admin → Configurações → Fotos no armazenamento**, clique em **Conferir fotos** e
   depois em **Mover … fotos para o armazenamento**. Não feche a página até aparecer
   "Pronto". As fotos antigas ficavam dentro dos dados (texto) e todo visitante baixava
   todas ao abrir o site; agora cada página baixa só as fotos que mostra.
3. Daí em diante, as fotos enviadas pelo painel e pela área do lojista já vão direto para o
   armazenamento. Se o SQL não tiver sido rodado, a foto continua funcionando (fica dentro
   dos dados, como antes) e o painel mostra um aviso amarelo.

## 2.7) Lojista vê só os próprios itens do pedido (rodar uma vez)

1. **Depois** que a versão nova do site estiver no ar, abra **SQL Editor → New query**,
   cole TODO o conteúdo de [`supabase/lojista-pedidos.sql`](supabase/lojista-pedidos.sql)
   e clique em **Run**. Rodar de novo não tem problema.
2. O que muda: num pedido com produtos de duas lojas parceiras, cada lojista recebe só os
   próprios itens e o necessário para entregar (número, data, situação, nome, telefone e
   endereço do cliente). Antes, os dados do pedido inteiro chegavam ao navegador do lojista
   (itens e total da outra loja, cupom, pagamento), mesmo sem aparecer na tela.
3. Antes do script, a área do lojista continua funcionando do jeito antigo.

---

## 3) E-mail automático (Resend)

1. Crie conta em **resend.com** e gere uma **API Key**.
2. No Vercel (**Settings → Environment Variables**), adicione (secretas):
   - `RESEND_API_KEY` = sua chave
   - `NOTIFY_EMAIL` = apham.cvmf@gmail.com (para onde chegam os avisos)
   - `NOTIFY_FROM` = `APHAM <onboarding@resend.dev>` (troque por um remetente do seu
     domínio depois de verificá-lo no Resend)
3. Pronto: a cada **pedido** (Pix pelo WhatsApp, ou pagamento aprovado pelo site) e
   **mensagem de contato**, o servidor do site manda um e-mail para a APHAM. Na mensagem de
   contato, é só clicar em "Responder" para falar com quem escreveu. Se chegar um
   **pagamento em dobro** de um pedido, vem um e-mail com "ATENÇÃO" para devolver o valor
   no Mercado Pago. (Já está ligado no código; sem a chave, ele só não envia.)
4. Quando o pagamento online é aprovado, o **cliente** também recebe um e-mail de confirmação
   (itens, total, entrega e o link do pedido, que abre em qualquer aparelho). Para sair para
   qualquer e-mail, o `NOTIFY_FROM` precisa ser de um domínio verificado no Resend (o mesmo
   usado nos recibos dos padrinhos). Se não sair, o e-mail da APHAM avisa: "NÃO saiu para…
   avise o cliente pelo WhatsApp".

---

## 4) Instagram automático (novidades)

1. O Instagram da APHAM precisa ser **conta Comercial/Criador** vinculada a uma
   **Página do Facebook**.
2. Em **developers.facebook.com**, crie um app e gere um **token de acesso de longa
   duração** e o **ID da conta** do Instagram. (Eu te guio nesse passo, que é o mais
   burocrático.)
3. No Vercel, adicione (secretas): `INSTAGRAM_TOKEN` e `INSTAGRAM_USER_ID`.
4. Faça um **redeploy**. A seção de Novidades já busca os posts por `/api/instagram`;
   sem as variáveis (ou se o Instagram não responder), mostra as novidades do painel.

---

## Resumo das variáveis de ambiente (no Vercel)

| Variável | Tipo | Onde conseguir |
|---|---|---|
| `VITE_SUPABASE_URL` | pública | Supabase → Settings → API |
| `VITE_SUPABASE_ANON_KEY` | pública | Supabase → Settings → API |
| `SUPABASE_URL` | pública | opcional (sem ela, o servidor usa a `VITE_`) |
| `SUPABASE_ANON_KEY` | pública | opcional (sem ela, o servidor usa a `VITE_`) |
| `RESEND_API_KEY` | **secreta** | Resend → API Keys |
| `NOTIFY_EMAIL` | config | e-mail da APHAM |
| `NOTIFY_FROM` | config | remetente |
| `VITE_MP_PUBLIC_KEY` | pública | Mercado Pago → Credenciais |
| `MP_ACCESS_TOKEN` | **secreta** | Mercado Pago → Credenciais |
| `MP_WEBHOOK_SECRET` | **secreta** | Mercado Pago → Webhooks |
| `SUPABASE_SERVICE_ROLE_KEY` | **secreta** | Supabase → Settings → API (service_role) |
| `MELHOR_ENVIO_TOKEN` | **secreta** | Melhor Envio → integrações (token de acesso) |
| `MELHOR_ENVIO_SANDBOX` | config | só para testes: `true` (apague em produção) |
| `INSTAGRAM_TOKEN` | **secreta** | Meta for Developers |
| `INSTAGRAM_USER_ID` | config | Meta for Developers |

Depois de configurar, basta um **redeploy** no Vercel para valer.
