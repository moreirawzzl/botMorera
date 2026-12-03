import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const plugin = require('../hiyuki/plugins/admin/amigosecreto.js')
let nextGroup = 1

function person(number, lid = number + '01') {
  return {
    id: number + '@s.whatsapp.net',
    phoneNumber: number + '@s.whatsapp.net',
    lid: lid + '@lid'
  }
}

function context({ members, isGroup = true, isAdm = true, failOnceFor = [], pnForLid = {} } = {}) {
  const from = 'amigo-secreto-test-' + nextGroup++ + '@g.us'
  const attempts = []
  const sent = []
  const replies = []
  const failures = new Set(failOnceFor)
  const ctx = {
    from,
    isGroup,
    isAdm,
    groupMembers: members,
    botNumber: '999@s.whatsapp.net',
    reply: async text => { replies.push(text) },
    columbina: {
      user: { id: '999@s.whatsapp.net', lid: '99901@lid' },
      signalRepository: { lidMapping: { getPNForLID: async lid => pnForLid[lid] } },
      sendMessage: async (jid, payload) => {
        attempts.push({ jid, payload })
        if (failures.delete(jid)) throw new Error('private message unavailable')
        sent.push({ jid, payload })
      }
    }
  }
  return { ctx, attempts, sent, replies }
}

const membersWithBot = numbers => [
  ...numbers.map(number => person(number)),
  { ...person('999', '99901') }
]

test('sorteia sem repetição, sem auto-sorteio e exclui o bot', async () => {
  const people = ['111', '222', '333', '444']
  const run = context({ members: membersWithBot(people) })
  await plugin.execute(run.ctx)

  assert.equal(run.sent.length, people.length)
  const destinations = run.sent.map(message => message.jid)
  const targets = run.sent.map(message => message.payload.mentions[0])
  assert.equal(new Set(destinations).size, people.length)
  assert.equal(new Set(targets).size, people.length)
  for (let index = 0; index < destinations.length; index++) {
    assert.notEqual(destinations[index], targets[index])
    assert.ok(people.some(number => targets[index] === number + '@s.whatsapp.net'))
  }
  assert.ok(run.replies[0].includes('4 participantes'))
  for (const number of people) assert.ok(!run.replies[0].includes(number))
})

test('prefere o número telefônico e resolve LID quando necessário', async () => {
  const members = [
    { id: '11101@lid', lid: '11101@lid', phoneNumber: '111@s.whatsapp.net' },
    { id: '22202@lid', lid: '22202@lid' },
    person('333'),
    person('999', '99901')
  ]
  const run = context({ members, pnForLid: { '22202@lid': '222@s.whatsapp.net' } })
  await plugin.execute(run.ctx)

  assert.equal(run.sent.length, 3)
  assert.deepEqual(new Set(run.sent.map(message => message.jid)), new Set([
    '111@s.whatsapp.net', '222@s.whatsapp.net', '333@s.whatsapp.net'
  ]))
})

test('usa o LID alternativo se o envio ao número falhar', async () => {
  const run = context({
    members: membersWithBot(['111', '222', '333']),
    failOnceFor: ['111@s.whatsapp.net']
  })
  await plugin.execute(run.ctx)

  assert.equal(run.sent.length, 3)
  assert.ok(run.attempts.some(attempt => attempt.jid === '111@s.whatsapp.net'))
  assert.ok(run.attempts.some(attempt => attempt.jid === '11101@lid'))
  assert.ok(run.replies[0].includes('Sorteio criado'))
})

test('restringe o comando a administradores do grupo', async () => {
  const run = context({ members: membersWithBot(['111', '222']), isAdm: false })
  await plugin.execute(run.ctx)
  assert.equal(run.attempts.length, 0)
  assert.match(run.replies[0], /Somente administradores/)
})

test('não inicia sorteio com menos de dois participantes sem o bot', async () => {
  const run = context({ members: membersWithBot(['111']) })
  await plugin.execute(run.ctx)
  assert.equal(run.attempts.length, 0)
  assert.match(run.replies[0], /pelo menos 2 participantes/)
})

test('na falha privada, reenvia apenas pendências com o mesmo par', async () => {
  const people = ['111', '222', '333']
  const failedRecipient = '333@s.whatsapp.net'
  const run = context({
    members: membersWithBot(people),
    failOnceFor: [failedRecipient, '33301@lid']
  })
  await plugin.execute(run.ctx)

  const firstFailure = run.attempts.find(attempt => attempt.jid === failedRecipient)
  assert.ok(firstFailure)
  assert.equal(run.sent.length, people.length - 1)
  assert.match(run.replies[0], /Não consegui entregar 1 mensagem/)

  const attemptsBeforeRetry = run.attempts.length
  await plugin.execute(run.ctx)
  assert.equal(run.attempts.length, attemptsBeforeRetry + 1)
  assert.equal(run.attempts.at(-1).jid, failedRecipient)
  assert.deepEqual(run.attempts.at(-1).payload.mentions, firstFailure.payload.mentions)
  assert.equal(run.sent.length, people.length)
  assert.match(run.replies.at(-1), /Nenhum par foi alterado/)
})
