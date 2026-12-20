// Chamadas às funções do servidor (/api/...). Erro → Error com a mensagem do
// servidor (`erro`), o status HTTP e a resposta em `data`.
export async function chamarApi(caminho, opcoes) {
  const r = await fetch(caminho, opcoes)
  const data = await r.json().catch(() => ({}))
  if (!r.ok || data.ok === false) throw Object.assign(new Error(data.erro || 'Erro de conexão. Tente de novo.'), { data, status: r.status })
  return data
}

export const postarApi = (caminho, body) =>
  chamarApi(caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
