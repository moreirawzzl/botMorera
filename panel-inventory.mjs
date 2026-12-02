// Process-wide limit, preserved across WhatsApp reconnects.
export function createInventoryGate({now=Date.now,initialDelay=90000,interval=600000,manualInterval=60000,rateDelay=900000,maxDelay=3600000}={}){
 let nextAuto=now()+initialDelay,nextManual=0,blockedUntil=0,inFlight=false,failures=0
 return {
  async fetch(sock,{manual=false}={}){
   const due=Math.max(blockedUntil,manual?nextManual:nextAuto)
   if(inFlight||now()<due)throw Object.assign(Error('Inventário em pausa para proteger a conexão'),{code:'INVENTORY_COOLDOWN',retryAt:due})
   inFlight=true
   try{
    const groups=await sock.groupFetchAllParticipating()
    if(!groups||typeof groups!=='object'||Array.isArray(groups))throw Error('Inventário inválido')
    failures=0;blockedUntil=0;nextAuto=now()+interval;nextManual=now()+manualInterval
    return groups
   }catch(error){
    failures++
    const rate=/rate.overlimit|rate.limit|too many requests|429/i.test(String(error?.message||'')+' '+String(error?.code||'')+' '+String(error?.output?.statusCode||''))
    const delay=Math.min(maxDelay,(rate?rateDelay:interval)*2**Math.min(failures-1,6))
    blockedUntil=now()+delay;nextAuto=blockedUntil;nextManual=blockedUntil
    console.warn('Inventário do painel: '+String(error?.message||'falha').slice(0,100)+'; pausa de '+Math.ceil(delay/60000)+' min.')
    throw error
   }finally{inFlight=false}
  }
 }
}
