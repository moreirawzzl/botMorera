const busy=new Set()
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function leaveVerified(sock,jid,pause=wait){
 // One request, then verify against the server inventory. Retry only if it still lists the group.
 let lastError
 for(let attempt=0;attempt<2;attempt++){
  try{await sock.groupLeave(jid)}catch(e){lastError=e}
  let present
  for(const delay of [0,1200,2500]){
   if(delay)await pause(delay)
   try{
    const groups=await (sock.paneleiroInventory?sock.paneleiroInventory():sock.groupFetchAllParticipating())
    if(!groups||typeof groups!=='object'||Array.isArray(groups))throw Error('Inventário inválido')
    present=Object.hasOwn(groups,jid)
    if(!present)return {ok:true}
   }catch(e){lastError=e;present=undefined;if(e?.code==='INVENTORY_COOLDOWN'||/rate.overlimit|rate.limit|429/i.test(String(e?.message||'')+' '+String(e?.output?.statusCode||'')))return {ok:false,error:e.code||e.message}}
  }
  if(present!==true)break
 }
 return {ok:false,error:lastError?.output?.statusCode||lastError?.statusCode||lastError?.code||'saída não confirmada'}
}
module.exports={
 name:'sair',aliases:['leave','botsair'],category:'dono',
 description:'Faz o bot sair do grupo atual (.botsair)',
 async execute({columbina,from,reply,isGroup,isDono}){
  if(!isDono)return reply('❌ Apenas o dono pode usar este comando!')
  if(!isGroup||!/^\d+(?:-\d+)?@g\.us$/.test(from||''))return reply('❌ Este comando só pode ser usado em grupos!')
  if(busy.has(from))return reply('Saída deste grupo já em andamento.')
  busy.add(from)
  try{
   // A farewell is best-effort; a failed send must not prevent leaving.
   try{await reply('👋 Solicitando a saída do Paneleiro deste grupo...')}catch{}
   console.log('[botsair] Solicitação de saída:',from)
   const result=await leaveVerified(columbina,from)
   if(result.ok){console.log('[botsair] Saída confirmada:',from);return}
   console.error('[botsair] Saída não confirmada:',from,String(result.error).slice(0,100))
   try{await reply('❌ O WhatsApp não confirmou a saída do bot. Confira o console; o grupo não foi marcado como removido.')}catch{}
  }finally{busy.delete(from)}
 },
 leaveVerified
}
