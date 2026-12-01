const {resolveTarget,nickname}=require('../../arquivos/js/chamada')
const {wrap}=require('../../arquivos/js/moedaGrupo')
const {members,match,quotedMentions,tag}=require('../../arquivos/js/resenhaMembros')
const game=require('../../arquivos/js/auraJogo')
const horarioLiberacao=timestamp=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'}).format(new Date(timestamp)).replace(',',' às')
module.exports={name:'roubar',aliases:['roubaraura','rouboaura','furtaraura'],description:'Tenta roubar aura de um membro marcado. Chance de 65%; intervalo de 5 minutos.',async execute(c){
 c=wrap(c);
 if(!c.isGroup)return c.reply('Só em grupos.')
 const marked=await quotedMentions(c)
 const rows=await members(c),a=await match(c,rows,c.sender),selected=await resolveTarget(c,rows,marked,c.rawArgs||c.q),b=selected.row
 if(selected.error)return c.reply(selected.error)
 if(!b)return c.reply('Marque uma pessoa ou informe o apelido cadastrado na chamada.')
 if(!a||!b)return c.reply('Não consegui identificar os jogadores.')
 const r=game.steal(c.from,a.id,b.id)
 if(r.error==='cooldown')return c.reply('⏳ Você poderá usar o '+c.prefix+'roubar novamente em '+horarioLiberacao(r.next)+' (horário de Brasília).')
 if(r.error)return c.reply(r.error)
 const label=row=>{const nick=nickname(c,[row.id,...row.aliases]);return nick?nick.replace(/[*_~`]/g,'')+' ('+tag(row.id)+')':tag(row.id)}
 const text=(r.success?'⚡ *ROUBO DE AURA BEM-SUCEDIDO!*':'💀 *ROUBO DE AURA FRACASSADO!*')+'\n\n'+label(a)+(r.success?' roubou ':' perdeu ')+'*'+r.amount+' aura* '+(r.success?'de ':'para ')+label(b)+'.\n\n'+label(a)+': '+r.attacker.toLocaleString('pt-BR')+' aura\n'+label(b)+': '+r.target.toLocaleString('pt-BR')+' aura\n\nPróxima tentativa liberada em '+horarioLiberacao(r.next)+' (horário de Brasília).'
 return c.columbina.sendMessage(c.from,{text,mentions:[a.id,b.id]},{quoted:c.info})
}}
