const fs=require('node:fs'),path=require('node:path')
const file=path.resolve(__dirname,'../../database/moderacao.json')
const norm=id=>String(id||'').trim().replace(/:\d+@/,'@').toLowerCase()
const valid=id=>/^\d+@(s\.whatsapp\.net|lid)$/.test(id)
const ids=p=>[...new Set([p?.id,p?.jid,p?.lid,p?.phoneNumber].map(norm).filter(valid))]
const intersects=(a,b)=>a.some(x=>b.includes(x))
async function resolveIds(sock,values){const out=[...new Set(values)];for(const id of values){try{const map=sock.signalRepository?.lidMapping;const linked=norm(await (id.endsWith('@lid')?map?.getPNForLID?.(id):map?.getLIDForPN?.(id)));if(valid(linked)&&!out.includes(linked))out.push(linked)}catch{}}return out}
const hasLink=text=>/(?:https?:\/\/|www\.)\S+|(?:chat\.whatsapp\.com|wa\.me|t\.me)\/|(?<![\w@])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::\d{2,5})?(?:[/?#][^\s]*)?/iu.test(String(text||'').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu,''))
function mentionsAll(m){
 const queue=[m?.message||{}],seen=new Set()
 const wrappers=new Set(['ephemeralMessage','viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension','documentWithCaptionMessage','editedMessage','associatedChildMessage','groupStatusMessage','groupStatusMessageV2'])
 while(queue.length&&seen.size<32){
  const current=queue.pop()
  if(!current||typeof current!=='object'||seen.has(current))continue
  seen.add(current)
  if(current.groupMentionedMessage||Number(current.contextInfo?.nonJidMentions)>0)return true
  for(const [key,value] of Object.entries(current)){
   if(!value||typeof value!=='object'||key==='contextInfo'||key==='quotedMessage')continue
   if(wrappers.has(key))queue.push(value.message||value)
   else if(key.endsWith('Message'))queue.push(value)
  }
 }
 return false
}
function createModeration({load=()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){if(e.code!=='ENOENT')console.error('Moderacao:',e.message);return {}}},write=next=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file)},now=Date.now}={}){
 let settings=load()
 if(!settings||typeof settings!=='object'||Array.isArray(settings))settings={}
 const storedStrikes=settings._linkStrikes&&typeof settings._linkStrikes==='object'?settings._linkStrikes:{}
 const linkStrikes=new Map(Object.entries(storedStrikes).filter(([,entry])=>entry&&Number.isInteger(entry.count)&&entry.count>0&&entry.count<=3&&Number.isFinite(entry.at)&&entry.at<=now()&&now()-entry.at<86_400_000))
 const flood=new Map(),seen=new Map(),violations=new Map(),userQueues=new Map(),adminAlerts=new Map(),warnings=new Map(),metadata=new Map(),removals=new Map()
 function save(jid,s){const next={...settings,[jid]:s};write(next);settings=next}
 function persistLinkStrikes(){try{const next={...settings,_linkStrikes:Object.fromEntries(linkStrikes)};write(next);settings=next}catch(error){console.warn('Moderação: não foi possível salvar as tentativas de link:',error.message)}}
 function effective(jid,brand){
  let local=settings[jid]||{},overrides={...(local.overrides||{})},changed=false
  const out={...local,customization:brand?.customization}
  for(const type of ['antilink','antiflood','antitodos']){
   const panel=brand?.[type]
   if(typeof panel!=='boolean')continue
   const override=overrides[type]
   if(override&&override.panel===panel)out[type]=override.value
   else{
    out[type]=panel
    if(override){delete overrides[type];changed=true}
   }
  }
  if(changed)save(jid,{...local,overrides})
  return out
 }
 function rules(jid,brand){const s=effective(jid,brand);return {antilink:Boolean(s.antilink),antiflood:Boolean(s.antiflood),antitodos:Boolean(s.antitodos)}}
 function configure(c,type){
  if(!c.isGroup||!c.isAdm)return c.reply('Somente administradores do grupo.')
  const action=(c.args?.[0]||'').toLowerCase(),current=effective(c.from,c.brand)
  if(!['on','off'].includes(action))return c.reply(type+': '+(current[type]?'ligado':'desligado')+'. Use '+c.prefix+type+' on/off.')
  if(action==='on'&&type!=='modalert'&&c.isBotAdm===false)return c.reply('Promova o bot a administrador antes de ativar esta proteção.')
  const local=settings[c.from]||{},value=action==='on',overrides={...(local.overrides||{})}
  if(typeof c.brand?.[type]==='boolean')overrides[type]={panel:c.brand[type],value}
  else delete overrides[type]
  save(c.from,{...local,[type]:value,overrides})
  const status=value?(type==='modalert'?'ligado.':type==='antitodos'?'ligado. Mensagens com menção a todos serão apagadas; o bot precisa ser administrador.':type==='antilink'?'ligado. Links fora dos comandos compatíveis serão apagados; a remoção ocorre na terceira infração, após dois avisos. A contagem zera depois de 24 horas sem novos links.':'ligado. A 7ª mensagem em até 8 segundos será apagada e o membro removido; o bot precisa ser administrador.'):'desligado.'
  return c.reply(type+' '+status)
 }
 function seed(jid,participants){
  if(!Array.isArray(participants))return
  metadata.set(jid,{participants,expires:now()+120_000});if(metadata.size>500)metadata.delete(metadata.keys().next().value)
 }
 function invalidate(jid){metadata.delete(jid)}
 async function members(sock,jid,refresh=false){
  const cached=metadata.get(jid)
  if(!refresh&&cached?.expires>now())return cached.participants
  if(cached?.pending)return cached.pending
  const pending=Promise.resolve().then(()=>sock.groupMetadata(jid)).then(meta=>{
   if(!Array.isArray(meta?.participants))throw Error('Metadados inválidos')
   seed(jid,meta.participants);return meta.participants
  }).catch(e=>{if(metadata.get(jid)?.pending===pending)metadata.delete(jid);throw e})
  metadata.set(jid,{pending});return pending
 }
 async function silence(c,on){
  if(!c.isGroup||!c.isAdm)return c.reply('Somente administradores podem calar ou liberar membros.')
  const local=settings[c.from]||{},list=Array.isArray(local.silenced)?local.silenced:[]
  const ctx=c.info?.message?.extendedTextMessage?.contextInfo||c.info?.message?.imageMessage?.contextInfo||{}
  const target=norm(ctx.mentionedJid?.[0]||ctx.participant)
  if(!valid(target))return c.reply('Marque uma pessoa ou responda a uma mensagem com '+c.prefix+(on?'calar':'descalar')+'.')
  const participants=c.groupMembers||[],targetIds=await resolveIds(c.columbina||{},[target]),member=participants.find(p=>intersects(ids(p),targetIds))
  const aliases=member?[...new Set([...ids(member),...targetIds])]:targetIds
  if(on){
   if(c.isBotAdm===false)return c.reply('Promova o bot a administrador para apagar mensagens.')
   if(!member)return c.reply('Não encontrei esse membro no grupo.')
   const protectedIds=[c.botNumber,c.columbina?.user?.id,c.columbina?.user?.lid,...(c.donosJid||[])].map(norm)
   if(member.admin||intersects(aliases,protectedIds))return c.reply('Não é possível calar administradores ou o bot.')
   if(list.some(row=>intersects(row,aliases)))return c.reply('Essa pessoa já está calada neste grupo.')
   save(c.from,{...local,silenced:[...list,aliases]});seed(c.from,participants)
   return c.reply('🔇 Membro calado. As próximas mensagens dele serão apagadas neste grupo. Use '+c.prefix+'descalar para liberar.')
  }
  const next=list.filter(row=>!intersects(row,aliases))
  if(next.length===list.length)return c.reply('Esse membro não está calado.')
  save(c.from,{...local,silenced:next});return c.reply('🔊 Membro liberado.')
 }
 async function inspect(sock,m,text,brand,protectedIds=[],linkCommandAllowed=false,onRemoved){
  const jid=m.key?.remoteJid
  if(!jid?.endsWith('@g.us')||m.key.fromMe||!m.key.id)return false
  const s=effective(jid,brand),silenced=Array.isArray(s.silenced)?s.silenced:[]
  if(!s.antilink&&!s.antiflood&&!s.antitodos&&!silenced.length)return false
  const author=[m.key.participant,m.key.participantAlt].map(norm).filter(valid)
  if(!author.length)return false
  const key=jid+'/'+m.key.id,t=now()
  if(seen.has(key))return seen.get(key)
  const queueKey=jid+'/'+(author.find(x=>x.endsWith('@s.whatsapp.net'))||author[0])
  const previous=userQueues.get(queueKey)||Promise.resolve()
  const operation=previous.catch(()=>{}).then(async()=>{
   let participants,member
   // Count floods locally; consult group metadata only when deletion may be required.
   const aliases=await resolveIds(sock,author)
   const cached=metadata.get(jid)
   if(cached?.expires>now()){participants=cached.participants;member=participants.find(p=>intersects(ids(p),aliases))}
   const identity=member?[...new Set([...ids(member),...aliases])]:aliases
   const stable=identity.find(x=>x.endsWith('@s.whatsapp.net'))||identity[0]
   const fkey=jid+'/'+stable
   const muted=silenced.some(row=>intersects(row,identity)||intersects(row,author))
   const link=s.antilink&&!linkCommandAllowed&&hasLink(text)
   const mentionAll=s.antitodos&&mentionsAll(m)
   let a=(flood.get(fkey)||[]).filter(x=>t-x<8000)
   if(s.antiflood){a.push(t);flood.set(fkey,a.slice(-8));if(flood.size>4000)flood.delete(flood.keys().next().value)}
   const floodHit=s.antiflood&&a.length>=7
   if(!muted&&!link&&!floodHit&&!mentionAll)return false
   const linkEntry=linkStrikes.get(fkey)
   const previousLinkStrikes=linkEntry&&t-linkEntry.at<86_400_000?linkEntry.count:0
   const nextLinkStrike=link?Math.min(previousLinkStrikes+1,3):0
   const linkKick=link&&nextLinkStrike>=3
   // Expulsion is consequential: confirm current membership and privileges before acting.
   const punish=Boolean(linkKick||floodHit)
   participants=punish?await members(sock,jid,true):participants||await members(sock,jid)
   member=participants.find(p=>intersects(ids(p),aliases))
   const self=await resolveIds(sock,[sock.user?.id,sock.user?.lid,sock.user?.phoneNumber].map(norm).filter(valid))
   const owners=await resolveIds(sock,protectedIds.map(norm).filter(valid))
   if(!member||member.admin||intersects(ids(member),[...self,...owners]))return false
   const deletionWarningKey='delete/'+jid+'/'+fkey
   const warnDeletion=async()=>{
    if(t-(warnings.get(deletionWarningKey)??-Infinity)<60000)return
    warnings.set(deletionWarningKey,t);if(warnings.size>4000)warnings.delete(warnings.keys().next().value)
    await sock.sendMessage(jid,{text:'⚠️ Detectei uma infração, mas não consegui apagar a mensagem. Verifique se o bot tem permissão de administrador neste grupo.'}).catch(()=>{})
   }
   const botIsAdmin=participants.some(p=>p.admin&&intersects(ids(p),self))
   if(!botIsAdmin){await warnDeletion();return true}
   const removedMessage=await sock.sendMessage(jid,{delete:m.key}).then(()=>true).catch(e=>{console.warn('Moderação: falha ao apagar mensagem:',e.message);return false})
   if(!removedMessage){await warnDeletion();return true}
   if(link){linkStrikes.set(fkey,{count:nextLinkStrike,at:t});if(linkStrikes.size>4000)linkStrikes.delete(linkStrikes.keys().next().value);persistLinkStrikes()}
   if(!punish){
    if(link)await sock.sendMessage(jid,{text:(s.customization?.linkWarning||'⚠️ Links não são permitidos neste grupo.')+'\nTentativa '+nextLinkStrike+'/3. Na terceira tentativa, a pessoa será removida do grupo.'}).catch(()=>{})
    if(removedMessage&&mentionAll)await sock.sendMessage(jid,{text:s.customization?.mentionAllWarning||'⚠️ Não é permitido mencionar todos os membros neste grupo.'},{quoted:m}).catch(()=>{})
    return true
   }
   const reason=linkKick?'link':'flood',violationKey=fkey+'/'+reason,windowMs=600000
   const target=norm(member.id)||ids(member)[0]
   if(!valid(target))return true
   const removalKey=jid+'/'+target
   if(removals.has(removalKey)){await removals.get(removalKey);return true}
   const warning=linkKick?(s.customization?.linkWarning||'⚠️ Links não são permitidos neste grupo.'):(s.customization?.floodWarning||'⚠️ Evite enviar muitas mensagens seguidas.')
   const kick=(async()=>{
    try{
     const result=await sock.groupParticipantsUpdate(jid,[target],'remove')
     if(String(result?.[0]?.status)!=='200')throw Error('remoção não confirmada')
     invalidate(jid)
     flood.delete(fkey)
     if(linkKick){linkStrikes.delete(fkey);persistLinkStrikes()}
     await sock.sendMessage(jid,{text:warning+'\n🚫 @'+target.split('@')[0]+' foi removido do grupo por '+(linkKick?'enviar links após dois avisos':'flood')+'.',mentions:[target]}).catch(()=>{})
     if(typeof onRemoved==='function')try{await onRemoved({groupJid:jid,target,reason:linkKick?'envio de links após duas mensagens apagadas e dois avisos':'envio de mensagens em sequência acima do limite de antiflood'})}catch(e){console.warn('Moderação: falha ao notificar a pessoa removida:',e.message)}
     return true
    }catch(e){
     console.warn('Moderação: falha ao remover membro:',e.message)
     if(t-(warnings.get(violationKey)??-Infinity)>=60000){
      warnings.set(violationKey,t);if(warnings.size>4000)warnings.delete(warnings.keys().next().value)
      await sock.sendMessage(jid,{text:warning+'\nNão consegui remover o infrator. Verifique se o bot é administrador.'}).catch(()=>{})
     }
     return false
    }
   })()
   removals.set(removalKey,kick)
   let success
   try{success=await kick}finally{removals.delete(removalKey)}
   if(success)return true
   const recent=(violations.get(violationKey)||[]).filter(x=>t-x<windowMs);recent.push(t);violations.set(violationKey,recent)
   if(violations.size>4000)violations.delete(violations.keys().next().value)
   if(s.modalert&&recent.length>=3&&t-(adminAlerts.get(violationKey)??-Infinity)>=windowMs){
    const admins=participants.filter(p=>p.admin&&!intersects(ids(p),self)&&!intersects(ids(p),author)).map(p=>ids(p)[0]).filter(Boolean).slice(0,5)
    if(admins.length){await sock.sendMessage(jid,{text:'🚨 Aviso aos administradores: @'+stable.split('@')[0]+' teve '+recent.length+' infrações de '+reason+' nos últimos 10 minutos.',mentions:[stable,...admins]}).then(()=>adminAlerts.set(violationKey,t)).catch(()=>{});if(adminAlerts.size>4000)adminAlerts.delete(adminAlerts.keys().next().value)}
   }
   return true
  })
  userQueues.set(queueKey,operation);if(userQueues.size>4000)userQueues.delete(userQueues.keys().next().value)
  void operation.then(()=>{if(userQueues.get(queueKey)===operation)userQueues.delete(queueKey)},()=>{if(userQueues.get(queueKey)===operation)userQueues.delete(queueKey)})
  seen.set(key,operation);if(seen.size>4096)seen.delete(seen.keys().next().value)
  try{return await operation}catch(e){seen.delete(key);throw e}
 }
 async function notifyRemoval(sock,groupJid,member,reason,prefix='.'){
  const raw=typeof member==='string'?[member]:[member?.id,member?.jid,member?.phoneNumber,member?.lid]
  const aliases=await resolveIds(sock,raw.map(norm).filter(valid))
  const target=aliases.find(id=>id.endsWith('@s.whatsapp.net'))||aliases.find(id=>id.endsWith('@lid'))
  if(!target)return false
  let groupName='o grupo'
  try{groupName=String((await sock.groupMetadata(groupJid)).subject||groupName).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,100)||groupName}catch{}
  const commandPrefix=typeof prefix==='string'&&prefix.length===1?prefix:'.'
  const message='Olá! Você foi removido do grupo “'+groupName+'”.\nMotivo identificado: '+String(reason||'remoção feita por um administrador; o bot não recebeu o motivo específico.')+'.\n\nO que você estava tentando fazer quando isso aconteceu? Se acredita que foi um engano, explique o contexto. Para enviar sua explicação e deixar feedback para a equipe responsável pelo bot, use:\n'+commandPrefix+'feedback sua explicação (5 a 1000 caracteres).\n\nO texto e seu identificador serão enviados ao responsável pelo bot. Não envie senhas ou códigos de acesso.'
  try{await sock.sendMessage(target,{text:message});return true}catch(e){console.warn('Moderação: não foi possível enviar mensagem privada após remoção:',e.message);return false}
 }
 return {configure,inspect,silence,invalidate,rules,notifyRemoval}
}
module.exports={...createModeration(),createModeration,hasLink}

