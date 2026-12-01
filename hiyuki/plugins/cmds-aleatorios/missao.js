const { members, match } = require('../../arquivos/js/resenhaMembros')
const progresso = require('../../arquivos/js/progressoJogadores')

module.exports = {
  name: 'missao',
  aliases: ['missaohoje'],
  description: 'Mostra sua missão diária no grupo.',
  async execute(c) {
    if (!c.isGroup) return c.reply('As missões são por grupo. Use o comando dentro de um grupo.')
    const jogador = await match(c, await members(c), c.sender)
    if (!jogador) return c.reply('Não consegui identificar seu perfil neste grupo.')
    const p = progresso.profile(c.from, jogador.id)
    return c.reply('🎯 *SUA MISSÃO DE HOJE*\n\n' + p.mission.title + '\n' +
      (p.mission.done ? '✅ Concluída! Você ganhou 1 estrela.' : '⬜ Ainda não concluída. Recompensa: ⭐ 1 estrela.') +
      '\n\nEstrelas: ' + p.stats.stars + '\nVeja suas medalhas com ' + c.prefix + 'conquistas.')
  }
}
