module.exports = {
  name: 'modalert',
  aliases: ['avisoadmin'],
  description: 'Avisa os administradores após três infrações em dez minutos.',
  execute: c => require('../../arquivos/js/moderacao').configure(c, 'modalert')
}
