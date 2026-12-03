const { randomInt } = require('node:crypto')
const fs=require('node:fs'),path=require('node:path')

const MAX_PENDING_DRAWS = 250
const DELIVERY_INTERVAL=60_000
const stateFile=path.resolve(__dirname,'../../../auth/amigosecreto.json')
const VALID_JID = /^\d+@(s\.whatsapp\.net|lid)$/

function normalizeJid(value) {
  return typeof value === 'string' ? value.trim().replace(/:\d+@/, '@').toLowerCase() : ''
}

function memberAliases(member) {
  return [...new Set([member?.id, member?.jid, member?.lid, member?.phoneNumber].map(normalizeJid).filter(Boolean))]
}

async function privateJid(member, sock) {
  const aliases = memberAliases(member).filter(id => VALID_JID.test(id))
  const phone = aliases.find(id => id.endsWith('@s.whatsapp.net'))
  if (phone) return phone

  const lid = aliases.find(id => id.endsWith('@lid'))
  if (!lid) return ''
  try {
    const mapped = normalizeJid(await sock.signalRepository?.lidMapping?.getPNForLID?.(lid))
    if (VALID_JID.test(mapped) && mapped.endsWith('@s.whatsapp.net')) return mapped
  } catch {}
  return lid
}

async function groupParticipants(members, botNumber, botUser, sock) {
  const botIds = new Set([botNumber, botUser?.id, botUser?.lid, botUser?.phoneNumber].map(normalizeJid).filter(Boolean))
  const seen = new Set()
  const rows = []

  for (const member of members || []) {
    const aliases = memberAliases(member)
    if (!aliases.length || aliases.some(id => botIds.has(id))) continue

    const jid = await privateJid(member, sock)
    if (!VALID_JID.test(jid)) continue
    const identities = [...new Set([...aliases, jid])]
    if (identities.some(id => botIds.has(id) || seen.has(id))) continue

    identities.forEach(id => seen.add(id))
    rows.push({
      key: identities.find(id => id.endsWith('@s.whatsapp.net')) || identities[0],
      jid,
      identities,
      mentionJid: jid
    })
  }
  return rows
}

function shuffled(rows) {
  const result = [...rows]
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function derangement(rows) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const targets = shuffled(rows)
    if (rows.every((person, index) => person.key !== targets[index].key)) return targets
  }
  throw new Error('Não foi possível montar um sorteio válido.')
}

// Keep the draw and delivery states private and durable; never automatically resume after restart.
function fileStorage(){
 return {
  load(){try{return JSON.parse(fs.readFileSync(stateFile,'utf8'))}catch(e){if(e.code==='ENOENT')return {draws:{},nextAt:0};throw e}},
  save(state){fs.mkdirSync(path.dirname(stateFile),{recursive:true});const tmp=stateFile+'.tmp';fs.writeFileSync(tmp,JSON.stringify(state),{mode:0o600});fs.renameSync(tmp,stateFile)}
 }
}
function createPlugin({storage=fileStorage(),now=Date.now,schedule=setTimeout,cancel=clearTimeout}={}){
 let state,storageFailed=false,timer=null,busy=false,commandTail=Promise.resolve()
 const live=new Map()
 const persist=()=>storage.save(state)
 function initialize(){
  if(storageFailed)throw Error('Fila indisponível')
  if(state)return
  try{
   state=storage.load()
   if(!state||!state.draws||typeof state.draws!=='object'||!Number.isFinite(state.nextAt))throw Error('Fila inválida')
   let changed=false
   for(const draw of Object.values(state.draws))for(const job of draw.jobs||[])if(job.status==='sending'){job.status='uncertain';changed=true}
   if(changed)persist()
  }catch(e){storageFailed=true;throw e}
 }
 const queued=draw=>(draw.jobs||[]).filter(j=>j.status==='queued')
 function stopTimer(){if(timer!==null){cancel(timer);timer=null}}
 function pauseAll(){live.clear();stopTimer()}
 function kick(){
  if(storageFailed||busy||timer!==null)return
  const next=[...live].find(([group])=>queued(state.draws[group]||{}).length)
  if(!next)return
  const delay=Math.max(0,state.nextAt-now())
  timer=schedule(()=>{timer=null;return deliver()},delay)
  timer?.unref?.()
 }
 async function deliver(){
  if(busy||storageFailed)return
  const item=[...live].find(([group])=>queued(state.draws[group]||{}).length)
  if(!item)return
  if(now()<state.nextAt){kick();return}
  const [group,sock]=item,draw=state.draws[group],job=queued(draw)[0]
  busy=true
  try{
   job.status='sending';state.nextAt=now()+DELIVERY_INTERVAL;persist()
   const text='🎁 *Amigo secreto*\nVocê tirou: @'+job.target.split('@')[0]+'.\n\nGuarde o segredo até a revelação! ✨'
   try{
    await sock.sendMessage(job.to,{text,mentions:[job.target]})
    job.status='sent'
   }catch{
    // An error can mean uncertain delivery. Do not try another JID or retry on its own.
    job.status='uncertain';pauseAll()
    console.warn('Amigo secreto: entrega não confirmada. Fila pausada; verifique a conexão.')
   }
   state.nextAt=Math.max(state.nextAt,now()+DELIVERY_INTERVAL);persist()
   if(!queued(draw).length)live.delete(group)
  }catch{
   storageFailed=true;pauseAll()
   console.error('Amigo secreto: fila não pôde ser salva. Entregas interrompidas.')
  }finally{busy=false;kick()}
 }
 async function participant(c){
  const ids=new Set([c.sender,c.info?.key?.participant,c.info?.key?.participantAlt].map(normalizeJid).filter(Boolean))
  const member=(c.groupMembers||[]).find(m=>memberAliases(m).some(id=>ids.has(id)))
  if(!member)return null
  const [row]=await groupParticipants([member],c.botNumber,c.columbina.user,c.columbina)
  return row||null
 }
 const matches=(row,other)=>row.identities.some(id=>other.identities.includes(id))
 function status(draw,cmd,group){
  if(draw.phase==='open')return '🎁 Inscrições abertas: '+draw.people.length+' participante(s).\nUse '+cmd+' entrar para autorizar o recebimento do resultado no privado ou '+cmd+' sair para desistir. O administrador inicia com '+cmd+' sortear.'
  const count=key=>draw.jobs.filter(j=>j.status===key).length
  const remaining=count('queued'),uncertain=count('uncertain')
  return '🎁 Amigo secreto • '+(live.has(group)?'enviando (1 por minuto)':remaining?'pausado':'entregas encerradas')+'\nEntregues: '+count('sent')+'/'+draw.jobs.length+'\nNa fila: '+remaining+'\nSem confirmação: '+uncertain+'\nRetirados da entrega: '+count('withdrawn')+(remaining&&!live.has(group)?'\nAdministrador: '+cmd+' retomar após verificar a conta.':'')+(uncertain?'\nQuem não recebeu pode usar '+cmd+' receber depois de verificar seu privado.':'')
 }
 async function execute(c){
  if(!c.isGroup)return c.reply('Use o amigo secreto dentro de um grupo.')
  initialize()
  const group=c.from,cmd=(c.prefix||'.')+'amigosecreto',op=String(c.q||'').trim().toLowerCase()
  let draw=state.draws[group]
  if(['entrar','sair','receber'].includes(op)){
   if(!draw)return c.reply('Não há amigo secreto aberto neste grupo.')
   const row=await participant(c)
   if(!row)return c.reply('Não consegui identificar você no grupo.')
   if(op==='entrar'){
    if(draw.phase!=='open')return c.reply('As inscrições já foram encerradas.')
    if(draw.people.some(p=>matches(row,p)))return c.reply('Você já está inscrito.')
    draw.people.push(row);persist()
    return c.reply('✅ Inscrição confirmada. Você autorizou uma mensagem privada com seu resultado. Abra uma conversa com o bot para receber o resultado; se mudar de ideia, use '+cmd+' sair.')
   }
   if(op==='sair'){
    if(draw.phase==='open'){draw.people=draw.people.filter(p=>!matches(row,p));persist();return c.reply('Você saiu das inscrições.')}
    const job=draw.jobs.find(j=>matches(row,j))
    if(!job)return c.reply('Você não está neste sorteio.')
    if(job.status==='queued'||job.status==='uncertain'){job.status='withdrawn';persist();return c.reply('Seu envio privado foi cancelado. Os pares do sorteio não mudaram.')}
    return c.reply('Seu resultado já foi enviado ou está em envio.')
   }
   const job=draw.jobs?.find(j=>matches(row,j))
   if(!job||job.status!=='uncertain')return c.reply('Não há entrega sem confirmação para você.')
   job.status='queued';persist()
   return c.reply('Pedido de nova entrega registrado. O administrador deve retomar a fila após verificar a conta.')
  }
  if(!c.isAdm)return c.reply('Somente administradores podem iniciar ou gerenciar o sorteio. Para participar, use '+cmd+' entrar.')
  if(op==='status')return c.reply(draw?status(draw,cmd,group):'Não há sorteio aberto.')
  if(op==='parar'){
   live.delete(group);if(!live.size)stopTimer()
   return c.reply('Entregas pausadas. Nenhum par foi alterado.')
  }
  if(op==='encerrar'){
   if(!draw)return c.reply('Não há sorteio aberto.')
   if(live.has(group)||draw.jobs?.some(j=>j.status==='sending'||j.status==='queued'||j.status==='uncertain'))return c.reply('Ainda há entregas pendentes. Pause e conclua as pendências antes de encerrar.')
   delete state.draws[group];persist();return c.reply('Sorteio encerrado.')
  }
  if(op==='retomar'){
   if(draw?.phase!=='drawn'||!queued(draw).length)return c.reply('Não há entregas na fila para retomar.')
   if(live.has(group))return c.reply(status(draw,cmd,group))
   live.set(group,c.columbina);state.nextAt=Math.max(state.nextAt,now()+DELIVERY_INTERVAL);persist();kick()
   return c.reply('Fila retomada: uma mensagem privada por minuto, sem trocar os pares.')
  }
  if(op==='abrir'||(!op&&!draw)){
   if(draw)return c.reply(status(draw,cmd,group))
   if(Object.keys(state.draws).length>=MAX_PENDING_DRAWS)return c.reply('Há muitos sorteios abertos. Encerre os anteriores.')
   draw=state.draws[group]={phase:'open',people:[]};persist()
   return c.reply(status(draw,cmd,group))
  }
  if(op==='sortear'||(!op&&draw?.phase==='open')){
   if(draw?.phase!=='open')return c.reply(draw?status(draw,cmd,group):'Abra as inscrições com '+cmd+' abrir.')
   const enrolled=(c.groupMembers||[]).filter(m=>memberAliases(m).some(id=>draw.people.some(p=>p.identities.includes(id))))
   const current=await groupParticipants(enrolled,c.botNumber,c.columbina.user,c.columbina)
   const people=current.filter(p=>draw.people.some(previous=>matches(p,previous)))
   if(people.length<2)return c.reply('Preciso de pelo menos 2 participantes inscritos voluntariamente.')
   const targets=derangement(people)
   draw.jobs=people.map((person,i)=>({identities:person.identities,to:person.jid,target:targets[i].mentionJid,status:'queued'}))
   draw.phase='drawn';delete draw.people
   state.nextAt=Math.max(state.nextAt,now()+DELIVERY_INTERVAL);persist()
   live.set(group,c.columbina);kick()
   return c.reply('✅ Sorteio criado para '+people.length+' participantes. Vou entregar um resultado por minuto no privado, somente para quem se inscreveu. A fila não envia novamente sem pedido expresso.')
  }
  return c.reply(draw?status(draw,cmd,group):'Use '+cmd+' abrir para iniciar as inscrições.')
 }
 return {name:'amigosecreto',description:'Sorteio voluntário; entrega privada de um resultado por minuto.',execute(c){
  const next=commandTail.catch(()=>{}).then(()=>execute(c)).catch(()=>{
   storageFailed=true;pauseAll();return c.reply('Não consegui salvar ou processar o sorteio com segurança. Entregas pausadas.')
  })
  commandTail=next;return next
 }}
}
module.exports={...createPlugin(),createPlugin}
