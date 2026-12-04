// Notify events are live; append can contain both new messages and historical sync.
export function isLiveMessage(type,timestamp,connectedAt,now=Math.floor(Date.now()/1000)){
 if(type==='notify')return true;
 const time=Number(timestamp);
 // Never replay old commands after startup/reconnect or from history synchronization.
 return type==='append'&&Number.isFinite(time)&&Number.isFinite(connectedAt)&&time>connectedAt&&time>=now-45&&time<=now+5;
}
export function suppressSignalKeyLogs(){
 // libsignal logs session objects containing private cryptographic material.
 // Preserve other console diagnostics.
 for(const method of ['log','info','warn','error','debug']){
  const original=console[method].bind(console);
  console[method]=(...args)=>{
   if(args.some(x=>x&&typeof x==='object'&&('currentRatchet' in x||'privKey' in x||'rootKey' in x)))return;
   if(typeof args[0]==='string'&&/^(Closing session:|Closing open session in favor of incoming prekey bundle)/i.test(args[0]))return;
   original(...args);
  };
 }
}

const requests = [
 ['abracar', /^(?:abra[çc](?:a|ar|e)|d[áa] (?:um )?abra[çc]o)(?:\s+(?:na?|no|a|o|em))?(?=\s|$)/i],
 ['beijar', /^(?:beija(?:r)?|beije|manda (?:um )?beijo)(?:\s+(?:na?|no|a|o|pra))?(?=\s|$)/i],
 ['cutucar', /^(?:cutuca(?:r)?|cutuque)(?:\s+(?:a|o))?(?=\s|$)/i],
 ['perfil', /^(?:mostra|mostre|abre|ver) (?:o )?perfil(?:\s+(?:da|do|de))?(?=\s|$)/i],
 ['play', /^(?:toca(?:r)?|toque|coloca pra tocar)(?:\s+(?:a m[úu]sica|o som))?(?=\s|$)/i],
 ['clima', /^(?:qual (?:[ée] )?(?:o |a )?(?:clima|cima|temperatura|tempo)|como (?:est[áa]|t[áa]) (?:o )?(?:tempo|clima)|clima|temperatura) (?:em|de)(?=\s|$)/i],
 ['menu', /^(?:(?:mostra|abre|manda) (?:o )?)?menu[?!.]*$/i]
]

export function namedRequest(text, replyingToAI=false, conversational=false) {
 const call = /^(?:(?:oi|ei|ô|hey)[,\s]+)?(?:bot\s+)?(?:paneleiro|panela)(?=$|[\s,!?:])[,!?:\s]*(.*)$/isu.exec(text)
 if (!call && !replyingToAI) return null
 const question = (call ? call[1] : text).trim()
 if (conversational) return {command:'ia',args:question || 'Oi'}
 const request = question.replace(/^(?:por favor[,\s]+|(?:voc[êe] )?(?:pode|consegue)\s+)/i,'')
 for (const [command, pattern] of requests) {
  const match = pattern.exec(request)
  if (match) {
   const args = request.slice(match[0].length).trim().replace(/,?\s+por favor[?!.]*$/i,'')
   return {command, args:command==='clima'?args.replace(/[?!.]+$/,''):args}
  }
 }
 return call ? {command:'ia', args:question || 'Oi'} : null
}
