const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const progresso = require('../../arquivos/js/progressoJogadores')

const root = path.resolve(__dirname, '../../database/colecao-figurinhas')
const indexFile = path.resolve(__dirname, '../../database/colecao-figurinhas.json')
const maxBytes = 500 * 1024
const maxItems = 20
const ownerKey = id => createHash('sha256').update(String(id)).digest('hex')
const themeKey = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

function read() {
  try { return JSON.parse(fs.readFileSync(indexFile, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error }
}

function save(data) {
  fs.mkdirSync(path.dirname(indexFile), { recursive: true })
  fs.writeFileSync(indexFile + '.tmp', JSON.stringify(data))
  fs.renameSync(indexFile + '.tmp', indexFile)
}

function stickerPath(key, id) {
  if (!/^[a-f0-9]{64}$/.test(key) || !/^[a-f0-9-]{36}$/.test(id)) throw Error('Figurinha inválida.')
  return path.join(root, key, id + '.webp')
}

async function quotedSticker(c) {
  const { normalizeMessageContent, downloadContentFromMessage } = await import('@whiskeysockets/baileys')
  const message = normalizeMessageContent(c.info.message)
  const context = message?.extendedTextMessage?.contextInfo || message?.imageMessage?.contextInfo || {}
  const quoted = normalizeMessageContent(context.quotedMessage)
  const sticker = quoted?.stickerMessage
  if (!sticker || sticker.viewOnce) return null
  if (Number(sticker.fileLength) > maxBytes) throw Error('A figurinha passa do limite de 500 KB.')
  const chunks = []
  let size = 0
  for await (const chunk of await downloadContentFromMessage(sticker, 'sticker')) {
    size += chunk.length
    if (size > maxBytes) throw Error('A figurinha passa do limite de 500 KB.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

module.exports = {
  name: 'colecaofig',
  aliases: ['figfavoritas', 'colecaofigurinhas'],
  description: 'Salva e organiza suas figurinhas favoritas por tema.',
  async execute(c) {
    const [action = 'ajuda', ...rest] = c.args
    const owner = ownerKey(c.sender || c.from)
    const data = read()
    const items = data[owner] || (data[owner] = [])
    const usage = '📁 *COLEÇÃO DE FIGURINHAS*\n\nResponda a uma figurinha com ' + c.prefix + 'colecaofig salvar [tema]\n' +
      c.prefix + 'colecaofig lista [tema]\n' + c.prefix + 'colecaofig enviar <número>\n' +
      c.prefix + 'colecaofig remover <número>\n' + c.prefix + 'colecaofig apagar confirmar'

    if (['ajuda', 'help'].includes(action.toLowerCase())) return c.reply(usage)

    if (action.toLowerCase() === 'salvar') {
      if (items.length >= maxItems) return c.reply('Sua coleção chegou ao limite de ' + maxItems + ' figurinhas. Remova uma antes de salvar outra.')
      let bytes
      try { bytes = await quotedSticker(c) }
      catch (error) { return c.reply(error.message || 'Não consegui baixar essa figurinha.') }
      if (!bytes) return c.reply('Responda a uma figurinha com ' + c.prefix + 'colecaofig salvar [tema].')
      const theme = rest.join(' ').replace(/[\r\n|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24) || 'sem tema'
      const id = randomUUID()
      const folder = path.join(root, owner)
      const file = stickerPath(owner, id)
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(file + '.tmp', bytes)
      fs.renameSync(file + '.tmp', file)
      items.push({ id, theme, savedAt: Date.now() })
      save(data)
      const result = progresso.record(c.from, c.sender || c.from, 'sticker_saved')
      return c.reply('✅ Figurinha salva no tema *' + theme + '* (' + items.length + '/' + maxItems + ').' +
        (result.missionCompleted ? '\n⭐ Missão diária concluída: +1 estrela!' : '')+
        (result.newAchievements.length ? '\n🏅 Nova conquista: ' + result.newAchievements.map(x => x.title).join(', ') : ''))
    }

    if (['lista', 'listar'].includes(action.toLowerCase())) {
      const filter = themeKey(rest.join(' '))
      const rows = items.map((item, index) => ({ item, index: index + 1 }))
        .filter(row => !filter || themeKey(row.item.theme) === filter)
      return c.reply(rows.length
        ? '🖼️ *SUA COLEÇÃO*\n\n' + rows.map(row => row.index + '. ' + row.item.theme).join('\n') +
          '\n\nEnvie com ' + c.prefix + 'colecaofig enviar <número>.'
        : 'Não há figurinhas' + (filter ? ' no tema *' + rest.join(' ') + '*' : ' salvas') + '.')
    }

    if (action.toLowerCase() === 'enviar') {
      const number = Number(rest[0])
      const item = Number.isInteger(number) && number > 0 ? items[number - 1] : null
      if (!item) return c.reply('Número inválido. Use ' + c.prefix + 'colecaofig lista.')
      const file = stickerPath(owner, item.id)
      if (!fs.existsSync(file)) return c.reply('O arquivo desta figurinha não está mais na coleção.')
      return c.columbina.sendMessage(c.from, { sticker: fs.readFileSync(file) }, { quoted: c.info })
    }

    if (action.toLowerCase() === 'remover') {
      const number = Number(rest[0])
      if (!Number.isInteger(number) || number < 1 || number > items.length) return c.reply('Número inválido. Use ' + c.prefix + 'colecaofig lista.')
      const [item] = items.splice(number - 1, 1)
      const file = stickerPath(owner, item.id)
      if (fs.existsSync(file)) fs.unlinkSync(file)
      if (items.length) data[owner] = items
      else delete data[owner]
      save(data)
      return c.reply('Figurinha removida da sua coleção.')
    }

    if (action.toLowerCase() === 'apagar') {
      if (rest[0]?.toLowerCase() !== 'confirmar') return c.reply('Isso apaga sua coleção. Confirme com ' + c.prefix + 'colecaofig apagar confirmar.')
      const folder = path.join(root, owner)
      if (fs.existsSync(folder)) fs.rmSync(folder, { recursive: true, force: true })
      delete data[owner]
      save(data)
      return c.reply('Sua coleção foi apagada.')
    }

    return c.reply(usage)
  }
}
