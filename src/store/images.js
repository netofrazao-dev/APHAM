import { isSupabaseEnabled, carregarLogin } from '../lib/supabaseClient'
import { avisarFotoNosDados, motivoDaFalha } from './sync'

// Lê um arquivo de imagem e devolve um data URL JÁ REDIMENSIONADO/comprimido.
// Com o banco ligado, prepararFoto() envia esse resultado para o Supabase
// Storage e devolve o endereço da foto (ver abaixo).
// Fotos com fundo transparente (PNG "recortado") não podem virar JPEG: o
// transparente ficaria preto. Essas saem em WebP, que mantém a transparência
// (o Safari, que não gera WebP, devolve PNG, que também mantém).
function temTransparencia(ctx, width, height) {
  const d = ctx.getImageData(0, 0, width, height).data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true
  return false
}

export function fileToOptimizedDataURL(file, maxSize = 900, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reject
    reader.onload = () => {
      const img = new Image()
      img.onerror = reject
      img.onload = () => {
        let { width, height } = img
        if (width > height && width > maxSize) {
          height = Math.round((height * maxSize) / width)
          width = maxSize
        } else if (height >= width && height > maxSize) {
          width = Math.round((width * maxSize) / height)
          height = maxSize
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        try {
          const transparente = !/jpe?g/i.test(file.type) && temTransparencia(ctx, width, height)
          resolve(transparente ? canvas.toDataURL('image/webp', 0.85) : canvas.toDataURL('image/jpeg', quality))
        } catch (e) {
          reject(e)
        }
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

// ============================================================================
//  Fotos do painel no Supabase Storage (supabase/fotos-storage.sql)
//  A foto vai para o bucket "fotos" e os dados guardam só o endereço dela. Sem
//  isso, cada foto ia dentro dos dados (100–200 KB de texto) e todo visitante
//  baixava todas ao abrir qualquer página. Se o envio falhar (SQL ainda não
//  rodado, internet), a foto fica dentro dos dados, como antes, e o painel avisa.
// ============================================================================
export const BUCKET_FOTOS = 'fotos'
export const ehFotoNosDados = (v) => typeof v === 'string' && v.startsWith('data:image/') && v.length > 2000

function nomeDoArquivo(tipo, pasta) {
  const ext = tipo === 'image/webp' ? 'webp' : tipo === 'image/png' ? 'png' : 'jpg'
  const mes = new Date().toISOString().slice(0, 7)
  return `${pasta}/${mes}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`
}

// Envia uma foto (data URL) para o Storage e devolve o endereço público.
// pasta: 'painel' (admin) ou 'lojas/<id do login>' (lojista).
export async function enviarFotoParaStorage(dataUrl, pasta = 'painel') {
  const blob = await (await fetch(dataUrl)).blob()
  const cliente = await carregarLogin()
  const nome = nomeDoArquivo(blob.type, pasta)
  // Nome único: pode ficar guardada "para sempre" no navegador e na CDN.
  const { error } = await cliente.storage.from(BUCKET_FOTOS).upload(nome, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false })
  if (error) throw error
  return cliente.storage.from(BUCKET_FOTOS).getPublicUrl(nome).data.publicUrl
}

// Usado pelos campos de foto do painel e da área do lojista.
export async function prepararFoto(file, maxSize = 900, quality = 0.75, pasta = 'painel') {
  const dataUrl = await fileToOptimizedDataURL(file, maxSize, quality)
  if (!isSupabaseEnabled) return dataUrl
  try {
    return await enviarFotoParaStorage(dataUrl, pasta)
  } catch (e) {
    avisarFotoNosDados(motivoDoStorage(e))
    return dataUrl
  }
}

export function motivoDoStorage(e) {
  const msg = String(e?.message || e || '')
  if (/bucket not found|not found/i.test(msg)) return 'O armazenamento de fotos ainda não foi criado: rode o arquivo supabase/fotos-storage.sql no Supabase.'
  if (/row-level security|policy|unauthorized|403/i.test(msg)) return 'Esta conta não tem permissão para enviar fotos (confira o supabase/fotos-storage.sql).'
  if (/exceeded|too large|maximum allowed size/i.test(msg)) return 'A foto ficou grande demais para o armazenamento.'
  return motivoDaFalha(e)
}
