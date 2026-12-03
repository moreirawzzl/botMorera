const { randomInt } = require('node:crypto')

const MAX_PENDING_DRAWS = 250
const pendingByGroup = new Map()
const inProgress = new Set()

function normalizeJid(value) {
  return typeof value === 'string' ? value.trim().replace(/:\d+@/, '@').toLowerCase() : ''
}

function memberAliases(member) {
  return [...new Set([member?.id, member?.jid, member?.lid, member?.phoneNumber].map(normalizeJid).filter(Boolean))]
}

function groupParticipants(members, botNumber, botUser) {
  const botIds = new Set([botNumber, botUser?.id, botUser?.lid, botUser?.phoneNumber].map(normalizeJid).filter(Boolean))
  const seen = new Set()
  const rows = []

  for (const member of members || []) {
    const aliases = memberAliases(member)
    if (!aliases.length || aliases.some(id => botIds.has(id)) || aliases.some(id => seen.has(id))) continue

    const jid = normalizeJid(member.id || member.jid || member.phoneNumber || member.lid)
    const mentionJid = normalizeJid(member.phoneNumber || member.id || member.lid || member.jid)
    if (!/^\d+@(s\.whatsapp\.net|lid)$/.test(jid) || !/^\d+@(s\.whatsapp\.net|lid)$/.test(mentionJid)) continue

    aliases.forEach(id => seen.add(id))
    rows.push({ key: aliases.find(id => id.endsWith('@s.whatsapp.net')) || aliases[0], jid, mentionJid })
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

        const participants = groupParticipants(c.groupMembers, c.botNumber, c.columbina.user)
        if (participants.length < 2) return c.reply('Preciso de pelo menos 2 participantes, sem contar o bot.')

        const targets = derangement(participants)
        jobs = participants.map((person, index) => ({ to: person.jid, target: targets[index].mentionJid }))
      }

      const failed = []
      for (const job of jobs) {
        const text = '🎁 *Amigo secreto*\nVocê tirou: @' + job.target.split('@')[0] + '.\n\nGuarde o segredo até a revelação! ✨'
        try {
          await c.columbina.sendMessage(job.to, { text, mentions: [job.target] })
        } catch {
          failed.push(job)
        }
      }

      if (failed.length) {
        pendingByGroup.set(c.from, failed)
        console.error('Amigo secreto: falharam ' + failed.length + ' envios privados.')
        return c.reply('⚠️ Não consegui entregar ' + failed.length + ' mensagem(ns) no privado. Algumas pessoas já receberam. Peça para quem não recebeu abrir uma conversa com o bot e execute .amigosecreto novamente; vou tentar somente os envios pendentes, sem trocar os pares. Não inicie outra rodada.')
      }

      pendingByGroup.delete(c.from)
      if (retry) return c.reply('✅ Enviei no privado os resultados que estavam pendentes. Nenhum par foi alterado.')
      return c.reply('✅ Amigo secreto sorteado! Enviei o resultado no privado para ' + jobs.length + ' participantes. O bot ficou fora do sorteio e ninguém tirou a si mesmo.')
    } catch (error) {
      console.error('Amigo secreto: não foi possível concluir o sorteio.')
      return c.reply('Não consegui concluir o amigo secreto. Tente novamente em instantes.')
    } finally {
      inProgress.delete(c.from)
    }
  }
}
