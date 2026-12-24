# Site + Loja da APHAM

Site institucional, **campanha de doações** e **loja oficial** da **APHAM — Associação de
Praticantes de Handebol do Marajó** (Breves/PA): www.handebolmarajo.org

Feito com **React 18 + Vite 5 + Tailwind 3 + React Router 6**. Banco de dados e login no
**Supabase**; funções de servidor e hospedagem na **Vercel**; pagamentos pelo **Mercado Pago**;
frete pelo **Melhor Envio**; e-mails pelo **Resend**. Como ligar cada serviço: [`DEPLOY.md`](DEPLOY.md).

Cores da marca: **azul marinho** + **azul ciano** (da logo da APHAM).

---

## Como rodar

Pré-requisitos: [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm run dev      # desenvolvimento (http://localhost:5173)
npm run build    # versão final (pasta dist), com as prévias de link e o sitemap
npm run preview  # pré-visualiza a versão final
npm run fotos    # depois de pôr fotos novas em public/midia: gera as versões menores
npm run paginas  # depois de mudar src/data/paginas.js (ou criar álbum/time/rota): imagens das prévias e vercel.json
```

Para o site falar com o banco, crie um arquivo `.env.local` com `VITE_SUPABASE_URL` e
`VITE_SUPABASE_ANON_KEY` (chaves públicas; ver `DEPLOY.md`, seção 2). Sem elas, o site abre
com o conteúdo fixo do código, mas o painel e a loja não gravam nada.

---

## Páginas

- `/` e páginas institucionais — quem somos, projetos, equipes, competições, galeria,
  reconhecimentos, lives, cooperativa, documentário, Marajó Solidário, contato.
- **Campanha:** `/apadrinhe` (padrinho mensal do Kit do Aluno Atleta), `/doe` (doação avulsa),
  `/parceiros` (empresas), `/incentivo` (Lei de Incentivo ao Esporte, pessoa física e jurídica).
  O padrinho acompanha a própria doação em `/doe/minha-doacao`; qualquer pessoa confere um
  recibo em `/recibo`.
- **Loja:** `/loja`, `/loja/produto/:id`, `/loja/trocas`, `/carrinho`, `/checkout`,
  `/pedido/:numero` (acompanhar o pedido) e `/loja/lojas/:slug` (lojas parceiras).
- **Lojas parceiras:** cadastro em `/vender`; o lojista cuida da loja em `/lojista`.
- `/admin` — **painel administrativo** (login com e-mail e senha do Supabase; só quem está na
  lista de admins entra).

## Painel administrativo (`/admin`)

Sem mexer em código: produtos (fotos, variações, estoque, peso e medidas), categorias, cupons,
pedidos (etapas, WhatsApp do cliente, etiqueta de envio), mensagens, novidades e stories, lives,
equipes, eventos, lojas parceiras e repasses, padrinhos e doações (contador de kits, recibos,
relatórios) e configurações (loja, Pix da loja, frete, comissão, **backup completo** do banco).

➡️ Faça o **backup** de vez em quando em **Configurações → Baixar backup completo** (o plano
grátis do Supabase não guarda cópias para baixar).

---

## Onde editar (resumo)

| O quê | Onde |
|---|---|
| Textos e conteúdo do site institucional | `src/data/content.js` |
| Páginas feitas de folders (Marajó Solidário, Documentário, Cooperativa, cada prêmio e projeto) | `src/data/folders.js` (visual em `src/components/FolderPage.jsx`) |
| **Chave Pix das doações** (um lugar só) | `src/data/contaDoacoes.js` |
| Título, descrição e imagem de cada página (aba do navegador, Google e prévia no WhatsApp) | `src/data/paginas.js` → depois `npm run paginas` |
| Produtos, novidades, configurações da loja | pelo **/admin** (dados iniciais em `src/store/seed.js`) |
| Cores | `tailwind.config.js` |
| Banco de dados (tabelas e permissões) | `supabase/*.sql` — ordem em `DEPLOY.md` |
| Funções de servidor (pedido, pagamento, doações, frete, e-mails, lembretes) | `api/` |

Fotos novas em `public/midia`: rode `npm run fotos` (versões menores para o celular) e, se forem
grandes demais, `node scripts/optimize-images.mjs`.

Se o `npm run paginas` não for rodado depois de criar um álbum, time ou rota nova, o build
avisa e a página nova fica com a prévia geral do site até alguém rodar (o site funciona normal).
