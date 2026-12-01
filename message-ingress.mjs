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
