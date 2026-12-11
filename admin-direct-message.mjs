const lastSent = new Map()
const inFlight = new Set()
const COOLDOWN_MS = 30000
const MAX_MESSAGE_LENGTH = 1000

export function parseAdminDirectMessage(input) {
  const raw = String(input ?? '').trim()
  const match = raw.match(/^([+\d().-]{10,24})\s+([\s\S]+)$/)
  if (!match) return { error: 'Use .enviarmensagem 5511999999999 sua mensagem.' }

  const token = match[1]
  let number = token.replace(/\D/g, '')
  if (!/^\+?[\d().-]+$/.test(token) || number.length < 10 || number.length > 15) {
    return { error: 'Número inválido. Informe o DDI e DDD, ou use o número brasileiro com DDD.' }
  }
  if (!token.startsWith('+') && (number.length === 10 || number.length === 11)) number = '55' + number
  if (number.length < 12 || number.length > 15) {
    return { error: 'Número inválido. Use de 12 a 15 dígitos com DDI.' }
  }

  const message = match[2].replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return { error: 'A mensagem deve ter entre 1 e 1000 caracteres.' }
  }
  return { jid: number + '@s.whatsapp.net', number, message }
}

export async function sendAdminDirectMessage({ sock, raw, sender, now = Date.now() }) {
  const parsed = parseAdminDirectMessage(raw)
  if (parsed.error) return { ok: false, message: parsed.error }
  if (typeof sender !== 'string' || !sender) return { ok: false, message: 'Não consegui identificar o administrador.' }
  if (inFlight.has(sender)) return { ok: false, message: 'Já existe um envio em andamento para este administrador.' }
  const previous = lastSent.get(sender) || 0
  if (now - previous < COOLDOWN_MS) {
    const seconds = Math.ceil((COOLDOWN_MS - (now - previous)) / 1000)
    return { ok: false, message: 'Aguarde ' + seconds + ' segundos para enviar outra mensagem.' }
  }
  if (typeof sock?.onWhatsApp !== 'function' || typeof sock?.sendMessage !== 'function') {
    return { ok: false, message: 'A conexão não permite validar ou enviar mensagens privadas agora.' }
  }

  inFlight.add(sender)
  try {
    const lookup = await sock.onWhatsApp(parsed.number)
    const contact = Array.isArray(lookup) ? lookup.find(item => item?.exists && typeof item.jid === 'string') : null
    if (!contact) return { ok: false, message: 'Esse número não está disponível no WhatsApp. Confira o DDI e o número.' }
    await sock.sendMessage(contact.jid, { text: parsed.message })
    lastSent.set(sender, now)
    if (lastSent.size > 2000) {
      for (const [id, timestamp] of lastSent) if (now - timestamp >= COOLDOWN_MS) lastSent.delete(id)
    }
    return { ok: true, number: parsed.number }
  } catch {
    return { ok: false, message: 'Não consegui enviar. Confira o número e tente novamente mais tarde.' }
  } finally {
    inFlight.delete(sender)
  }
}
