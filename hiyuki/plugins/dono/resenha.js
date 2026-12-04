module.exports = {
name: 'resenha',
description: 'Ativa/desativa o modo resenha no grupo',
category: 'dono',
aliases: ['modoresenha'],
async execute({ columbina, from, info, args, q, reply, isGroup, isDono, isGroupDelegate, commandManager, prefix }) {
if (!isDono && !isGroupDelegate) return reply('❌ Apenas o dono ou responsável deste grupo pode usar este comando!')
if (!isGroup) return reply('❌ Este comando só pode ser usado em grupos!')
const action = String(args[0] || '').toLowerCase()
if (['on', '1', 'ativar', 'ligar'].includes(action)) {
commandManager.setResenhaAtiva(from, true)
return reply('✅ Modo resenha ATIVADO neste grupo!\n\nTodos os comandos da pasta resenha agora estão disponíveis!')
} else if (['off', '0', 'desativar', 'desligar'].includes(action)) {
commandManager.setResenhaAtiva(from, false)
return reply('❌ Modo resenha DESATIVADO neste grupo!')
} else {
const status = commandManager.isResenhaAtiva(from) ? 'ATIVADO' : 'DESATIVADO'
return reply(`📊 Status do modo resenha: ${status}\n\nUse:\n${prefix}resenha ligar - Ativar\n${prefix}resenha desligar - Desativar`)
}
}
}
