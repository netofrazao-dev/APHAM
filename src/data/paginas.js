// ============================================================================
//  Páginas do site: título (aba do navegador e prévia de link), descrição e
//  foto da prévia no WhatsApp, Facebook e Instagram.
//  Esses aplicativos não rodam o JavaScript do site: leem só o HTML. Por isso o
//  build gera um HTML por página com estes dados (scripts/paginas.mjs), e o
//  vercel.json entrega cada um no endereço certo.
//
//  Página nova: acrescente aqui e rode `npm run paginas` (gera a imagem da
//  prévia em public/og e atualiza o vercel.json). O build avisa se faltar.
//
//  Campos:
//    caminho   endereço exato (ex.: '/apadrinhe')
//    prefixo   rotas com parâmetro (ex.: '/loja/produto/'): título da aba e,
//              com `grupo: true`, um HTML único para todas (sem endereço oficial)
//    titulo    título da aba e da prévia
//    descricao texto da prévia e do Google
//    foto      foto de fundo da imagem da prévia (em public/)
//    chamada   frase grande na imagem da prévia (padrão: o título sem "· APHAM")
//    destaque  parte da chamada em amarelo
//    layout    'foto' (foto de fundo), 'peca' (arte inteira ao lado do texto)
//              ou 'pura' (a própria arte, sem texto)
//    usa       usa a imagem da prévia de outra página (caminho dela)
//    privada   página pessoal ou do painel: não entra no Google (noindex)
//    mesmaQue  endereço antigo que só leva a outra página (usa a prévia dela)
// ============================================================================

export const SITE_URL = 'https://www.handebolmarajo.org'
export const TITULO_BASE = 'APHAM · Associação de Praticantes de Handebol do Marajó'

export const PAGINAS = [
  {
    caminho: '/',
    titulo: TITULO_BASE,
    tituloPrevia: 'APHAM · Muito mais que handebol',
    descricao: 'Desde 2009, em Breves/PA, promovemos o esporte, a inclusão social e a formação da juventude marajoara.',
    foto: '/midia/eventos/campeoes-trofeu.jpg',
    chamada: 'Muito mais que handebol',
    destaque: 'handebol',
  },

  // Campanha
  {
    caminho: '/apadrinhe',
    titulo: 'Apadrinhe o Kit do Aluno Atleta · APHAM',
    descricao: 'Com uma doação por mês, você garante o kit de um aluno atleta da APHAM, no Marajó. Acompanhe quantos kits já têm padrinho.',
    foto: '/midia/eventos/equipe-medalhas.jpg',
    chamada: 'Apadrinhe o Kit do Aluno Atleta!',
    destaque: 'Kit do Aluno Atleta!',
  },
  {
    caminho: '/doe',
    titulo: 'Doe · Seja um colaborador da APHAM',
    descricao: 'Com uma doação mensal, você muda a trajetória de uma criança ou de um jovem do Marajó que pratica esporte na APHAM.',
    foto: '/midia/eventos/ginasio-melgaco.jpg',
    chamada: 'Seja um colaborador da APHAM!',
    destaque: 'da APHAM!',
  },
  {
    caminho: '/parceiros',
    titulo: 'Parceiros do Projeto · APHAM',
    descricao: 'Sua empresa, doando R$ 1,65 por dia, ajuda a formar atletas e cidadãos no Marajó.',
    foto: '/midia/eventos/campeoes-trofeu.jpg',
    chamada: 'Sua empresa parceira do Projeto',
    destaque: 'parceira do Projeto',
  },
  { caminho: '/apoie', mesmaQue: '/doe' },
  {
    caminho: '/incentivo',
    titulo: 'Lei de Incentivo ao Esporte · APHAM',
    descricao: 'Apoie a Escola de Esportes da APHAM com parte do seu Imposto de Renda, sem custo extra para você.',
    foto: '/midia/projetos/escola-esportes-foto.jpg',
    chamada: 'Doe pela Lei de Incentivo ao Esporte',
    destaque: 'Lei de Incentivo',
  },
  {
    caminho: '/incentivo/pessoa-fisica',
    titulo: 'Doe pelo Imposto de Renda · Lei de Incentivo · APHAM',
    descricao: 'Seu Imposto de Renda pode levar mais jovens do Marajó para o esporte: destine parte do imposto à Escola de Esportes, sem pagar nada a mais.',
    foto: '/midia/projetos/escola-esportes-foto.jpg',
    chamada: 'Doe pelo Imposto de Renda',
    destaque: 'Imposto de Renda',
  },
  {
    caminho: '/incentivo/pessoa-juridica',
    titulo: 'Doe pela sua empresa · Lei de Incentivo · APHAM',
    descricao: 'Empresas do Lucro Real podem destinar até 2% do IRPJ devido à Escola de Esportes e associar a marca a um projeto social do Marajó.',
    foto: '/midia/projetos/escola-esportes-foto.jpg',
    chamada: 'Doe pela sua empresa',
    destaque: 'sua empresa',
  },

  // Institucional
  {
    caminho: '/quem-somos',
    titulo: 'Quem somos · APHAM',
    descricao: 'A história, a missão e os valores da Associação de Praticantes de Handebol do Marajó, que desde 2009 forma atletas e cidadãos em Breves/PA.',
    foto: '/midia/eventos/coletiva-apham.jpg',
  },
  {
    caminho: '/projetos',
    titulo: 'Projetos · APHAM',
    descricao: 'Conheça os projetos que levam o handebol, a educação e a inclusão às comunidades do Marajó: Semear Hand e Escola de Esportes.',
    foto: '/midia/projetos/semear-hand-foto.jpg',
    chamada: 'Projetos que transformam pelo esporte',
    destaque: 'pelo esporte',
  },
  {
    caminho: '/participar',
    titulo: 'Participar · APHAM',
    descricao: 'Horários de treino, como se inscrever e tudo o que você precisa para começar a jogar handebol na APHAM, em Breves/PA.',
    foto: '/midia/eventos/equipe-masculina.jpg',
    chamada: 'Venha jogar handebol na APHAM',
    destaque: 'handebol',
  },
  {
    caminho: '/equipes',
    titulo: 'Equipes · APHAM',
    descricao: 'Atletas, técnicos e voluntários que vestem a camisa do handebol do Marajó.',
    foto: '/midia/eventos/equipe-feminina.jpg',
    chamada: 'Quem faz a APHAM acontecer',
    destaque: 'APHAM',
  },
  {
    caminho: '/competicoes',
    titulo: 'Competições · APHAM',
    descricao: 'Campeonatos, oficinas e ações sociais que marcaram a trajetória do handebol marajoara, como a Taça das Fronteiras Amazônicas.',
    foto: '/midia/eventos/tfa-montabo-apham.jpg',
    chamada: 'Competições da APHAM',
    destaque: 'APHAM',
  },
  {
    caminho: '/galeria',
    titulo: 'Galeria · APHAM',
    descricao: 'Fotos e vídeos da APHAM: a nossa história registrada.',
    foto: '/midia/eventos/colonia-aquatica.jpg',
    chamada: 'A APHAM em imagens e vídeos',
    destaque: 'imagens e vídeos',
  },
  {
    caminho: '/contato',
    titulo: 'Fale Conosco · APHAM',
    descricao: 'Tire dúvidas, proponha parcerias ou venha treinar: fale com a APHAM pelo WhatsApp, e-mail ou redes sociais.',
    foto: '/midia/eventos/equipe-feminina.jpg',
    chamada: 'Fale com a APHAM',
    destaque: 'APHAM',
  },
  {
    caminho: '/reconhecimentos',
    titulo: 'Prêmios e Certificações · APHAM',
    descricao: 'Prêmios, certificações e respaldo oficial que atestam a seriedade do trabalho da APHAM.',
    foto: '/midia/marca/trofeu.jpg',
    layout: 'peca',
  },
  {
    caminho: '/cooperativa',
    titulo: 'Cooperativa Social · APHAM',
    descricao: 'COOPTE*SE: Cooperativa de Tecnologia Social e Empreendedorismo da APHAM. Para além do jogo!',
    foto: '/midia/folders/cooperativa-capa.jpg',
    layout: 'peca',
  },
  {
    caminho: '/documentario',
    titulo: 'Documentário · APHAM',
    descricao: 'Handebol – Marajó – Pará: sonhos, trajetórias e memórias em 10 anos de história da APHAM.',
    foto: '/midia/documentos/capa-documentario.jpg',
    layout: 'peca',
  },
  {
    caminho: '/lives',
    titulo: 'Lives · APHAM',
    descricao: 'Reveja os jogos transmitidos pela APHAM no YouTube: a Taça das Fronteiras Amazônicas (TFA) e a Copa Handebol, direto do Marajó.',
    foto: '/midia/eventos/tfa-montabo.jpg',
    chamada: 'Lives da APHAM',
    destaque: 'APHAM',
  },
  {
    caminho: '/marajo-solidario',
    titulo: 'Marajó Solidário · APHAM',
    descricao: 'A maior ação de distribuição de alimentos do Marajó durante a pandemia de COVID-19, organizada pela APHAM.',
    foto: '/midia/marajo-solidario/fotos/entrega-faixa.jpg',
  },
  {
    caminho: '/posts-anteriores',
    titulo: 'Mais Antigas · APHAM',
    descricao: 'Reveja os momentos que a APHAM já publicou.',
    usa: '/',
  },
  {
    caminho: '/privacidade',
    titulo: 'Privacidade e Termos · APHAM',
    descricao: 'Como a APHAM trata os seus dados no site, na loja e nas doações.',
    usa: '/',
  },

  // Loja
  {
    caminho: '/loja',
    titulo: 'Loja APHAM · Produtos oficiais do handebol',
    descricao: 'Produtos oficiais e personalizáveis da APHAM, com envio para todo o Brasil. Cada compra fortalece os projetos sociais da associação.',
    foto: '/midia/loja/capa-loja.jpg',
    layout: 'pura',
  },
  {
    caminho: '/loja/trocas',
    titulo: 'Trocas, devoluções e entregas · Loja APHAM',
    descricao: 'Como funcionam as trocas, as devoluções e as entregas da Loja APHAM.',
    usa: '/loja',
  },
  {
    caminho: '/vender',
    titulo: 'Venda na loja da APHAM',
    descricao: 'Tenha a sua lojinha dentro da loja oficial da associação e alcance quem apoia o handebol do Marajó.',
    usa: '/loja',
  },
  {
    prefixo: '/loja/produto/',
    grupo: true,
    titulo: 'Produto · Loja APHAM',
    tituloPrevia: 'Loja APHAM · Produtos oficiais do handebol',
    descricao: 'Produtos oficiais e personalizáveis da APHAM, com envio para todo o Brasil. Cada compra fortalece os projetos sociais da associação.',
    usa: '/loja',
  },
  {
    prefixo: '/loja/lojas/',
    grupo: true,
    titulo: 'Loja parceira · Loja APHAM',
    tituloPrevia: 'Loja parceira · Loja APHAM',
    descricao: 'Produtos de lojas parceiras dentro da loja oficial da APHAM. Cada compra fortalece os projetos sociais da associação.',
    usa: '/loja',
  },

  // Rotas com parâmetro (o título da página certa vem da própria página)
  { prefixo: '/projetos/', titulo: 'Projeto · APHAM' },
  {
    prefixo: '/equipes/',
    grupo: true, // times novos cadastrados no painel
    titulo: 'Equipe · APHAM',
    tituloPrevia: 'Equipes · APHAM',
    descricao: 'Atletas, técnicos e voluntários que vestem a camisa do handebol do Marajó.',
    usa: '/equipes',
  },
  { prefixo: '/galeria/', titulo: 'Álbum · Galeria · APHAM' },
  { prefixo: '/reconhecimentos/', titulo: 'Reconhecimento · APHAM' },
  {
    prefixo: '/novidades/',
    grupo: true,
    titulo: 'Novidades · APHAM',
    tituloPrevia: 'Novidades da APHAM',
    descricao: 'Notícias, jogos e ações da APHAM, a Associação de Praticantes de Handebol do Marajó.',
    usa: '/',
  },

  // Pessoais e do painel: fora do Google
  { caminho: '/doe/minha-doacao', titulo: 'Meu apadrinhamento · APHAM', privada: true },
  { caminho: '/recibo', titulo: 'Verificar recibo · APHAM', descricao: 'Confira se um recibo de doação foi emitido pela APHAM.', privada: true },
  { caminho: '/carrinho', titulo: 'Carrinho · Loja APHAM', privada: true },
  { caminho: '/checkout', titulo: 'Finalizar pedido · Loja APHAM', privada: true },
  { caminho: '/pedido', titulo: 'Acompanhar pedido · APHAM', privada: true },
  { prefixo: '/pedido/', titulo: 'Acompanhar pedido · APHAM', privada: true },
  { prefixo: '/admin/', titulo: 'Painel · APHAM', privada: true },
  { prefixo: '/lojista/', titulo: 'Área do lojista · APHAM', privada: true },
]

const exatas = new Map(PAGINAS.filter((p) => p.caminho).map((p) => [p.caminho, p]))
const prefixos = PAGINAS.filter((p) => p.prefixo).sort((a, b) => b.prefixo.length - a.prefixo.length)

// Dados da página de um endereço (o mais específico), ou null.
export function paginaDe(pathname) {
  const limpo = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  let p = exatas.get(limpo)
  if (p?.mesmaQue) p = exatas.get(p.mesmaQue)
  if (p) return p
  // '/admin' também é da área '/admin/'
  return prefixos.find((x) => (limpo + '/').startsWith(x.prefixo)) || null
}

export const tituloDe = (pathname) => paginaDe(pathname)?.titulo || TITULO_BASE
