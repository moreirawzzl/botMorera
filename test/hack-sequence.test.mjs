import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { handleHackSequence } from '../hack-sequence.mjs'

const dataFile = new URL('../hiyuki/database/hack-sequence.json', import.meta.url)
let previous = null
let existed = false

before(() => {
  existed = fs.existsSync(dataFile)
  if (existed) previous = fs.readFileSync(dataFile)
  try { fs.unlinkSync(dataFile) } catch {}
})

after(() => {
  try {
    if (existed) fs.writeFileSync(dataFile, previous)
    else fs.unlinkSync(dataFile)
  } catch {}
})

const makeContext = ({ from = '5511999999999@s.whatsapp.net', authorized = true } = {}) => {
  const sent = []
  const replies = []
  return {
    sent,
    replies,
    context: {
      sock: { sendMessage: async (jid, payload) => sent.push({ jid, payload }) },
      info: { message: { conversation: '.hack' } },
      from,
      args: { command: 'ordemhack', values: [] },
      reply: async value => replies.push(value),
      authorized: async () => authorized
    }
  }
}

test('bloqueia comandos hack em grupos e usuários sem permissão', async () => {
  const group = makeContext({ from: '123@g.us' })
  await handleHackSequence(group.context)
  assert.match(group.replies[0], /somente no privado/i)

  const denied = makeContext({ authorized: false })
  denied.context.args = { command: 'hack', values: [] }
  await handleHackSequence(denied.context)
  assert.match(denied.replies[0], /permissão permanente/i)
  assert.equal(denied.sent.length, 0)
})

test('cadastra textos, ajusta intervalo e envia em ordem', async () => {
  const ctx = makeContext()
  ctx.context.args = { command: 'ordemhack', values: ['2', 'segunda etapa'] }
  await handleHackSequence(ctx.context)
  ctx.context.args = { command: 'ordemhack', values: ['1', 'primeira etapa'] }
  await handleHackSequence(ctx.context)
  ctx.context.args = { command: 'ordemhack', values: ['segundos', '1'] }
  await handleHackSequence(ctx.context)

  ctx.context.args = { command: 'ordemhack', values: [] }
  await handleHackSequence(ctx.context)
  assert.match(ctx.replies.at(-1), /1 segundo\(s\)/)
  assert.match(ctx.replies.at(-1), /1\. texto: primeira etapa/)
  assert.match(ctx.replies.at(-1), /2\. texto: segunda etapa/)

  ctx.context.args = { command: 'hack', values: [] }
  await handleHackSequence(ctx.context)
  const repliesBeforeHack = ctx.replies.length
  assert.deepEqual(ctx.sent.map(item => item.payload.text), ['primeira etapa', 'segunda etapa'])
  assert.equal(ctx.replies.length, repliesBeforeHack)
})

test('apaga uma etapa, compacta a ordem e permite apagar tudo', async () => {
  const ctx = makeContext()
  for (const [position, text] of [[1, 'um'], [2, 'dois'], [3, 'três']]) {
    ctx.context.args = { command: 'ordemhack', values: [String(position), text] }
    await handleHackSequence(ctx.context)
  }

  ctx.context.args = { command: 'ordemhack', values: ['apagar', '2'] }
  await handleHackSequence(ctx.context)
  ctx.context.args = { command: 'ordemhack', values: [] }
  await handleHackSequence(ctx.context)
  assert.match(ctx.replies.at(-1), /1\. texto: um/)
  assert.match(ctx.replies.at(-1), /2\. texto: três/)
  assert.doesNotMatch(ctx.replies.at(-1), /3\. texto/)

  ctx.context.args = { command: 'ordemhack', values: ['apagar'] }
  await handleHackSequence(ctx.context)
  ctx.context.args = { command: 'ordemhack', values: [] }
  await handleHackSequence(ctx.context)
  assert.match(ctx.replies.at(-1), /Nenhuma etapa cadastrada/)
})
