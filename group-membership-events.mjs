export function createGroupParticipantsHandler({moderation,isActive,responds,panelDenied,getOwnIds,normalizeJid,reportPresence,requestExitFeedback,boasVindas,log=()=>{}}){
 return (sock,event)=>{
  moderation.invalidate(event.id)
  const active=isActive(sock)
  if(active&&['add','remove'].includes(event.action)){
   const own=(getOwnIds(sock)||[]).filter(Boolean).map(normalizeJid)
   const ids=(event.participants||[]).flatMap(person=>typeof person==='string'?[person]:[person?.id,person?.jid,person?.phoneNumber,person?.lid]).filter(Boolean).map(normalizeJid)
   if(ids.some(id=>own.includes(id)))reportPresence(sock,event.id,event.action==='add')
  }
  if(!active||!responds(event.id)||panelDenied(event.id))return
  void requestExitFeedback(sock,event).catch(error=>log('Feedback de saída:',error))
  void boasVindas(sock,event).catch(error=>log('Boas-vindas:',error))
 }
}
