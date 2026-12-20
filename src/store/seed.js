// ============================================================================
//  DADOS INICIAIS DA LOJA (seed)
//  Usados na primeira vez que a loja abre. Depois, tudo é gerenciado pelo
//  painel admin e salvo no navegador (localStorage). Produtos de exemplo —
//  troque por produtos reais e adicione fotos pelo /admin.
// ============================================================================

export const categoriasSeed = [
  { id: 'camisas', nome: 'Camisas', icone: 'Shirt' },
  { id: 'shorts', nome: 'Shorts', icone: 'Dumbbell' },
  { id: 'bolas', nome: 'Bolas', icone: 'Volleyball' },
  { id: 'acessorios', nome: 'Acessórios', icone: 'Backpack' },
  { id: 'uniformes', nome: 'Uniformes', icone: 'Users' },
]

const tamanhosRoupa = ['PP', 'P', 'M', 'G', 'GG']

export const produtosSeed = [
  {
    id: 'camisa-oficial-jogo',
    nome: 'Camisa Oficial APHAM — Jogo',
    categoria: 'camisas',
    preco: 89.9,
    precoPromo: null,
    descricao: 'Camisa oficial de jogo da APHAM, tecido dry leve e respirável, com o escudo da associação.',
    tamanhos: tamanhosRoupa,
    cores: ['Azul', 'Branco'],
    estoque: 20,
    destaque: true,
    ativo: true,
    imagens: [],
  },
  {
    id: 'camisa-treino',
    nome: 'Camisa de Treino',
    categoria: 'camisas',
    preco: 69.9,
    precoPromo: 59.9,
    descricao: 'Camisa de treino confortável para o dia a dia nas quadras.',
    tamanhos: tamanhosRoupa,
    cores: ['Azul', 'Cinza'],
    estoque: 30,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'camiseta-torcedor',
    nome: 'Camiseta Torcedor "Handebol Conquista"',
    categoria: 'camisas',
    preco: 49.9,
    precoPromo: null,
    descricao: 'Vista a camisa do handebol do Marajó com a camiseta do torcedor.',
    tamanhos: tamanhosRoupa,
    cores: ['Branco', 'Azul-marinho'],
    estoque: 40,
    destaque: true,
    ativo: true,
    imagens: [],
  },
  {
    id: 'short-jogo',
    nome: 'Short de Jogo',
    categoria: 'shorts',
    preco: 59.9,
    precoPromo: null,
    descricao: 'Short oficial de jogo, leve e resistente.',
    tamanhos: tamanhosRoupa,
    cores: ['Azul-marinho'],
    estoque: 25,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'short-treino',
    nome: 'Short de Treino',
    categoria: 'shorts',
    preco: 44.9,
    precoPromo: null,
    descricao: 'Short de treino confortável para os treinos da semana.',
    tamanhos: tamanhosRoupa,
    cores: ['Preto', 'Azul'],
    estoque: 25,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'bola-h1l',
    nome: 'Bola de Handebol H1L (Infantil)',
    categoria: 'bolas',
    preco: 79.9,
    precoPromo: null,
    descricao: 'Bola de handebol tamanho H1L, ideal para as categorias de base.',
    tamanhos: [],
    cores: [],
    estoque: 15,
    destaque: true,
    ativo: true,
    imagens: [],
  },
  {
    id: 'bola-h2l',
    nome: 'Bola de Handebol H2L (Feminina)',
    categoria: 'bolas',
    preco: 99.9,
    precoPromo: 89.9,
    descricao: 'Bola de handebol tamanho H2L, oficial da categoria feminina.',
    tamanhos: [],
    cores: [],
    estoque: 15,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'bola-h3l',
    nome: 'Bola de Handebol H3L (Masculina)',
    categoria: 'bolas',
    preco: 109.9,
    precoPromo: null,
    descricao: 'Bola de handebol tamanho H3L, oficial da categoria masculina.',
    tamanhos: [],
    cores: [],
    estoque: 12,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'meiao',
    nome: 'Meião APHAM',
    categoria: 'acessorios',
    preco: 24.9,
    precoPromo: null,
    descricao: 'Meião oficial nas cores da APHAM.',
    tamanhos: ['Único'],
    cores: ['Azul', 'Branco'],
    estoque: 50,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'resina',
    nome: 'Resina para Handebol',
    categoria: 'acessorios',
    preco: 34.9,
    precoPromo: null,
    descricao: 'Resina de aderência para handebol — essencial em quadra.',
    tamanhos: [],
    cores: [],
    estoque: 20,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'squeeze',
    nome: 'Squeeze APHAM 750ml',
    categoria: 'acessorios',
    preco: 29.9,
    precoPromo: null,
    descricao: 'Garrafa squeeze de 750ml com a marca da APHAM.',
    tamanhos: [],
    cores: ['Azul', 'Transparente'],
    estoque: 35,
    destaque: false,
    ativo: true,
    imagens: [],
  },
  {
    id: 'kit-uniforme',
    nome: 'Kit Uniforme Completo',
    categoria: 'uniformes',
    preco: 149.9,
    precoPromo: 129.9,
    descricao: 'Kit completo: camisa de jogo + short + meião. Monte do seu jeito.',
    tamanhos: tamanhosRoupa,
    cores: ['Azul/Branco'],
    estoque: 10,
    destaque: true,
    ativo: true,
    imagens: [],
  },
]

export const settingsSeed = {
  nomeLoja: 'Loja APHAM',
  descricao: 'Produtos oficiais do handebol do Marajó. Vista a camisa e ajude o projeto.',
  whatsapp: '5591991789031',
  email: 'apham.cvmf@gmail.com',
  pixChave: '',
  pixNome: 'APHAM Handebol do Marajo',
  pixCidade: 'BREVES',
  entregaInfo: 'Combinamos a entrega ou a retirada pelo WhatsApp após o pedido.',
  entregaTaxa: 0,
  entregaGratisAcima: null,
  lojaAtiva: true,
  // Transmissão ao vivo (o admin cola o link do YouTube da transmissão)
  aoVivoAtivo: false,
  aoVivoTitulo: 'APHAM ao vivo',
  aoVivoUrl: '',
}

export const cuponsSeed = [
  { id: 'cup-exemplo', codigo: 'EXEMPLO10', tipo: 'percent', valor: 10, minimo: 0, ativo: true }, // só no modo sem banco
]

// Novidades/stories começam a partir do conteúdo que já existe no site.
// Adiciona um id estável a cada item (necessário para edição no admin).
import { stories as _storiesBase, novidades as _novidadesBase, lives as _livesBase } from '../data/content'

export const storiesSeed = _storiesBase.map((s, i) => ({ id: `story-${i + 1}`, ...s }))
export const novidadesSeed = _novidadesBase.map((n, i) => ({ id: `nov-${i + 1}`, ordem: i, ...n }))
// Lives já têm id (o id do vídeo do YouTube), então são usadas direto como seed.
export const livesSeed = _livesBase.map((l) => ({ ...l }))
