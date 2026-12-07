const test = require('node:test')
const assert = require('node:assert/strict')
const { createAtendimentoFlow, validGroupJid } = require('../hiyuki/arquivos/js/atendimento-flow.cjs')
const command = require('../hiyuki/plugins/cmds-aleatorios/atendimento.js')

const user = '5511999999999@s.whatsapp.net'
const group = '120363000000000000-1234567890@g.us'

function flow(options) {
  return createAtendimentoFlow(options)
}

test('menu oferece objetivos e opções de encerramento', () => {
  const service = flow()
  const menu = service.start(user)
  assert.match(menu, /Atendimento \/ suporte/)
  assert.match(menu, /Vendas/)
  assert.match(menu, /Agendamento/)
  assert.match(menu, /Perguntas frequentes/)
  assert.equal(service.hasActive(user), true)
})

test('plugin inicia no privado, bloqueia grupo e aceita cancelar', async () => {
  assert.equal(command.name, 'atendimento')
  assert.deepEqual(command.aliases, ['suporte'])
  let groupReply
  await command.execute({ isGroup: true, prefix: '!', reply: async text => { groupReply = text } })
  assert.match(groupReply, /!atendimento no privado/)

  let privateReply
  await command.execute({ from: user, isGroup: false, prefix: '!', q: '', reply: async text => { privateReply = text } })
  assert.match(privateReply, /Perguntas frequentes/)
  await command.execute({ from: user, isGroup: false, prefix: '!', q: 'cancelar', reply: async text => { privateReply = text } })
  assert.match(privateReply, /Atendimento encerrado/)
})

test('agendamento solicita preferência e deixa claro que depende de confirmação humana', async () => {
  const service = flow()
  service.start(user)
  await service.handleText({ jid: user, text: '3' })
  const servicePrompt = await service.handleText({ jid: user, text: 'Consulta' })
  assert.match(servicePrompt.reply, /confirmado quando um atendente responder/)
  const timePrompt = await service.handleText({ jid: user, text: 'Sábado às 10h' })
  assert.match(timePrompt.reply, /aguarda confirmação humana/)
  assert.match(timePrompt.reply, /autorizo/)
})

test('FAQ vazia informa que falta configuração e pede autorização antes de transferir', async () => {
  let sent = 0
  const service = flow({ faqLoader: () => [] })
  service.start(user)
  await service.handleText({ jid: user, text: '4' })
  const consent = await service.handleText({ jid: user, text: 'Qual o horário de vocês?' })
  assert.match(consent.reply, /Posso encaminhar/)
  assert.equal(sent, 0)
  const declined = await service.handleText({ jid: user, text: '2' })
  assert.match(declined.reply, /Não compartilhei/)
  assert.equal(service.hasActive(user), false)
})

test('FAQ configurada responde e permite pedir um atendente', async () => {
  const service = flow({ faqLoader: () => [{ question: 'Como contato a equipe?', answer: 'Use o menu de atendimento.' }] })
  service.start(user)
  await service.handleText({ jid: user, text: '4' })
  const answer = await service.handleText({ jid: user, text: '1' })
  assert.match(answer.reply, /Use o menu de atendimento/)
  const consent = await service.handleText({ jid: user, text: '2' })
  assert.match(consent.reply, /Posso encaminhar/)
})

test('envia apenas após consentimento e silencia até novo comando', async () => {
  const service = flow()
  let sent
  service.start(user)
  await service.handleText({ jid: user, text: '1' })
  await service.handleText({ jid: user, text: 'Preciso de ajuda com meu pedido' })
  assert.equal(sent, undefined)
  const result = await service.handleText({
    jid: user, text: '1', supportJid: group,
    sendHandoff: async payload => { sent = payload },
  })
  assert.match(result.reply, /encaminhei seu pedido/)
  assert.equal(sent.groupJid, group)
  assert.match(sent.text, /\+5511999999999/)
  assert.match(sent.text, /Preciso de ajuda com meu pedido/)
  assert.equal(sent.contact, user)
  assert.equal((await service.handleText({ jid: user, text: 'Mais uma informação' })).reply, null)
})

test('sem grupo válido não envia os dados e encerra a sessão', async () => {
  const service = flow()
  let sent = false
  service.start(user)
  await service.handleText({ jid: user, text: '5' })
  await service.handleText({ jid: user, text: 'Quero falar com alguém' })
  const result = await service.handleText({ jid: user, text: '1', supportJid: '5511999999999@s.whatsapp.net', sendHandoff: async () => { sent = true } })
  assert.match(result.reply, /não está disponível/)
  assert.equal(sent, false)
  assert.equal(service.hasActive(user), false)
})

test('resolve o número de uma sessão LID antes de enviar ao grupo', async () => {
  const lid = '123456789@lid'
  const service = flow()
  let sent
  service.start(lid)
  await service.handleText({ jid: lid, text: '5' })
  await service.handleText({ jid: lid, text: 'Preciso de suporte' })
  const result = await service.handleText({
    jid: lid, text: '1', supportJid: group,
    resolveContact: async () => user,
    sendHandoff: async payload => { sent = payload },
  })
  assert.match(result.reply, /encaminhei seu pedido/)
  assert.equal(sent.contact, user)
  assert.match(sent.text, /\+5511999999999/)
  assert.doesNotMatch(sent.text, /123456789/)
})

test('não transfere uma sessão LID sem número de contato resolvido', async () => {
  const lid = '123456789@lid'
  const service = flow()
  let sent = false
  service.start(lid)
  await service.handleText({ jid: lid, text: '5' })
  await service.handleText({ jid: lid, text: 'Preciso de suporte' })
  const result = await service.handleText({
    jid: lid, text: '1', supportJid: group,
    resolveContact: async () => undefined,
    sendHandoff: async () => { sent = true },
  })
  assert.match(result.reply, /Não consegui identificar seu número/)
  assert.equal(sent, false)
})

test('expira sessões e valida somente JID de grupo', () => {
  let now = 1000
  const service = flow({ activeTtlMs: 100, clock: () => now })
  service.start(user)
  assert.equal(service.hasActive(user), true)
  now += 101
  assert.equal(service.hasActive(user), false)
  assert.equal(validGroupJid(group), true)
  assert.equal(validGroupJid(user), false)
})
