import { useState } from 'react'
import { Plus, Pencil, Trash2, Star, X, Upload, Image as ImageIcon, CreditCard } from 'lucide-react'
import { useStore, slugify, novoId } from '../../store/StoreContext'
import { formatBRL, precoFinal } from '../../store/format'
import { chaveVariacao, tipoExtra, arred } from '../../store/lojas'
import { useSalvarConferindo, AvisoSalvo } from './SalvarConferindo'
import { prepararFoto } from '../../store/images'
import ProductImage from '../../components/store/ProductImage'
import { PageTitle, Card, Field, inputCls, btnAccent, btnGhost, btnPrimary, btnDanger } from './ui'

const vazio = () => ({
  id: '',
  nome: '',
  categoria: '',
  preco: '',
  precoPromo: '',
  descricao: '',
  tamanhosStr: '',
  coresStr: '',
  modelosStr: '',
  extrasForm: [], // grupos livres: [{ nome, opcoesStr }]
  fotoDe: {},
  estoque: 0,
  destaque: false,
  ativo: true,
  imagens: [],
  peso: '',
  altura: '',
  largura: '',
  comprimento: '',
})

// Peso (kg) e medidas da embalagem (cm) para o frete; vazio = embalagem padrão.
const MEDIDAS_ENVIO = [
  ['peso', 'Peso (kg)', '0.3', '0.01'],
  ['altura', 'Altura (cm)', '4', '1'],
  ['largura', 'Largura (cm)', '20', '1'],
  ['comprimento', 'Comprimento (cm)', '30', '1'],
]
const numeroOuNulo = (v) => (v === '' || v == null || !(Number(v) > 0) ? null : Number(v))

// Sem `loja`: painel da APHAM (todos os produtos, com filtro por loja).
// Com `loja`: área do lojista (só os produtos dele, preço = valor que ele recebe).
export default function ProductsAdmin({ loja = null }) {
  const { produtos: todos, categorias, saveProduto, deleteProduto, lojas, comissao, fatorCartao, descontoPix, usuario } = useStore()
  // O lojista só pode enviar fotos para a pasta dele no Storage (supabase/fotos-storage.sql).
  const pastaFotos = loja ? `lojas/${usuario?.id || 'sem-login'}` : 'painel'
  const [filtroLoja, setFiltroLoja] = useState('todas')
  const nomeLoja = (id) => lojas.find((l) => l.id === id)?.nome || 'Loja parceira'
  const produtos = loja
    ? todos.filter((p) => p.lojaId === loja.id)
    : todos.filter((p) => filtroLoja === 'todas' || (filtroLoja === 'apham' ? !p.lojaId : p.lojaId === filtroLoja))
  const [form, setForm] = useState(null) // objeto em edição ou null
  const [original, setOriginal] = useState(null) // o produto como estava ao abrir o formulário
  const [enviando, setEnviando] = useState(false)

  const abrirNovo = () => {
    setOriginal(null)
    setForm(vazio())
  }
  const abrirEdicao = (p) => {
    setOriginal(p)
    setForm({
      ...p,
      precoPromo: p.precoPromo ?? '',
      tamanhosStr: (p.tamanhos || []).join(', '),
      coresStr: (p.cores || []).join(', '),
      modelosStr: (p.modelos || []).join(', '),
      extrasForm: (p.variacoes || []).map((g) => ({ nome: g.nome, opcoesStr: (g.opcoes || []).join(', ') })),
      fotoDe: p.fotoDe || {},
      ...Object.fromEntries(MEDIDAS_ENVIO.map(([k]) => [k, p[k] ?? ''])),
    })
  }

  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }))

  const addImagens = async (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length) return
    setEnviando(true)
    try {
      const urls = []
      for (const f of files) urls.push(await prepararFoto(f, 900, 0.75, pastaFotos))
      setForm((f) => ({ ...f, imagens: [...(f.imagens || []), ...urls] }))
    } catch {
      alert('Não consegui processar uma das imagens. Tente outra.')
    } finally {
      setEnviando(false)
    }
  }
  // Ao remover uma foto, as variações ligadas a ela ficam sem foto e as das
  // fotos seguintes acompanham a nova posição.
  const removerImagem = (i) =>
    setForm((f) => ({
      ...f,
      imagens: f.imagens.filter((_, idx) => idx !== i),
      fotoDe: Object.fromEntries(
        Object.entries(f.fotoDe || {})
          .filter(([, idx]) => idx !== i)
          .map(([k, idx]) => [k, idx > i ? idx - 1 : idx])
      ),
    }))
  const lista = (str) => (str || '').split(',').map((s) => s.trim()).filter(Boolean)
  const ligarFoto = (chave, idx) =>
    setForm((f) => {
      const fotoDe = { ...(f.fotoDe || {}) }
      if (fotoDe[chave] === idx || idx == null) delete fotoDe[chave]
      else fotoDe[chave] = idx
      return { ...f, fotoDe }
    })
  // Grupos livres (ex.: Adesivo), sem os vazios.
  const gruposExtras = (form?.extrasForm || [])
    .map((g) => ({ nome: g.nome.trim(), opcoes: lista(g.opcoesStr) }))
    .filter((g) => g.nome && g.opcoes.length)
  const variacoesComFoto = form
    ? [
        ...lista(form.coresStr).map((v) => ['cor', v]),
        ...lista(form.modelosStr).map((v) => ['modelo', v]),
        ...gruposExtras.flatMap((g) => g.opcoes.map((v) => [tipoExtra(g.nome), v])),
      ]
    : []
  const rotuloTipo = (tipo) => (tipo === 'cor' ? 'Cor' : tipo === 'modelo' ? 'Modelo' : tipo.slice(2))
  const setGrupo = (i, campo, valor) =>
    setForm((f) => ({ ...f, extrasForm: f.extrasForm.map((g, k) => (k === i ? { ...g, [campo]: valor } : g)) }))

  const salvar = async (e) => {
    e.preventDefault()
    const id = form.id || `${slugify(form.nome) || 'produto'}-${novoId().slice(-4)}`
    const produto = {
      id,
      nome: form.nome.trim(),
      categoria: form.categoria || (categorias[0]?.id ?? ''),
      preco: Number(form.preco) || 0,
      precoPromo: form.precoPromo === '' || form.precoPromo == null ? null : Number(form.precoPromo),
      descricao: form.descricao.trim(),
      tamanhos: lista(form.tamanhosStr),
      cores: lista(form.coresStr),
      modelos: lista(form.modelosStr),
      variacoes: gruposExtras,
      // Só as ligações de variações que ainda existem.
      fotoDe: Object.fromEntries(
        Object.entries(form.fotoDe || {}).filter(([k]) =>
          variacoesComFoto.some(([t, v]) => chaveVariacao(t, v) === k)
        )
      ),
      estoque: Number(form.estoque) || 0,
      destaque: !!form.destaque,
      ativo: !!form.ativo,
      imagens: form.imagens || [],
      ...Object.fromEntries(MEDIDAS_ENVIO.map(([k]) => [k, numeroOuNulo(form[k])])),
      ...(loja ? { lojaId: loja.id } : form.lojaId ? { lojaId: form.lojaId } : {}),
    }
    // Só o que mudou no formulário vai para o banco (o estoque baixado por uma
    // venda enquanto o formulário estava aberto continua certo).
    const ok = await saveProduto(produto, original)
    if (ok === false) return alert('Não foi possível salvar o produto. Verifique a conexão (e se o login não expirou) e tente de novo.')
    setForm(null)
  }

  const excluir = (p) => {
    if (window.confirm(`Excluir "${p.nome}"? Esta ação não pode ser desfeita.`)) deleteProduto(p.id)
  }

  const nomeCategoria = (id) => categorias.find((c) => c.id === id)?.nome || '—'

  return (
    <div>
      <PageTitle title={loja ? 'Meus produtos' : 'Produtos'} subtitle={`${produtos.length} produtos cadastrados`}>
        <div className="flex flex-wrap items-center gap-2">
          {!loja && lojas.length > 0 && (
            <select value={filtroLoja} onChange={(e) => setFiltroLoja(e.target.value)} className={`${inputCls} w-auto py-2`}>
              <option value="todas">Todas as lojas</option>
              <option value="apham">Só da APHAM</option>
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>{l.nome}</option>
              ))}
            </select>
          )}
          <button type="button" onClick={abrirNovo} className={btnAccent}>
            <Plus className="h-4 w-4" />
            Novo produto
          </button>
        </div>
      </PageTitle>
      {loja && (
        <Card className="mb-4 border-cyan-200 bg-cyan-50 text-sm text-cyan-900">
          Cadastre o preço que <strong>você quer receber</strong>. Na loja, o produto aparece com esse valor + {comissao}% da APHAM.
        </Card>
      )}

      {!loja && <PrecoCartao fator={fatorCartao} pctPix={descontoPix} />}

      {produtos.length === 0 ? (
        <Card className="text-sm text-navy-500">Nenhum produto. Clique em "Novo produto".</Card>
      ) : (
        <div className="space-y-3">
          {produtos.map((p) => (
            <Card key={p.id} className="flex items-center gap-4 p-3">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg">
                <ProductImage produto={p} className="h-full w-full" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-display text-sm font-bold text-navy-900">{p.nome}</h3>
                  {p.destaque && <Star className="h-3.5 w-3.5 fill-cyan-400 text-cyan-400" />}
                  {!loja && p.lojaId && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700">{nomeLoja(p.lojaId)}</span>}
                </div>
                <p className="text-xs text-navy-500">
                  {nomeCategoria(p.categoria)} · Estoque: {p.estoque} ·{' '}
                  {p.ativo === false ? <span className="text-red-500">inativo</span> : 'ativo'}
                </p>
              </div>
              <div className="hidden text-right sm:block">
                <p className="font-display text-sm font-bold text-navy-900">
                  {formatBRL(precoFinal(p))}
                  {fatorCartao !== 1 && !p.lojaId && <span className="ml-1 text-xs font-semibold text-emerald-700">no Pix</span>}
                </p>
                {fatorCartao !== 1 && !p.lojaId && <p className="text-xs text-navy-500">{formatBRL(arred(precoFinal(p) * fatorCartao))} no cartão</p>}
                {p.precoPromo != null && p.precoPromo !== '' && (
                  <p className="text-xs text-navy-400 line-through">{formatBRL(p.preco)}</p>
                )}
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => abrirEdicao(p)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-50" aria-label="Editar">
                  <Pencil className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => excluir(p)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50" aria-label="Excluir">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Formulário (modal) */}
      {form && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-navy-950/60 p-4 backdrop-blur-sm">
          <form onSubmit={salvar} className="my-8 w-full max-w-2xl rounded-2xl bg-paper p-6 shadow-lift">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-navy-900">
                {form.id ? 'Editar produto' : 'Novo produto'}
              </h2>
              <button type="button" onClick={() => setForm(null)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-navy-500 hover:bg-navy-100" aria-label="Fechar">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Nome *">
                  <input required value={form.nome} onChange={(e) => set('nome', e.target.value)} className={inputCls} />
                </Field>
              </div>
              <Field label="Categoria">
                <select value={form.categoria} onChange={(e) => set('categoria', e.target.value)} className={inputCls}>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </Field>
              <Field label="Estoque">
                <input type="number" min="0" value={form.estoque} onChange={(e) => set('estoque', e.target.value)} className={inputCls} />
              </Field>
              <Field
                label={loja || form.lojaId ? 'Preço do lojista (R$) *' : 'Preço (R$) *'}
                hint={
                  (loja || form.lojaId) && Number(form.preco) > 0
                    ? `Na loja: ${formatBRL(Number(form.preco) * (1 + comissao / 100))} (com ${comissao}% da APHAM)`
                    : fatorCartao !== 1 && Number(form.preco) > 0
                      ? `No Pix: ${formatBRL(Number(form.preco))} · no cartão: ${formatBRL(arred(Number(form.preco) * fatorCartao))}`
                      : undefined
                }
              >
                <input type="number" step="0.01" min="0" required value={form.preco} onChange={(e) => set('preco', e.target.value)} className={inputCls} />
              </Field>
              <Field label="Preço promocional (opcional)">
                <input type="number" step="0.01" min="0" value={form.precoPromo} onChange={(e) => set('precoPromo', e.target.value)} className={inputCls} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Descrição">
                  <textarea rows={3} value={form.descricao} onChange={(e) => set('descricao', e.target.value)} className={`${inputCls} resize-none`} />
                </Field>
              </div>
              <Field label="Tamanhos" hint="Separe por vírgula. Ex.: PP, P, M, G, GG">
                <input value={form.tamanhosStr} onChange={(e) => set('tamanhosStr', e.target.value)} className={inputCls} placeholder="PP, P, M, G, GG" />
              </Field>
              <Field label="Cores" hint="Separe por vírgula. Ex.: Azul, Branco">
                <input value={form.coresStr} onChange={(e) => set('coresStr', e.target.value)} className={inputCls} placeholder="Azul, Branco" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Modelos (opcional)" hint="Separe por vírgula. Ex.: Masculina, Feminina, Infantil">
                  <input value={form.modelosStr || ''} onChange={(e) => set('modelosStr', e.target.value)} className={inputCls} placeholder="Masculina, Feminina, Infantil" />
                </Field>
              </div>

              {/* Variações livres (ex.: Adesivo, Estampa, Material) */}
              <div className="sm:col-span-2">
                <span className="mb-1.5 block text-sm font-semibold text-navy-800">Outras variações (opcional)</span>
                <p className="mb-2 text-xs text-navy-400">
                  Crie quantas quiser. Ex.: nome “Adesivo” e opções “Escudo, Nome, Número”. O cliente escolhe uma opção de cada.
                </p>
                <div className="space-y-2">
                  {(form.extrasForm || []).map((g, i) => (
                    <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-navy-100 bg-white p-2 sm:grid-cols-[10rem_1fr_auto]">
                      <input value={g.nome} onChange={(e) => setGrupo(i, 'nome', e.target.value)} className={inputCls} placeholder="Nome (ex.: Adesivo)" aria-label="Nome da variação" />
                      <input value={g.opcoesStr} onChange={(e) => setGrupo(i, 'opcoesStr', e.target.value)} className={inputCls} placeholder="Opções, separadas por vírgula" aria-label="Opções da variação" />
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, extrasForm: f.extrasForm.filter((_, k) => k !== i) }))}
                        className="inline-flex h-11 items-center justify-center rounded-lg border border-red-200 px-3 text-red-600 hover:bg-red-50"
                        aria-label="Remover variação"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, extrasForm: [...(f.extrasForm || []), { nome: '', opcoesStr: '' }] }))}
                  className={`${btnGhost} mt-2`}
                >
                  <Plus className="h-4 w-4" />
                  Adicionar variação
                </button>
              </div>

              {/* Envio */}
              <div className="sm:col-span-2">
                <span className="mb-1.5 block text-sm font-semibold text-navy-800">Envio pelos Correios (opcional)</span>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {MEDIDAS_ENVIO.map(([k, rotulo, exemplo, passo]) => (
                    <label key={k} className="block">
                      <span className="mb-1 block text-xs font-medium text-navy-500">{rotulo}</span>
                      <input type="number" min="0" step={passo} value={form[k] ?? ''} onChange={(e) => set(k, e.target.value)} className={inputCls} placeholder={exemplo} />
                    </label>
                  ))}
                </div>
                <span className="mt-1 block text-xs text-navy-400">
                  Peso de uma unidade já embalada e medidas da embalagem. Em branco, o frete usa a embalagem padrão das Configurações.
                </span>
              </div>

              {/* Imagens */}
              <div className="sm:col-span-2">
                <Field label="Imagens" hint="As imagens são otimizadas automaticamente.">
                  <div className="flex flex-wrap gap-3">
                    {form.imagens?.map((im, i) => (
                      <div key={i} className="relative h-20 w-20 overflow-hidden rounded-lg border border-navy-200">
                        <img src={im} alt="" className="h-full w-full object-cover" />
                        <button type="button" onClick={() => removerImagem(i)} className="absolute right-0.5 top-0.5 inline-flex h-6 w-6 items-center justify-center rounded-md bg-navy-950/70 text-white" aria-label="Remover imagem">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-navy-200 text-navy-400 hover:border-cyan-400 hover:text-cyan-700">
                      {enviando ? <ImageIcon className="h-5 w-5 animate-pulse" /> : <Upload className="h-5 w-5" />}
                      <span className="text-[10px] font-medium">{enviando ? '...' : 'Adicionar'}</span>
                      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => addImagens(e.target.files)} />
                    </label>
                  </div>
                </Field>
              </div>

              {/* Foto de cada cor/modelo */}
              {variacoesComFoto.length > 0 && form.imagens?.length > 0 && (
                <div className="sm:col-span-2">
                  <p className="mb-1 text-sm font-semibold text-navy-800">Foto de cada variação</p>
                  <p className="mb-3 text-xs text-navy-400">
                    Toque na foto de cada opção. No site, quando o cliente escolher a variação, aparece essa foto.
                  </p>
                  <div className="space-y-3">
                    {variacoesComFoto.map(([tipo, valor]) => {
                      const chave = chaveVariacao(tipo, valor)
                      const atual = form.fotoDe?.[chave]
                      return (
                        <div key={chave} className="flex flex-wrap items-center gap-2 rounded-xl border border-navy-100 bg-white p-2">
                          <span className="w-28 shrink-0 text-sm font-medium text-navy-800">
                            <span className="block text-[10px] uppercase tracking-wide text-navy-400">{rotuloTipo(tipo)}</span>
                            {valor}
                          </span>
                          {form.imagens.map((im, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => ligarFoto(chave, i)}
                              aria-label={`Usar a foto ${i + 1} para ${valor}`}
                              aria-pressed={atual === i}
                              className={`h-12 w-12 overflow-hidden rounded-lg border-2 ${atual === i ? 'border-cyan-500 ring-2 ring-cyan-200' : 'border-navy-100 opacity-70 hover:opacity-100'}`}
                            >
                              <img src={im} alt="" className="h-full w-full object-cover" />
                            </button>
                          ))}
                          {atual == null && <span className="text-xs text-navy-400">sem foto própria</span>}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {!loja && (
                <label className="flex items-center gap-2 text-sm font-medium text-navy-800">
                  <input type="checkbox" checked={form.destaque} onChange={(e) => set('destaque', e.target.checked)} className="h-4 w-4 rounded border-navy-300 text-cyan-500" />
                  Produto em destaque
                </label>
              )}
              <label className="flex items-center gap-2 text-sm font-medium text-navy-800">
                <input type="checkbox" checked={form.ativo} onChange={(e) => set('ativo', e.target.checked)} className="h-4 w-4 rounded border-navy-300 text-cyan-500" />
                Ativo (visível na loja)
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setForm(null)} className={btnGhost}>Cancelar</button>
              <button type="submit" className={btnPrimary}>Salvar produto</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

// Chave "preço cadastrado = preço no Pix": o preço de cada produto da APHAM vira o do
// Pix e o cartão sobe sozinho, para que o desconto do Pix volte exatamente a esse
// preço (com 17%: cartão = preço ÷ 0,83). Assim não é preciso mudar preço nenhum.
function PrecoCartao({ fator, pctPix }) {
  const { settings } = useStore()
  const [estado, salvar] = useSalvarConferindo()
  const ligado = fator !== 1
  const [pct, setPct] = useState(String(pctPix || 17))
  const pctN = Math.min(50, Math.max(1, Number(pct) || 17))
  const exemplo = 50
  const cartao = arred(exemplo / (1 - pctN / 100))
  const alternar = () => salvar(ligado ? { pixNoPreco: false } : { pixNoPreco: true, descontoPix: pctN })
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-start gap-4">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
          <CreditCard className="h-5 w-5" />
        </span>
        <div className="min-w-[14rem] flex-1">
          <h2 className="font-display font-bold text-navy-900">Preço cadastrado = preço no Pix</h2>
          <p className="mt-1 text-sm text-navy-600">
            {ligado ? (
              <>
                <strong className="text-emerald-700">Ligado.</strong> O preço de cada produto é o que o cliente paga no Pix. No cartão, a loja cobra mais sozinha e mostra
                “{descontoPixTexto(settings)}% de desconto no Pix”.
              </>
            ) : (
              <>
                Ligue para que o preço que já está cadastrado vire o preço do Pix. No cartão, a loja cobra mais sozinha (para cobrir a taxa do parcelamento) e mostra “{pctN}% de
                desconto no Pix”. Você não precisa mudar o preço de nenhum produto.
              </>
            )}
          </p>
          <p className="mt-2 rounded-xl bg-paper px-3 py-2 text-sm text-navy-700">
            Exemplo: produto cadastrado por <strong>{formatBRL(exemplo)}</strong> → cartão <strong>{formatBRL(cartao)}</strong> · Pix <strong className="text-emerald-700">{formatBRL(exemplo)}</strong> ({pctN}% off)
          </p>
          <p className="mt-1 text-xs text-navy-400">Vale só para os produtos da APHAM. Nas lojas parceiras o preço é o mesmo no Pix e no cartão.</p>
        </div>
        <div className="flex items-end gap-2">
          {!ligado && (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-navy-700">Desconto no Pix</span>
              <span className="flex items-center gap-1">
                <input type="number" min="1" max="50" step="0.5" value={pct} onChange={(e) => setPct(e.target.value)} className={`${inputCls} w-20 py-2`} />
                <span className="text-sm font-semibold text-navy-700">%</span>
              </span>
            </label>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={ligado}
            onClick={alternar}
            disabled={estado === 'salvando'}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60 ${ligado ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-navy-800 text-white hover:bg-navy-900'}`}
          >
            <span className={`relative inline-block h-5 w-9 rounded-full transition ${ligado ? 'bg-white/40' : 'bg-white/25'}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${ligado ? 'left-[1.125rem]' : 'left-0.5'}`} />
            </span>
            {estado === 'salvando' ? 'Salvando…' : ligado ? 'Ligado' : 'Ligar'}
          </button>
        </div>
      </div>
      <AvisoSalvo estado={estado}>{ligado ? '✓ Ligado! A loja já mostra o preço do cartão e o desconto do Pix.' : '✓ Desligado. O preço cadastrado voltou a ser o do cartão.'}</AvisoSalvo>
    </Card>
  )
}
const descontoPixTexto = (settings) => String(Number(settings?.descontoPix) || 0).replace('.', ',')
