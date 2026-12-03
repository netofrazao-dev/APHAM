import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Pencil, Trash2, X, ShieldAlert, ExternalLink, Loader2, Eye, EyeOff } from 'lucide-react'
import { supabase, isSupabaseEnabled } from '../../lib/supabaseClient'
import { NOME_METODO } from '../../lib/doacao'
import { PageTitle, Card, Field, inputCls, btnAccent, btnGhost, btnPrimary } from './ui'
import { EnviarFoto } from './ListaEditavel'
import AvatarAluno from '../../components/doacao/AvatarAluno'

// Admin → Alunos atletas: a lista da campanha "Apadrinhe um Aluno Atleta"
// (tabela pública alunos_atletas). Mostra quem já tem padrinho.

const VAZIO = { nome: '', idade: '', categoria: '', sobre: '', foto: '', fotoAutorizada: false, ativo: true, ordem: '' }
const novoId = () => `al-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const SEGURA = ['ativa', 'atrasada', 'concluida']

export default function AlunosAdmin() {
  const [alunos, setAlunos] = useState(null)
  const [padrinhos, setPadrinhos] = useState([])
  const [form, setForm] = useState(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    if (!isSupabaseEnabled) return setAlunos([])
    const [a, p] = await Promise.all([supabase.from('alunos_atletas').select('id,data'), supabase.from('doacoes_online').select('data')])
    if (a.error) {
      setErro(/relation|does not exist|schema cache/i.test(a.error.message) ? 'Falta criar as tabelas no Supabase: rode o arquivo supabase/apadrinhamento.sql (SQL Editor).' : a.error.message)
      return setAlunos([])
    }
    setAlunos((a.data || []).map((r) => ({ id: r.id, ...r.data })).sort((x, y) => (Number(x.ordem) || 999) - (Number(y.ordem) || 999) || String(x.nome).localeCompare(String(y.nome))))
    setPadrinhos((p.data || []).map((r) => r.data).filter((d) => d.tipo === 'mensal' && d.alunoId))
  }, [])
  useEffect(() => {
    carregar()
  }, [carregar])

  // Padrinho atual de cada aluno (ou a adesão aguardando o 1º pagamento).
  const padrinhoDe = useMemo(() => {
    const m = {}
    for (const d of padrinhos) {
      const reserva = d.status === 'pendente' && Date.now() - Date.parse(d.criadoEm) < 5 * 86400e3
      if (SEGURA.includes(d.status) || reserva) m[d.alunoId] = { ...d, reserva }
    }
    return m
  }, [padrinhos])
  const total = alunos?.length || 0
  const comPadrinho = (alunos || []).filter((a) => padrinhoDe[a.id] && !padrinhoDe[a.id].reserva).length

  const salvar = async (e) => {
    e.preventDefault()
    setErro('')
    if (!form.nome.trim()) return setErro('Informe o nome (como vai aparecer no site).')
    if (form.foto && !form.fotoAutorizada) return setErro('Marque que há autorização dos pais/responsáveis para mostrar a foto, ou remova a foto.')
    setSalvando(true)
    const { id, ...data } = form
    const item = {
      ...data,
      nome: data.nome.trim(),
      idade: data.idade === '' ? '' : Number(data.idade),
      categoria: data.categoria.trim(),
      sobre: data.sobre.trim().slice(0, 220),
      ordem: data.ordem === '' ? '' : Number(data.ordem),
    }
    const { error } = await supabase.from('alunos_atletas').upsert({ id: id || novoId(), data: item })
    setSalvando(false)
    if (error) return setErro(error.message)
    setForm(null)
    carregar()
  }

  const remover = async (a) => {
    const p = padrinhoDe[a.id]
    if (!window.confirm(p ? `${a.nome} tem padrinho (${p.nome}). Tirar da lista mesmo assim? O apadrinhamento continua.` : `Remover ${a.nome} da lista?`)) return
    await supabase.from('alunos_atletas').delete().eq('id', a.id)
    carregar()
  }
  const alternarAtivo = async (a) => {
    const { id, ...data } = a
    await supabase.from('alunos_atletas').upsert({ id, data: { ...data, ativo: a.ativo === false } })
    carregar()
  }

  return (
    <div>
      <PageTitle title="Alunos atletas" subtitle={`Campanha Apadrinhe um Aluno Atleta · ${comPadrinho} de ${total} com padrinho`}>
        <div className="flex items-center gap-3">
          <Link to="/apadrinhe" target="_blank" className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
            Ver no site
            <ExternalLink className="h-4 w-4" />
          </Link>
          <button type="button" onClick={() => setForm({ ...VAZIO })} className={btnAccent}>
            <Plus className="h-4 w-4" />
            Novo aluno
          </button>
        </div>
      </PageTitle>

      <Card className="mb-4 flex gap-3 border-amber-200 bg-amber-50 text-sm text-amber-900">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          <strong>Tudo o que você cadastra aqui aparece no site.</strong> Para proteger as crianças: use só o <strong>primeiro nome</strong> (ou apelido), sem sobrenome, escola ou
          endereço. Foto só com <strong>autorização assinada pelos pais ou responsáveis</strong>.
        </p>
      </Card>
      {erro && !form && <Card className="mb-4 border-red-200 bg-red-50 text-sm font-semibold text-red-700">{erro}</Card>}

      {alunos === null ? (
        <Card className="flex items-center gap-2 text-sm text-navy-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando…
        </Card>
      ) : alunos.length === 0 ? (
        <Card className="text-sm text-navy-500">Nenhum aluno cadastrado. Clique em “Novo aluno”.</Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {alunos.map((a) => {
            const p = padrinhoDe[a.id]
            return (
              <Card key={a.id} className={`flex items-center gap-4 p-4 ${a.ativo === false ? 'opacity-60' : ''}`}>
                <AvatarAluno aluno={a} className="h-14 w-14 text-lg" />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-navy-900">
                    {a.nome} {a.ativo === false && <span className="text-xs font-semibold text-navy-400">(fora da lista)</span>}
                  </p>
                  <p className="text-xs text-navy-500">{[a.idade && `${a.idade} anos`, a.categoria].filter(Boolean).join(' · ') || '—'}</p>
                  {p ? (
                    <p className="mt-1 text-xs font-semibold text-emerald-700">
                      {p.reserva ? '⏳ Reservado para ' : '💛 Padrinho: '}
                      {p.nome} · {NOME_METODO[p.metodo] || p.metodo}
                      {p.parcelasTotal ? ` · ${p.parcelasPagas || 0}/${p.parcelasTotal}` : ''}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs font-semibold text-amber-700">Esperando padrinho</p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button type="button" onClick={() => alternarAtivo(a)} title={a.ativo === false ? 'Mostrar no site' : 'Esconder do site'} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50" aria-label="Mostrar ou esconder">
                    {a.ativo === false ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button type="button" onClick={() => setForm({ ...VAZIO, ...a, idade: a.idade ?? '', ordem: a.ordem ?? '' })} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-50" aria-label="Editar">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => remover(a)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50" aria-label="Remover">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-navy-950/60 p-4 backdrop-blur-sm">
          <form onSubmit={salvar} className="my-8 w-full max-w-lg rounded-2xl bg-paper p-6 shadow-lift">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-navy-900">{form.id ? 'Editar aluno atleta' : 'Novo aluno atleta'}</h2>
              <button type="button" onClick={() => setForm(null)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-navy-500 hover:bg-navy-100" aria-label="Fechar">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4">
              <Field label="Nome no site *" hint="Só o primeiro nome ou apelido (ex.: Ana, João P.).">
                <input required value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} className={inputCls} />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Idade">
                  <input type="number" min="5" max="25" value={form.idade} onChange={(e) => setForm((f) => ({ ...f, idade: e.target.value }))} className={inputCls} />
                </Field>
                <Field label="Categoria / turma" hint="Ex.: Mirim, Infantil feminino">
                  <input value={form.categoria} onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))} className={inputCls} />
                </Field>
              </div>
              <Field label="Sobre (opcional)" hint="Uma frase: posição, sonho, o que gosta no handebol. Até 220 letras.">
                <textarea rows={3} maxLength={220} value={form.sobre} onChange={(e) => setForm((f) => ({ ...f, sobre: e.target.value }))} className={`${inputCls} resize-none`} />
              </Field>
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-navy-800">Foto (opcional)</span>
                <EnviarFoto value={form.foto} onChange={(v) => setForm((f) => ({ ...f, foto: v }))} largura={400} className="h-28 w-28" />
                {form.foto && (
                  <label className="mt-2 flex items-start gap-2 text-sm text-navy-800">
                    <input type="checkbox" checked={form.fotoAutorizada} onChange={(e) => setForm((f) => ({ ...f, fotoAutorizada: e.target.checked }))} className="mt-0.5 h-4 w-4" />
                    Tenho a autorização assinada dos pais ou responsáveis para mostrar esta foto no site.
                  </label>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Ordem na lista" hint="Menor aparece primeiro (opcional).">
                  <input type="number" value={form.ordem} onChange={(e) => setForm((f) => ({ ...f, ordem: e.target.value }))} className={inputCls} />
                </Field>
                <label className="mt-7 flex items-center gap-2 text-sm font-medium text-navy-800">
                  <input type="checkbox" checked={form.ativo !== false} onChange={(e) => setForm((f) => ({ ...f, ativo: e.target.checked }))} className="h-4 w-4" />
                  Mostrar no site
                </label>
              </div>
              {erro && <p className="text-sm font-semibold text-red-600">{erro}</p>}
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setForm(null)} className={btnGhost}>
                Cancelar
              </button>
              <button type="submit" disabled={salvando} className={btnPrimary}>
                {salvando ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
