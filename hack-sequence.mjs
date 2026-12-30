import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { downloadContentFromMessage, normalizeMessageContent } from '@whiskeysockets/baileys'

const root = path.dirname(fileURLToPath(import.meta.url))
const database = path.join(root, 'hiyuki', 'database')
const dataFile = path.join(database, 'hack-sequence.json')
const mediaDir = path.join(database, 'hack-sequence-media')
const MAX_MEDIA_BYTES = 25 * 1024 * 1024
const MAX_STEPS = 50
const running = new Set()

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const readStore = () => {
  try {
    const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
    return {
      intervalSeconds: Number.isInteger(data.intervalSeconds) && data.intervalSeconds >= 1 && data.intervalSeconds <= 3600 ? data.intervalSeconds : 5,
      steps: Array.isArray(data.steps) ? data.steps.filter(step => Number.isInteger(step.position) && step.position >= 1 && step.position <= MAX_STEPS) : []
    }
  } catch {
    return { intervalSeconds: 5, steps: [] }
  }
}
const saveStore = data => {
  fs.mkdirSync(database, { recursive: true })
  fs.mkdirSync(mediaDir, { recursive: true })
  const temp = dataFile + '.' + randomUUID() + '.tmp'
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 })
  fs.renameSync(temp, dataFile)
}
const quotedMessage = info => {
  const message = normalizeMessageContent(info.message) || info.message
  const context = message?.extendedTextMessage?.contextInfo
    || message?.imageMessage?.contextInfo
    || message?.videoMessage?.contextInfo
  return normalizeMessageContent(context?.quotedMessage) || context?.quotedMessage || null
}
async function downloadMedia(item, type) {
  const chunks = []
  let total = 0
  for await (const chunk of await downloadContentFromMessage(item, type)) {
    total += chunk.length
    if (total > MAX_MEDIA_BYTES) throw Error('A mídia ultrapassa o limite de 25 MB.')
    chunks.push(chunk)
  }
  if (!total) throw Error('Não consegui baixar a mídia respondida.')
  return Buffer.concat(chunks)
}
const removeOldMedia = step => {
  if (step?.file && path.basename(step.file) === step.file) {
    try { fs.unlinkSync(path.join(mediaDir, step.file)) } catch {}
  }
}
const stepLabel = step => step.type === 'text' ? 'texto' : step.type === 'image' ? 'foto' : 'vídeo'

export async function handleHackSequence({ sock, info, from, args, reply, authorized }) {
  if (!from || from.endsWith('@g.us')) return reply('Os comandos .hack e .ordemhack funcionam somente no privado do bot.')
  if (!(await authorized())) return reply('Comando exclusivo do dono e de quem recebeu permissão permanente pelo .perm.')

  const command = String(args.command || '').toLowerCase()
  const values = Array.isArray(args.values) ? args.values : []
  const store = readStore()

  if (command === 'ordemhack') {
    if (!values.length) {
      const steps = [...store.steps].sort((a, b) => a.position - b.position)
      const listing = steps.length
        ? steps.map(step => step.position + '. ' + stepLabel(step) + (step.type === 'text' ? ': ' + step.text.replace(/\s+/g, ' ').slice(0, 100) : '')).join('\n')
        : 'Nenhuma etapa cadastrada.'
      return reply('📋 *Sequência do .hack*\nIntervalo: ' + store.intervalSeconds + ' segundo(s)\n' + listing + '\n\nPara cadastrar: .ordemhack 1 texto ou responda a uma foto/vídeo com .ordemhack 2.')
    }

    if (String(values[0]).toLowerCase() === 'apagar') {
      if (values.length === 1) {
        for (const step of store.steps) removeOldMedia(step)
        store.steps = []
        saveStore(store)
        return reply('🗑️ Toda a sequência do .hack foi apagada.')
      }
      if (values.length !== 2 || !/^\\d+$/.test(String(values[1]))) return reply('Use .ordemhack apagar ou .ordemhack apagar 2.')
      const position = Number(values[1])
      if (!Number.isSafeInteger(position) || position < 1) return reply('Informe o número da etapa que deseja apagar.')
      const target = store.steps.find(step => step.position === position)
      if (!target) return reply('Não existe uma etapa ' + position + '.')
      removeOldMedia(target)
      store.steps = store.steps.filter(step => step.position !== position).sort((a, b) => a.position - b.position)
      store.steps = store.steps.map((step, index) => ({ ...step, position: index + 1 }))
      saveStore(store)
      return reply('🗑️ Etapa ' + position + ' apagada. As próximas etapas foram renumeradas.')
    }

    if (String(values[0]).toLowerCase() === 'segundos') {
      if (values.length !== 2 || !/^\d+$/.test(String(values[1]))) return reply('Use .ordemhack segundos 5. O intervalo deve ser de 1 a 3600 segundos.')
      const seconds = Number(values[1])
      if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 3600) return reply('O intervalo deve ser de 1 a 3600 segundos.')
      store.intervalSeconds = seconds
      saveStore(store)
      return reply('⏱️ Intervalo entre etapas definido para ' + seconds + ' segundo(s).')
    }

    const position = Number(values[0])
    if (!Number.isInteger(position) || position < 1 || position > MAX_STEPS) return reply('Informe uma posição de 1 a ' + MAX_STEPS + '. Exemplo: .ordemhack 1 Olá!')
    const text = values.slice(1).join(' ').trim()
    const quoted = quotedMessage(info)
    const image = quoted?.imageMessage
    const video = quoted?.videoMessage
    let nextStep

    if (text) {
      nextStep = { position, type: 'text', text }
    } else if (image && !image.viewOnce) {
      const bytes = await downloadMedia(image, 'image')
      fs.mkdirSync(mediaDir, { recursive: true })
      const file = position + '-' + randomUUID() + '.jpg'
      fs.writeFileSync(path.join(mediaDir, file), bytes, { mode: 0o600 })
      nextStep = { position, type: 'image', file, mimetype: image.mimetype || 'image/jpeg', caption: image.caption || '' }
    } else if (video && !video.viewOnce) {
      const bytes = await downloadMedia(video, 'video')
      fs.mkdirSync(mediaDir, { recursive: true })
      const file = position + '-' + randomUUID() + '.mp4'
      fs.writeFileSync(path.join(mediaDir, file), bytes, { mode: 0o600 })
      nextStep = { position, type: 'video', file, mimetype: video.mimetype || 'video/mp4', caption: video.caption || '' }
    } else {
      return reply('Envie um texto após o número ou responda a uma foto/vídeo com .ordemhack ' + position + '.')
    }

    const existing = store.steps.find(step => step.position === position)
    if (existing) removeOldMedia(existing)
    store.steps = store.steps.filter(step => step.position !== position)
    store.steps.push(nextStep)
    store.steps.sort((a, b) => a.position - b.position)
    saveStore(store)
    return reply('✅ Etapa ' + position + ' salva como ' + stepLabel(nextStep) + '. Use .ordemhack para conferir a sequência.')
  }

  if (command === 'hack') {
    const steps = [...store.steps].sort((a, b) => a.position - b.position)
    if (!steps.length) return reply('A sequência está vazia. Cadastre as etapas com .ordemhack primeiro.')
    if (running.has(from)) return reply('Já existe uma sequência .hack sendo enviada neste privado.')
    running.add(from)
    let currentPosition = steps[0].position
    try {
      for (let index = 0; index < steps.length; index++) {
        const step = steps[index]
        currentPosition = step.position
        if (step.type === 'text') {
          await sock.sendMessage(from, { text: step.text })
        } else {
          if (!step.file || path.basename(step.file) !== step.file) throw Error('Arquivo de mídia inválido na etapa ' + step.position + '.')
          const bytes = fs.readFileSync(path.join(mediaDir, step.file))
          const payload = step.type === 'image'
            ? { image: bytes, mimetype: step.mimetype || 'image/jpeg', ...(step.caption ? { caption: step.caption } : {}) }
            : { video: bytes, mimetype: step.mimetype || 'video/mp4', ...(step.caption ? { caption: step.caption } : {}) }
          await sock.sendMessage(from, payload)
        }
        if (index < steps.length - 1) await sleep(store.intervalSeconds * 1000)
      }
      return
    } catch (error) {
      console.error('[HACK] Falha ao enviar sequência:', error)
      return
    } finally {
      running.delete(from)
    }
  }
}
