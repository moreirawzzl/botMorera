const recent = new Map()
module.exports = {
  name: 'votarsugestao',
  aliases: ['votarideia'],
  description: 'Publica uma ideia no grupo para votação.',
  async execute(c) {
    const idea = (c.q || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (!c.isGroup) return c.reply('Envie sugestões dentro de um grupo para que todos possam votar.')
    if (idea.length < 5 || idea.length > 180) return c.reply('Escreva uma sugestão de 5 a 180 caracteres. Ex.: ' + c.prefix + 'sugestao Adicionar um quiz de música.')
    const key = c.from + '/' + c.sender
    const wait = (recent.get(key) || 0) + 60_000 - Date.now()
    if (wait > 0) return c.reply('Aguarde ' + Math.ceil(wait / 1000) + ' segundos antes de publicar outra sugestão.')
    recent.set(key, Date.now())
    if (recent.size > 4000) recent.delete(recent.keys().next().value)
    return c.columbina.sendMessage(c.from, {
      poll: { name: '💡 Sugestão: ' + idea, values: ['Apoio 👍', 'Não apoio 👎'], selectableCount: 1 }
    }, { quoted: c.info })
  }
}
