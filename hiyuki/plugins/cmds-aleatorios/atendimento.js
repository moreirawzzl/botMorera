const atendimento = require('../../arquivos/js/atendimento-flow.cjs')

module.exports = {
  name: 'atendimento',
  aliases: ['suporte'],
  description: 'Inicia um fluxo privado de atendimento, vendas, agendamento ou FAQ.',
  execute(c) {
    if (c.isGroup) return c.reply('Para proteger sua conversa, use ' + (c.prefix || '.') + 'atendimento no privado do bot.')
    const action = String(c.q || '').trim().toLocaleLowerCase('pt-BR')
    if (['cancelar', 'encerrar', 'sair'].includes(action)) {
      const existed = atendimento.cancel(c.from)
      return c.reply(existed ? 'Atendimento encerrado.' : 'Não há atendimento em andamento.')
    }
    return c.reply(atendimento.start(c.from))
  },
}
