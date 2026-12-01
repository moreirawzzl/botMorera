const {resolveTarget,nickname}=require('../../arquivos/js/chamada')
const {members,match,quotedMentions,tag}=require('../../arquivos/js/resenhaMembros')
const scores=require('../../arquivos/js/rankingCorno')
const clock=timestamp=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'}).format(new Date(timestamp)).replace(',',' às')
module.exports={
 name:'corno',
 description:'Desafio de corno: 50% de chance de dar 1 ponto ao marcado ou receber 1. Intervalo de 5 min. Ex.: .corno @pessoa',
 async execute(c){
  if(!c.isGroup)return c.reply('O comando só pode ser usado em grupos.')
  const marked=await quotedMentions(c)
  const rows=await members(c),a=await match(c,rows,c.sender),selected=await resolveTarget(c,rows,marked,c.rawArgs||c.q),b=selected.row
 if(selected.error)return c.reply(selected.error)
 if(!b)return c.reply('Marque uma pessoa ou informe o apelido cadastrado na chamada.')
  if(!a||!b)return c.reply('Marque um participante atual deste grupo.')
  const r=scores.duel(c.from,a.id,b.id)
  if(r.error==='cooldown')return c.reply('⏳ Próxima tentativa liberada em '+clock(r.next)+' (horário de Brasília).')
  if(r.error)return c.reply(r.error)
  const brand=String(c.brand?.name||'BOT PANELEIRO').replace(/[\r\n*_~\x60]/g,'').slice(0,60)
  const label=row=>{const nick=nickname(c,[row.id,...row.aliases]);return nick?nick.replace(/[*_~`]/g,'')+' ('+tag(row.id)+')':tag(row.id)}
 const text='╭─ *'+brand+'*\n│ 🐂 Duelo de corno • 50/50\n╰────────────\n\n'+(r.success?'🎯 *DEU CERTO!*':'🔄 *O FEITIÇO VIROU CONTRA O FEITICEIRO!*')+'\n\n'+(r.success?label(a)+' deu *1 ponto de corno* para '+label(b)+'.':label(a)+' recebeu *1 ponto de corno* na própria tentativa!')+'\n\n▸ '+label(a)+': '+r.attacker.toLocaleString('pt-BR')+' ponto(s)\n▸ '+label(b)+': '+r.target.toLocaleString('pt-BR')+' ponto(s)\n\n⏳ Próxima tentativa: '+clock(r.next)+' (Brasília).'
  return c.columbina.sendMessage(c.from,{text,mentions:[a.id,b.id]},{quoted:c.info})
 }
}
