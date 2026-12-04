const state=require('../../arquivos/js/paneleiro-novidades-state')
const cooldown=5*60000
module.exports={name:'hidetag',description:'Envia um aviso com menções silenciosas a todos (administradores; intervalo de 5 min).',aliases:['marcarsilencioso'],async execute(c){
 if(!c.isGroup||(!c.isAdm&&!c.isDono))return c.reply('Somente administradores do grupo.')
 const text=String(c.q||'').trim()
 if(!text||text.length>1500)return c.reply('Use '+c.prefix+'hidetag mensagem (até 1500 caracteres).')
 const participants=c.groupMembers||[]
 const ids=[...new Set(participants.map(m=>String(m.id||m.lid||m.phoneNumber||'').replace(/:\d+@/,'@')).filter(id=>/^\d+@(lid|s\.whatsapp\.net)$/.test(id)))]
 if(!ids.length)return c.reply('Não consegui consultar os membros.')
 const data=state.read(),g=state.group(data,c.from),now=Date.now()
 if(g.tagAt&&now-g.tagAt<cooldown)return c.reply('Aguarde '+Math.ceil((g.tagAt+cooldown-now)/60000)+' min para marcar novamente.')
 g.tagAt=now;state.save(data)
 return c.columbina.sendMessage(c.from,{text,mentions:ids},{quoted:c.info})
}}
