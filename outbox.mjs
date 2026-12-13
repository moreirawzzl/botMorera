const DEFAULTS={minDelayMs:250,maxDelayMs:650,pauseOn429Ms:15*1000,maxPauseMs:30*1000,sendTimeoutMs:30*1000,cacheMax:500,cacheTtlMs:10*60*1000};
function withTimeout(task,timeoutMs,label){
 const operation=Promise.resolve().then(task);
 if(!(timeoutMs>0))return operation;
 let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' expirou após '+timeoutMs+'ms.')),timeoutMs);timer.unref?.();});
 return Promise.race([operation,timeout]).finally(()=>clearTimeout(timer));
}
function statusOf(error){return Number(error?.response?.status??error?.output?.statusCode??error?.statusCode??error?.data?.status??0);}
function retryAfterMs(error,fallback,maxPauseMs){const raw=error?.response?.headers?.get?.('retry-after')??error?.headers?.['retry-after'];const seconds=Number(raw);const requested=Number.isFinite(seconds)&&seconds>0?seconds*1000:fallback;return Math.min(maxPauseMs,requested);}
export function createOutbox({sendMessage,relayMessage,canSend=()=>true,transformContent=x=>x,now=Date.now,random=Math.random,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onPause=()=>{},limits={}}={}){
 if(typeof sendMessage!=='function'||typeof relayMessage!=='function')throw new TypeError('Outbox exige os transportes nativos sendMessage e relayMessage.');
 const cfg={...DEFAULTS,...limits},cache=new Map();let tail=Promise.resolve(),lastSentAt=0,pauseUntil=0,sent=0,pending=0;
 const delay=()=>Math.max(0,Math.round(cfg.minDelayMs+random()*(cfg.maxDelayMs-cfg.minDelayMs)));
 function pruneCache(){const t=now();for(const [key,row] of cache)if(row.expiresAt<=t)cache.delete(key);while(cache.size>cfg.cacheMax)cache.delete(cache.keys().next().value);}
 function remember(jid,id,message){if(!id||!message)return;const key=String(jid)+'/'+String(id);cache.delete(key);cache.set(key,{message,expiresAt:now()+cfg.cacheTtlMs});pruneCache();}
 function getMessage(key){pruneCache();return cache.get(String(key?.remoteJid||'')+'/'+String(key?.id||''))?.message;}
 async function dispatch(kind,jid,payload,options){
  if(!canSend(jid))throw Error('Sessao em silencio neste grupo');
  if(pauseUntil>now())await sleep(pauseUntil-now());
  if(lastSentAt)await sleep(delay());
  if(!canSend(jid))throw Error('Sessao em silencio neste grupo');
  try{
   const content=kind==='send'?transformContent(payload):payload;
   const result=kind==='send'
    ?await withTimeout(()=>sendMessage(jid,content,options),cfg.sendTimeoutMs,'Outbox: envio')
    :await withTimeout(()=>relayMessage(jid,content,options),cfg.sendTimeoutMs,'Outbox: relay');
   const id=result?.key?.id||options?.messageId;
   remember(jid,id,result?.message||content);
   lastSentAt=now();sent++;return result;
  }catch(error){
   const status=statusOf(error);
   if(status===429||/rate[- ]?over[- ]?limit|too many requests/i.test(String(error?.message||''))){
    pauseUntil=Math.max(pauseUntil,now()+retryAfterMs(error,cfg.pauseOn429Ms,cfg.maxPauseMs));
    onPause({until:pauseUntil,status,error});
   }
   throw error;
  }
 }
 function enqueue(kind,jid,payload,options){pending++;const task=tail.then(()=>dispatch(kind,jid,payload,options));tail=task.catch(()=>{}).finally(()=>{pending--;});return task;}
 return {
  sendMessage:(jid,content,options)=>enqueue('send',jid,content,options),
  relayMessage:(jid,message,options)=>enqueue('relay',jid,message,options),
  getMessage,
  get stats(){return {queued:pending,sent,pausedUntil:pauseUntil,cached:cache.size};},
  clearCache(){cache.clear();}
 };
}
