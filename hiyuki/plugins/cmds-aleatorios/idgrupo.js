module.exports = {
  name: 'idgrupo',
  description: 'Mostra o ID do grupo atual.',
  async execute(c) {
    if (!c.isGroup || !c.from?.endsWith('@g.us')) {
      return c.reply('Use este comando dentro de um grupo.')
    }

    return c.reply('🆔 ID deste grupo: ' + c.from)
  }
}
