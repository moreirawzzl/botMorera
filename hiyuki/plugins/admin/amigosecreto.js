const { randomInt } = require('node:crypto')

const MAX_PENDING_DRAWS = 250
const pendingByGroup = new Map()
const inProgress = new Set()
const VALID_JID = /^\d+@(s\.whatsapp\.net|lid)$/

function normalizeJid(value) {
  return typeof value === 'string' ? value.trim().replace(/:\d+@/, '@').toLowerCase() : ''
}

function memberAliases(member) {
  return [...new Set([member?.id, member?.jid, member?.lid, member?.phoneNumber].map(normalizeJid).filter(Boolean))]
}

async function privateJid(member, sock) {
  const aliases = memberAliases(member).filter(id => VALID_JID.test(id))
  const phone = aliases.find(id => id.endsWith('@s.whatsapp.net'))
  if (phone) return phone

  const lid = aliases.find(id => id.endsWith('@lid'))
  if (!lid) return ''
  try {
    const mapped = normalizeJid(await sock.signalRepository?.lidMapping?.getPNForLID?.(lid))
    if (VALID_JID.test(mapped) && mapped.endsWith('@s.whatsapp.net')) return mapped
  } catch {}
  return lid
}

function fallbackJid(member, preferred) {
  return [member?.id, member?.jid, member?.lid, member?.phoneNumber]
    .map(normalizeJid)
    .find(id => VALID_JID.test(id) && id !== preferred) || ''
}

async function groupParticipants(members, botNumber, botUser, sock) {
  const botIds = new Set([botNumber, botUser?.id, botUser?.lid, botUser?.phoneNumber].map(normalizeJid).filter(Boolean))
  const seen = new Set()
  const rows = []

  for (const member of members || []) {
    const aliases = memberAliases(member)
    if (!aliases.length || aliases.some(id => botIds.has(id))) continue

    const jid = await privateJid(member, sock)
    if (!VALID_JID.test(jid)) continue
    const identities = [...new Set([...aliases, jid])]
    if (identities.some(id => botIds.has(id) || seen.has(id))) continue

    identities.forEach(id => seen.add(id))
    rows.push({
      key: identities.find(id => id.endsWith('@s.whatsapp.net')) || identities[0],
      jid,
      fallbackJid: fallbackJid(member, jid),
      mentionJid: jid
    })
  }
  return rows
}

function shuffled(rows) {
  const result = [...rows]
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function derangement(rows) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const targets = shuffled(rows)
    if (rows.every((person, index) => person.key !== targets[index].key)) return targets
  }
  throw new Error('Não foi possível montar um sorteio válido.')
}

async function sendPrivate(sock, job, payload) {
  const destinations = [...new Set([job.to, job.fallbackTo].filter(Boolean))]
  for (const jid of destinations) {
    try {
      await sock.sendMessage(jid, payload)
      return true
    } catch {}
  }
  return false
}

module.exports = {
  name: 'amigosecreto',
  description: 'Sorteia e envia cada resultado no privado.',
  async execute(c) {
    if (!c.isGroup || !c.isAdm) return c.reply('Somente administradores podem iniciar o amigo secreto em grupos.')
    if (inProgress.has(c.from)) return c.reply('Já estou enviando os resultados deste grupo. Aguarde um pouco.')

    inProgress.add(c.from)
    try {
      let jobs = pendingByGroup.get(c.from)
      const retry = Boolean(jobs)
      if (!jobs) {
        if (pendingByGroup.size >= MAX_PENDING_DRAWS) return c.reply('Há muitos sorteios com mensagens privadas pendentes. Resolva as entregas anteriores antes de iniciar outro.')

        const participants = await groupParticipants(c.groupMembers, c.botNumber, c.columbina.user, c.columbina)
        if (participants.length < 2) return c.reply('Preciso de pelo menos 2 participantes, sem contar o bot.')

        const targets = derangement(participants)
        jobs = participants.map((person, index) => ({ to: person.jid, fallbackTo: person.fallbackJid, target: targets[index].mentionJid }))
      }

      const failed = []
      for (const job of jobs) {
        const text = '🎁 *Amigo secreto*\nVocê tirou: @' + job.target.split('@')[0] + '.\n\nGuarde o segredo até a revelação! ✨'
        const sent = await sendPrivate(c.columbina, job, { text, mentions: [job.target] })
        if (!sent) failed.push(job)
      }

      if (failed.length) {
        pendingByGroup.set(c.from, failed)
        console.error('Amigo secreto: falharam ' + failed.length + ' envios privados.')
        return c.reply('⚠️ Não consegui entregar ' + failed.length + ' mensagem(ns) no privado. Algumas pessoas já receberam. Peça para quem não recebeu abrir uma conversa com o bot e execute .amigosecreto novamente; vou tentar somente os envios pendentes, sem trocar os pares. Não inicie outra rodada.')
      }

      pendingByGroup.delete(c.from)
      if (retry) return c.reply('✅ Enviei no privado os resultados que estavam pendentes. Nenhum par foi alterado.')
      return c.reply('✅ Sorteio criado! Solicitei o envio privado para ' + jobs.length + ' participantes. Se alguém não receber, peça para avisar o administrador antes de iniciar outra rodada.')
    } catch (error) {
      console.error('Amigo secreto: não foi possível concluir o sorteio.')
      return c.reply('Não consegui concluir o amigo secreto. Tente novamente em instantes.')
    } finally {
      inProgress.delete(c.from)
    }
  }
}
