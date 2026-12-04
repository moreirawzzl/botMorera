export const DEFAULT_MODEL='qwen3:1.7b';
export function resolveModel(value=process.env.OLLAMA_MODEL){
 const configured=String(value||'').trim();
 return !configured||/^qwen2\.5:0\.5b(?:$|-)/i.test(configured)?DEFAULT_MODEL:configured;
}
export const thinkingOptions=model=>/^qwen3(?::|$)/i.test(model)?{think:false}:{};

// Never delay WhatsApp startup or fall back to the retired model.
export function createModelManager({request=globalThis.fetch,model=()=>resolveModel(),now=Date.now,autoPull=false}={}){
 const states=new Map();
 function state(name){
  if(!states.has(name))states.set(name,{readyUntil:0,retryAt:0,pull:null,check:null});
  return states.get(name);
 }
 async function prepare({refresh=false}={}){
  const name=model(),s=state(name);
  if(s.pull)return 'installing';
  if(!refresh&&s.readyUntil>now())return 'ready';
  if(s.check)return s.check;
  s.check=(async()=>{
   try{
    const r=await request('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!r.ok)throw Error('HTTP '+r.status);
    const data=await r.json();
    if(data.models?.some(m=>m.name===name||m.model===name)){
     s.readyUntil=now()+60000;return 'ready';
    }
    s.readyUntil=0;
    if(!autoPull||name!==DEFAULT_MODEL)return 'missing';
    if(s.retryAt>now())return 'failed';
    console.log('[IA] Baixando modelo local '+name+' em segundo plano.');
    s.pull=(async()=>{
     try{
      const response=await request('http://127.0.0.1:11434/api/pull',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(30*60*1000),body:JSON.stringify({model:name,stream:false})});
      if(!response.ok)throw Error('HTTP '+response.status);
      const result=await response.json();
      if(result.status!=='success')throw Error('download incompleto');
      s.retryAt=0;console.log('[IA] Modelo '+name+' baixado; pronto para conversar.');
     }catch(e){s.retryAt=now()+5*60*1000;console.warn('[IA] Falha ao baixar '+name+' ('+e.name+'); nova tentativa após 5 min.');}
     finally{s.readyUntil=0;s.pull=null;}
    })();
    return 'installing';
   }catch{s.readyUntil=0;return 'unavailable';}
  })();
  try{return await s.check;}finally{s.check=null;}
 }
 return {prepare};
}
