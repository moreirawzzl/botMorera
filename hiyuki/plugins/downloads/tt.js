const provider = 'https://www.tikwm.com'
const maxBytes = 32 * 1024 * 1024
let active = 0

function validPost(raw) {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      ['tiktok.com','www.tiktok.com','m.tiktok.com','vt.tiktok.com','vm.tiktok.com'].includes(u.hostname) &&
      u.pathname !== '/'
  } catch { return false }
}

function trustedMedia(url) {
  const domains = ['tikwm.com','tiktokcdn.com','tiktokcdn-us.com','tiktokcdn-eu.com','tiktokv.com','byteoversea.com']
  return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    domains.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))
}

function providerError(message, status) {
  return Object.assign(new Error(message), {statusCode: status})
}

async function download(link) {
  const signal = AbortSignal.timeout(60000)
  try {
    return await fetchVideo(link, signal)
  } catch (error) {
    const retryable = [408, 425, 500, 502, 503, 504].includes(error.statusCode)
      || /ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR_SOCKET/.test(error.cause?.code || error.code)
    if (!retryable || signal.aborted) throw error
    await new Promise(resolve => setTimeout(resolve, 1600))
    signal.throwIfAborted()
    try {
      return await fetchVideo(link, signal)
    } catch (lastError) {
      // The caller also retries network errors. Keep one retry budget per command.
      console.warn("TikTok: segunda tentativa falhou", lastError.statusCode || lastError.name)
      throw Error("O serviço não conseguiu entregar o vídeo após duas tentativas.")
    }
  }
}

async function fetchVideo(link, signal) {
  const info = await fetch(provider + '/api/', {
    method:'POST', body:new URLSearchParams({url:link}), signal, redirect:'error'
  })
  if (!info.ok) {
    await info.body?.cancel()
    throw providerError('O serviço de download do TikTok está indisponível.', info.status)
  }
  const result = await info.json()
  if (Number(result.code) !== 0 || typeof result.data?.play !== 'string' || !result.data.play)
    throw providerError('O serviço não encontrou um vídeo público sem marca-d’água nesse link.', 503)
  let url = new URL(result.data.play, provider)
  for (let redirects = 0; redirects <= 4; redirects++) {
    if (!trustedMedia(url)) break
    const response = await fetch(url, {signal, redirect:'manual'})
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) break
      url = new URL(location,url)
      continue
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      // Refresh the temporary media URL once when the CDN rejects it.
      const status = [403, 404, 410].includes(response.status) || !response.body ? 503 : response.status
      throw providerError('O serviço não liberou o arquivo desse vídeo.', status)
    }
    if (Number(response.headers.get('content-length')) > maxBytes) {
      await response.body.cancel()
      throw Error('Esse vídeo ultrapassa 32 MB.')
    }
    const parts = []
    let length = 0
    for await (const part of response.body) {
      length += part.length
      if (length > maxBytes) throw Error('Esse vídeo ultrapassa 32 MB.')
      parts.push(part)
    }
    const bytes = Buffer.concat(parts,length)
    if (bytes.toString('ascii',4,8) !== 'ftyp') throw providerError('O serviço não devolveu um vídeo MP4.', 502)
    return bytes
  }
  throw Error('O endereço de download fornecido pelo serviço é incompatível.')
}

module.exports = {
  download,
  name:'tt',
  description:'TikTok sem marca-d’água: tt <link>. Figurinha com áudio: tt fig <link>.',
  async execute(ctx) {
    const args = String(ctx.q || '').trim().split(/\s+/)
    const sticker = args[0].toLowerCase() === 'fig'
    if (sticker) args.shift()
    if (args.length !== 1 || !validPost(args[0]))
      return ctx.reply('Vídeo: '+ctx.prefix+'tt <link do TikTok>\nFigurinha com áudio: '+ctx.prefix+'tt fig <link do TikTok>')
    if (active >= 2) return ctx.reply('Já estou preparando dois TikToks. Tente de novo em instantes.')
    active++
    try {
      let bytes
      try { bytes = await download(args[0]) }
      catch (error) {
        const message = /^(O serviço|Esse vídeo|O endereço)/.test(error.message) ? error.message : 'Falha na conexão com o serviço do TikTok.'
        return await ctx.reply(message)
      }
      if (!sticker) return await ctx.columbina.sendMessage(ctx.from,{video:bytes,mimetype:'video/mp4'},{quoted:ctx.info})
      const {convertVideoMedia} = await import('../../../call-sticker-media.mjs')
      const {sendMediaSticker} = await import('../../../call-guard.mjs')
      const media = await convertVideoMedia(bytes)
      if (!media.audio) return await ctx.reply('Esse TikTok não tem faixa de áudio para a figurinha.')
      return await sendMediaSticker(ctx.columbina,ctx.from,{sticker:media.bytes,audio:media.audio})
    } finally { active-- }
  }
}
