const fs = require('node:fs')
const path = require('node:path')

const FAQ_FILE = path.resolve(__dirname, '../json/atendimento-faq.json')
const MENU = [
  'Olá! Como posso ajudar?',
  '1. Atendimento / suporte',
  '2. Vendas',
  '3. Agendamento',
  '4. Perguntas frequentes',
  '5. Falar com um atendente',
  '0. Encerrar',
  '',
  'Responda com o número da opção. Você pode digitar *menu* para voltar ou *cancelar* para encerrar.',
].join('\n')

function loadFaq() {
  try {
    const data = JSON.parse(fs.readFileSync(FAQ_FILE, 'utf8'))
    if (!Array.isArray(data)) return []
    return data.slice(0, 10).filter(item =>
      item && typeof item.question === 'string' && typeof item.answer === 'string' &&
      item.question.trim() && item.answer.trim() && item.question.length <= 240 && item.answer.length <= 1000
    ).map(item => ({ question: item.question.trim(), answer: item.answer.trim() }))
  } catch {
    return []
  }
}

function cleanSummary(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500)
}

function validGroupJid(jid) {
  return typeof jid === 'string' && /^\d+(?:-\d+)?@g\.us$/.test(jid)
}

function createAtendimentoFlow({ faqLoader = loadFaq, activeTtlMs = 30 * 60_000, handoffTtlMs = 24 * 60 * 60_000, maxSessions = 500, clock = Date.now } = {}) {
  const sessions = new Map()

  function get(jid, now = clock()) {
    const session = sessions.get(jid)
    if (!session) return null
    if (session.expiresAt <= now) {
      sessions.delete(jid)
      return null
    }
    return session
  }

  function save(jid, session, now = clock()) {
    if (!sessions.has(jid) && sessions.size >= maxSessions) {
      for (const [key, value] of sessions) {
        if (value.expiresAt <= now || value.phase !== 'human') {
          sessions.delete(key)
          break
        }
      }
      if (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value)
    }
    sessions.delete(jid)
    session.expiresAt = now + (session.phase === 'human' ? handoffTtlMs : activeTtlMs)
    sessions.set(jid, session)
    return session
  }

  function start(jid) {
    if (typeof jid !== 'string' || !jid) return MENU
    save(jid, { phase: 'menu', category: null, summary: '' })
    return MENU
  }

  function cancel(jid) {
    return sessions.delete(jid)
  }

  function hasActive(jid) {
    return Boolean(get(jid))
  }

  function handoffPrompt(jid, session, summary) {
    session.summary = cleanSummary(summary)
    session.phase = 'consent'
    save(jid, session)
    return 'Posso encaminhar seu contato e este resumo ao grupo de atendentes?\n\n“' + session.summary + '”\n\n1. Sim, autorizo\n2. Não, prefiro não compartilhar'
  }

  async function handleText({ jid, text, prefix = '.', supportJid = process.env.BOT_HUMAN_SUPPORT_JID, sendHandoff, resolveContact, now = clock() }) {
    let session = get(jid, now)
    if (!session) return { handled: false }
    const answer = String(text || '').trim().slice(0, 2000)
    const normalized = answer.toLocaleLowerCase('pt-BR')

    if (session.phase === 'human') return { handled: true, reply: null }
    if (['cancelar', 'encerrar', 'sair', '0'].includes(normalized)) {
      sessions.delete(jid)
      return { handled: true, reply: 'Atendimento encerrado. Se precisar, envie ' + prefix + 'atendimento para começar novamente.' }
    }
    if (['menu', 'reiniciar'].includes(normalized)) return { handled: true, reply: start(jid) }

    if (session.phase === 'menu') {
      const options = {
        '1': ['atendimento', 'Conte em uma frase como podemos ajudar. Não envie senhas, códigos de acesso ou dados de pagamento.'],
        '2': ['vendas', 'Qual produto ou serviço você procura e qual é sua dúvida? Não enviaremos preços ou disponibilidade sem confirmação da equipe.'],
        '3': ['agendamento', 'Qual serviço você gostaria de agendar? Um atendente precisará confirmar o horário; este fluxo não confirma agendamentos.'],
        '5': ['atendimento', 'Conte brevemente o assunto para que os atendentes saibam como ajudar.'],
      }
      if (normalized === '4') {
        let faq = []
        try { faq = faqLoader() } catch {}
        faq = Array.isArray(faq) ? faq.slice(0, 10) : []
        session.category = 'perguntas frequentes'
        if (!faq.length) {
          session.phase = 'faq_question'
          save(jid, session, now)
          return { handled: true, reply: 'Ainda não há respostas de FAQ configuradas. Escreva sua pergunta e, se quiser, posso encaminhá-la ao grupo de atendentes.' }
        }
        session.phase = 'faq_selection'
        session.faq = faq
        save(jid, session, now)
        return { handled: true, reply: 'Perguntas frequentes:\n' + faq.map((item, index) => (index + 1) + '. ' + item.question).join('\n') + '\n\nResponda com o número da pergunta ou envie *menu* para voltar.' }
      }
      if (!options[normalized]) return { handled: true, reply: 'Não reconheci essa opção. Responda com um número de 1 a 5 ou 0 para encerrar.\n\n' + MENU }
      session.category = options[normalized][0]
      session.phase = session.category === 'agendamento' ? 'appointment_service' : 'details'
      save(jid, session, now)
      return { handled: true, reply: options[normalized][1] }
    }

    if (session.phase === 'faq_selection') {
      const index = Number(normalized) - 1
      if (!Number.isInteger(index) || index < 0 || index >= session.faq.length) return { handled: true, reply: 'Escolha um número da lista ou envie *menu* para voltar.' }
      const item = session.faq[index]
      session.summary = 'Dúvida de FAQ: ' + item.question
      session.phase = 'faq_resolution'
      save(jid, session, now)
      return { handled: true, reply: item.answer + '\n\nIsso resolveu sua dúvida?\n1. Sim\n2. Não, quero falar com um atendente' }
    }

    if (session.phase === 'faq_resolution') {
      if (normalized === '1' || /^(sim|resolveu|resolvido)$/.test(normalized)) {
        sessions.delete(jid)
        return { handled: true, reply: 'Que bom! Se precisar de mais ajuda, envie ' + prefix + 'atendimento.' }
      }
      if (normalized === '2' || /^(nao|não|atendente)$/.test(normalized)) {
        return { handled: true, reply: handoffPrompt(jid, session, session.summary) }
      }
      return { handled: true, reply: 'Responda 1 se resolveu ou 2 para pedir um atendente.' }
    }

    if (session.phase === 'faq_question') {
      const question = cleanSummary(answer)
      if (!question) return { handled: true, reply: 'Escreva sua pergunta em uma mensagem de texto, por favor.' }
      return { handled: true, reply: handoffPrompt(jid, session, 'Pergunta: ' + question) }
    }

    if (session.phase === 'appointment_service') {
      const service = cleanSummary(answer)
      if (!service) return { handled: true, reply: 'Informe o serviço que gostaria de agendar.' }
      session.summary = 'Agendamento solicitado para: ' + service
      session.phase = 'appointment_time'
      save(jid, session, now)
      return { handled: true, reply: 'Qual dia e horário você prefere? O pedido só será confirmado quando um atendente responder.' }
    }

    if (session.phase === 'appointment_time') {
      const preference = cleanSummary(answer)
      if (!preference) return { handled: true, reply: 'Informe sua preferência de dia e horário.' }
      return { handled: true, reply: handoffPrompt(jid, session, session.summary + '; preferência: ' + preference + ' (aguarda confirmação humana)') }
    }

    if (session.phase === 'details') {
      const details = cleanSummary(answer)
      if (!details) return { handled: true, reply: 'Escreva uma breve descrição para continuarmos.' }
      return { handled: true, reply: handoffPrompt(jid, session, session.category + ': ' + details) }
    }

    if (session.phase === 'consent') {
      if (normalized !== '1' && !/^(sim|autorizo)$/.test(normalized)) {
        if (normalized === '2' || /^(nao|não|prefiro nao|prefiro não)$/.test(normalized)) {
          sessions.delete(jid)
          return { handled: true, reply: 'Tudo bem. Não compartilhei seus dados. Se precisar, envie .atendimento para começar novamente.' }
        }
        return { handled: true, reply: 'Responda 1 para autorizar o envio ao grupo ou 2 para não compartilhar.' }
      }
      if (!validGroupJid(supportJid) || typeof sendHandoff !== 'function') {
        sessions.delete(jid)
        return { handled: true, reply: 'O encaminhamento para atendentes não está disponível no momento. Não compartilhei seus dados; tente novamente mais tarde.' }
      }
      let contactJid = jid
      if (typeof resolveContact === 'function') {
        try { contactJid = await resolveContact() || '' } catch { contactJid = '' }
      }
      const contactMatch = String(contactJid).replace(/:\d+@/, '@').match(/^(\d{7,16})@s\.whatsapp\.net$/)
      if (!contactMatch) {
        sessions.delete(jid)
        return { handled: true, reply: 'Não consegui identificar seu número para encaminhar o pedido. Não compartilhei seus dados; tente novamente mais tarde.' }
      }
      const number = contactMatch[1]
      const summary = session.summary.replace(/@/g, '@\u200b')
      const message = '📩 Novo pedido de atendimento\nCategoria: ' + session.category + '\nContato: +' + number + '\nResumo autorizado: ' + summary + '\n\nPor favor, responda diretamente à pessoa.'
      try {
        await sendHandoff({ groupJid: supportJid, text: message, contact: contactJid.replace(/:\d+@/, '@') })
      } catch {
        sessions.delete(jid)
        return { handled: true, reply: 'Não consegui encaminhar agora. Não foi enviado nenhum resumo ao grupo; tente novamente mais tarde.' }
      }
      save(jid, { phase: 'human', category: null, summary: '' }, now)
      return { handled: true, reply: 'Pronto, encaminhei seu pedido ao grupo de atendentes. Eles responderão por aqui. Este bot ficará em silêncio nesta conversa até você enviar ' + prefix + 'atendimento novamente.' }
    }

    sessions.delete(jid)
    return { handled: true, reply: start(jid) }
  }

  return { start, cancel, hasActive, handleText, get size() { return sessions.size } }
}

module.exports = createAtendimentoFlow()
module.exports.createAtendimentoFlow = createAtendimentoFlow
module.exports.validGroupJid = validGroupJid
