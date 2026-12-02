module.exports = {
name: 'sair',
description: 'Faz o bot sair do grupo atual (.botsair)',
category: 'dono',
aliases: ['leave', 'botsair'],
async execute({ columbina, from, reply, isGroup, isDono }) {
if (!isDono) return reply('❌ Apenas o dono pode usar este comando!')
if (!isGroup || !from?.endsWith('@g.us')) return reply('❌ Este comando só pode ser usado em grupos!')
await reply('👋 BOT PANELEIRO saindo deste grupo. Até mais!')
try { await columbina.groupLeave(from) } catch (e) {
 console.error('Falha ao sair do grupo:', e?.message || 'Erro desconhecido')
 return reply('❌ Não foi possível sair do grupo. Confira o console.')
}
}
}