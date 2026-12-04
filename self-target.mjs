const selfWord=v=>/^@?eu$/i.test(v||'')
const jid=v=>typeof v==='string'?v.replace(/:\d+@/,'@'):''
const valid=v=>/^\d+@(s\.whatsapp\.net|lid)$/.test(v)
const single=new Set(['perfil','pontos','corno','roubar','roubaraura','rouboaura','furtaraura','distribuiraura','tribunal','avalie','ban','promover','rebaixar','abracar','beijar','jantar','cafune','cutucar','morder','lamber','hi5','maodemao','derrubar','glomp','cocegas','encarar','brindar','desculpar','beijarmao','amar','lutar','matar','socar','tapa','desviar','batalha','duelojjk','velha'])
const amount=new Set(['addaura','tiraraura','addpontos','tirarpontos','addpontocorno','tirarpontocorno','apostarauravelha'])
const options=new Set(['mute','unmute','off','on','limites','add'])
export function selfSlot(command,args){
 const first=(args[0]||'').toLowerCase()
 if(single.has(command))return args.length===1&&selfWord(first)?0:-1
 if(amount.has(command))return args.length===2&&selfWord(args[0])&&/^\d+$/.test(args[1])?0:args.length===2&&selfWord(args[1])&&/^\d+$/.test(args[0])&&['addpontocorno','tirarpontocorno','addpontos','tirarpontos','apostarauravelha'].includes(command)?1:-1
 if(options.has(command))return selfWord(args[0])?0:-1
 if(['chamadaadd','chamadadel'].includes(command))return selfWord(args[1])?1:-1
 if(command==='premium'&&['add','remove'].includes(first))return selfWord(args[1])?1:-1
 if(command==='perm'&&['add','remover'].includes(first))return selfWord(args[1])?1:-1
 return -1
}
const distinct=new Set(['corno','roubar','roubaraura','rouboaura','furtaraura','velha','apostarauravelha','batalha','duelojjk'])
export function selfTarget(command,ctx,normalize=x=>x){
 const index=selfSlot(command,ctx.args||[])
 if(index<0)return {ctx}
 if(distinct.has(command))return {error:'Esse desafio precisa de outro jogador. Marque outra pessoa.'}
 if(command==='add')return {error:ctx.isGroup?'Você já está neste grupo.':'Use o comando dentro de um grupo.'}
 const sender=jid(ctx.sender)
 if(!valid(sender))return {error:'Não consegui identificar seu usuário.'}
 const info=ctx.info,m=normalize(info.message)||{},existing=m.extendedTextMessage?.contextInfo||m.imageMessage?.contextInfo||m.videoMessage?.contextInfo||{}
 // Explicit real mentions are never silently replaced by a different target.
 if((existing.mentionedJid||[]).some(x=>jid(x)!==sender))return {error:'Use eu ou uma menção, não os dois ao mesmo tempo.'}
 // A command explicitly targeting oneself takes precedence over a quoted message.
 // Do not mutate the original WhatsApp event or its key; only adapt the parser view.
 const context={...existing,mentionedJid:[sender]}
 delete context.participant;delete context.quotedMessage;delete context.stanzaId;delete context.remoteJid
 const text=m.extendedTextMessage?.text||m.conversation||m.imageMessage?.caption||m.videoMessage?.caption||''
 const commandMessage={...m};delete commandMessage.conversation;
 commandMessage.extendedTextMessage={...m.extendedTextMessage,text,contextInfo:context}
 const args=[...ctx.args],mention='@'+sender.split('@')[0];args[index]=mention
 let n=-1
 const raw=String(ctx.rawArgs??ctx.q??'').replace(/\S+/g,word=>++n===index?mention:word)
 return {ctx:{...ctx,args,q:args.join(' '),rawArgs:raw,info:{...info,message:commandMessage}}}
}

