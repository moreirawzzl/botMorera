const { members, match } = require('../../arquivos/js/resenhaMembros')
const progresso = require('../../arquivos/js/progressoJogadores')

module.exports = {
  name: 'conquistas',
  aliases: ['medalhas'],
  description: 'Mostra suas medalhas, estatísticas e estrelas neste grupo.',
  async execute(c) {
    if (!c.isGroup) return c.reply('As conquistas são por grupo. Use o comando dentro de um grupo.')
    const jogador = await match(c, await members(c), c.sender)
    if (!jogador) return c.reply('Não consegui identificar seu perfil neste grupo.')
    const p = progresso.profile(c.from, jogador.id)
    const earned = p.achievements.filter(item => item.unlocked)
    const next = p.achievements.filter(item => !item.unlocked).slice(0, 3)
    return c.reply('🏅 *SUAS CONQUISTAS*\n\n' +
      (earned.length ? earned.map(item => '🏅 ' + item.title).join('\n') : 'Você ainda não desbloqueou medalhas.') +
      '\n\n🎮 Quiz vencidos: ' + p.stats.quizWins + '\n🔤 Forcas vencidas: ' + p.stats.forcaWins +
      '\n🎁 Resgates diários: ' + p.stats.dailyClaims + '\n🖼️ Figurinhas salvas: ' + p.stats.stickersSaved +
      '\n⭐ Estrelas de missão: ' + p.stats.stars +
      (next.length ? '\n\nPróximas medalhas:\n' + next.map(item => '▫️ ' + item.title + ' — ' + item.description).join('\n') : ''))
  }
}
