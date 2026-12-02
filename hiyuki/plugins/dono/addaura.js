const {wrap}=require('../../arquivos/js/moedaGrupo')
const {members,match,quotedMentions,tag}=require('../../arquivos/js/resenhaMembros')
const game=require('../../arquivos/js/auraJogo')
module.exports={name:'addaura',description:'Proprietários: adiciona aura. Ex.: .addaura eu 500 ou .addaura @pessoa 500',async execute(c){
 c=wrap(c);
 if(!c.isDono&&!c.isGroupDelegate)return c.reply('Exclusivo do dono ou do responsável deste grupo.')
 if(!c.isGroup)return c.reply('Só em grupos.')
 const marked=await quotedMentions(c),amounts=c.args.filter(x=>/^\d+$/.test(x))
 const self=marked.length===0&&c.args.length===2&&c.args[0].toLowerCase()==='eu'&&/^\d+$/.test(c.args[1]);
 if((!self&&marked.length!==1)||amounts.length!==1)return c.reply('Use '+c.prefix+'addaura eu 500 ou '+c.prefix+'addaura @pessoa 500.')
 const rows=await members(c),p=await match(c,rows,self?c.sender:marked[0])
 if(!p)return c.reply('Pessoa não encontrada no grupo.')
 const r=game.addAura(c.from,p.id,Number(amounts[0]))
 if(r.error)return c.reply(r.error)
 return c.columbina.sendMessage(c.from,{text:'⚡ '+tag(p.id)+' recebeu *'+r.amount.toLocaleString('pt-BR')+' aura*.\nSaldo atual: '+r.score.toLocaleString('pt-BR')+' aura.',mentions:[p.id]},{quoted:c.info})
}}
