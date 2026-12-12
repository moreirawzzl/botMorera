const DEFAULTS={minDelayMs:250,maxDelayMs:650,perChatHour:600,perChatDay:3000,pauseOn429Ms:15*60*1000,cacheMax:500,cacheTtlMs:10*60*1000};
function statusOf(error){return Number(error?.response?.status??error?.output?.statusCode??error?.statusCode??error?.data?.status??0);}
function retryAfterMs(error,fallback){const raw=error?.response?.headers?.get?.('retry-after')??error?.headers?.['retry-after'];const seconds=Number(raw);return Number.isFinite(seconds)&&seconds>0?Math.min(60*60*1000,seconds*1000):fallback;}
function isReaction(payload){return Boolean(payload&&typeof payload==='object'&&Object.prototype.hasOwnProperty.call(payload,'react'));}
export function createOutbox({sendMessage,relayMessage,canSend=()=>true,transformContent=x=>x,now=Date.now,random=Math.random,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onPause=()=>{},limits={}}={}){
 if(typeof sendMessage!=='function'||typeof relayMessage!=='function')throw new TypeError('Outbox exige os transportes nativos sendMessage e relayMessage.');
 const cfg={...DEFAULTS,...limits},usage=new Map(),cache=new Map();let tail=Promise.resolve(),lastSentAt=0,pauseUntil=0,sent=0,pending=0;
 const delay=()=>Math.max(0,Math.round(cfg.minDelayMs+random()*(cfg.maxDelayMs-cfg.minDelayMs)));
 function pruneCache(){const t=now();for(const [key,row] of cache)if(row.expiresAt<=t)cache.delete(key);while(cache.size>cfg.cacheMax)cache.delete(cache.keys().next().value);}
 function remember(jid,id,message){if(!id||!message)return;const key=String(jid)+'/'+String(id);cache.delete(key);cache.set(key,{message,expiresAt:now()+cfg.cacheTtlMs});pruneCache();}
 function getMessage(key){pruneCache();return cache.get(String(key?.remoteJid||'')+'/'+String(key?.id||''))?.message;}
 function checkLimit(jid){const t=now(),row=usage.get(jid)||{hour:[],day:[]};row.hour=row.hour.filter(x=>t-x<3600000);row.day=row.day.filter(x=>t-x<86400000);if(row.hour.length>=cfg.perChatHour)throw Error('Outbox: limite horário desta conversa atingido.');if(row.day.length>=cfg.perChatDay)throw Error('Outbox: limite diário desta conversa atingido.');return row;}
 function recordLimit(jid,row){const t=now();row.hour.push(t);row.day.push(t);usage.set(jid,row);}
 async function dispatch(kind,jid,payload,options){
  if(!canSend(jid))throw Error('Sessao em silencio neste grupo');
  if(pauseUntil>now())await sleep(pauseUntil-now());
  if(lastSentAt)await sleep(delay());
  if(!canSend(jid))throw Error('Sessao em silencio neste grupo');
  // Reações continuam serializadas e respeitam o delay, mas não consomem a cota da conversa.
  const countsTowardLimit=!isReaction(payload);
  const row=countsTowardLimit?checkLimit(jid):null;
  try{
   const content=kind==='send'?transformContent(payload):payload;
   const result=kind==='send'?await sendMessage(jid,content,options):await relayMessage(jid,content,options);
   const id=result?.key?.id||options?.messageId;
   remember(jid,id,result?.message||content);
   if(countsTowardLimit)recordLimit(jid,row);
   lastSentAt=now();sent++;return result;
  }catch(error){
   const status=statusOf(error);
   if(status===429||/rate[- ]?over[- ]?limit|too many requests/i.test(String(error?.message||''))){
    pauseUntil=Math.max(pauseUntil,now()+retryAfterMs(error,cfg.pauseOn429Ms));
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
