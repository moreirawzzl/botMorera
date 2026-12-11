const groupJidPattern = /^\d+(?:-\d+)?@g\.us$/i

export function parseGroupInviteCode(input) {
  let raw = String(input ?? '').trim()
  if (raw.startsWith('<') && raw.endsWith('>')) raw = raw.slice(1, -1).trim()
  raw = raw.replace(/[),.;!?]+$/g, '')
  if (/^chat\.whatsapp\.com\//i.test(raw)) raw = 'https://' + raw
  if (/^www\.chat\.whatsapp\.com\//i.test(raw)) raw = 'https://' + raw.slice(4)

  let url
  try { url = new URL(raw) } catch { throw Error('Link inválido. Envie o convite completo do WhatsApp.') }
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'chat.whatsapp.com' ||
      url.username || url.password || url.port || url.hash) {
    throw Error('Link inválido. Use um convite https://chat.whatsapp.com/CODIGO.')
  }

  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0]?.toLowerCase() === 'invite') parts.shift()
  if (parts.length !== 1 || !/^[A-Za-z0-9_-]{10,100}$/.test(parts[0] || '')) {
    throw Error('Não consegui identificar o código do convite. Confira o link e tente novamente.')
  }
  return parts[0]
}

export function groupInviteError(error) {
  const status = Number(error?.output?.statusCode ?? error?.data?.statusCode ?? error?.statusCode ?? error?.status)
  const message = String(error?.message || '').toLowerCase()
  if (status === 409 || /already.*(member|participant|group)|(member|participant|group).*already/.test(message)) {
    return 'O BOT PANELEIRO já está nesse grupo.'
  }
  if ([400, 401, 403, 404, 410].includes(status) || /expired|invalid|revoked|not found|invite code/.test(message)) {
    return 'Esse convite está inválido, expirado ou foi revogado. Gere um novo link no WhatsApp.'
  }
  return 'Não consegui entrar no grupo. O WhatsApp pode ter recusado o convite ou a conexão está instável.'
}

export async function enterGroupByInvite(sock, input) {
  const code = parseGroupInviteCode(input)
  if (typeof sock?.groupAcceptInvite !== 'function') throw Error('Esta conexão do WhatsApp não oferece entrada por convite.')
  try {
    const result = await sock.groupAcceptInvite(code)
    const jid = typeof result === 'string' ? result : result?.jid || result?.gid || result?.id
    if (typeof jid !== 'string' || !groupJidPattern.test(jid)) {
      return { ok: false, message: 'O WhatsApp não confirmou a entrada no grupo. Confira se o convite ainda é válido.' }
    }
    let subject = 'grupo'
    try {
      const metadata = await sock.groupMetadata(jid)
      subject = String(metadata?.subject || subject).replace(/[\r\n]/g, ' ').slice(0, 80)
    } catch {}
    return { ok: true, jid, subject }
  } catch (error) {
    return { ok: false, message: groupInviteError(error) }
  }
}
