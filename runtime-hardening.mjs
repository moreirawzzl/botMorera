import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

export function isFreshNotify(type, timestamp, nowSeconds=Math.floor(Date.now()/1000), maxAgeSeconds=60) {
  if (type !== 'notify') return false;
  const time = Number(timestamp);
  return Number.isFinite(time) && time >= nowSeconds - maxAgeSeconds && time <= nowSeconds + 5;
}

export function createGroupMetadataCache({ttlMs=300000,maxEntries=500,now=Date.now}={}) {
  const entries = new Map();
  const peek = jid => {
    const item=entries.get(jid);
    if(!item)return undefined;
    if(item.expiresAt<=now()){entries.delete(jid);return undefined;}
    return item.value;
  };
  const set = (jid,value) => {
    if(!jid||!value)return value;
    entries.delete(jid);
    entries.set(jid,{value,expiresAt:now()+ttlMs});
    while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
    return value;
  };
  return {
    peek,set,
    async get(jid,load){
      const cached=peek(jid);
      if(cached)return cached;
      const value=await load();
      return set(jid,value);
    },
    invalidate(jid){entries.delete(jid);},
    clear(){entries.clear();},
    get size(){return entries.size;}
  };
}

export function connectionDecision(code,reasons={},message='') {
  const matches=name=>reasons[name]!==undefined&&reasons[name]!==null&&code===reasons[name];
  if(matches('loggedOut'))return 'stop-logged-out';
  if(matches('connectionReplaced'))return 'stop-replaced';
  // Baileys also reports transient server/stream ACK failures as HTTP 500.
  // Only a real bad-session/conflict error should stop automatic recovery.
  const transientBadSession=matches('badSession')&&/stream errored\s*\(\s*ack\s*\)|\back\b|connection failure/i.test(String(message));
  if(matches('badSession')&&!transientBadSession)return 'stop-bad-session';
  if(matches('multideviceMismatch'))return 'stop-md-mismatch';
  if(matches('restartRequired'))return 'restart';
  return 'retry';
}

export function reconnectDelay(failures,{baseMs=5000,maxMs=300000,random=Math.random}={}) {
  const exponent=Math.max(0,Math.min(30,Number(failures||1)-1));
  const ceiling=Math.min(maxMs,baseMs*(2**exponent));
  return Math.max(0,Math.round(ceiling*(0.8+random()*0.4)));
}

export function createHealthStore(file,{now=()=>new Date().toISOString()}={}) {
  const read=()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return {connection:'unknown',disconnects:[]};}};
  let state=read();
  const write=()=>{
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const temp=file+'.tmp';
    fs.writeFileSync(temp,JSON.stringify(state,null,2)+'\n',{mode:0o600});
    fs.renameSync(temp,file);
  };
  return {
    get state(){return state;},
    update(patch){state={...state,...patch};write();return state;},
    recordDisconnect({code,reason}) {
      const disconnects=[...(state.disconnects||[]),{at:now(),code:code??null,reason:String(reason||'motivo não informado').slice(0,500)}].slice(-10);
      state={...state,connection:'offline',lastDisconnect:disconnects.at(-1),disconnects};
      write();return state;
    },
    recordOldMessageDiscard({timestamp,nowSeconds,maxAgeSeconds}) {
      const count=Number(state.discardedOldMessages||0)+1;
      state={...state,discardedOldMessages:count,lastOldMessageDiscard:{
        at:now(),timestamp:Number(timestamp),ageSeconds:Math.max(0,Number(nowSeconds)-Number(timestamp)),
        maxAgeSeconds:Number(maxAgeSeconds)
      }};
      write();return state;
    }
  };
}

function processStartToken(pid) {
  try {
    const stat=fs.readFileSync('/proc/'+pid+'/stat','utf8');
    const close=stat.lastIndexOf(')');
    return stat.slice(close+2).trim().split(/\\s+/)[19] || null;
  } catch { return null; }
}

export function acquireInstanceLock(file,{
  pid=process.pid,
  hostname=os.hostname(),
  kill=process.kill,
  now=Date.now,
  heartbeatMs=15000,
  staleMs=60000,
  getProcessStartToken=processStartToken,
  setIntervalFn=setInterval,
  clearIntervalFn=clearInterval
}={}) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const lockId=randomUUID();
  const startToken=getProcessStartToken(pid);
  const startedAt=new Date(now()).toISOString();
  const payload={pid,hostname,startedAt,heartbeatAt:now(),processStartToken:startToken,lockId};
  const writeOwned=()=>{
    try {
      const current=JSON.parse(fs.readFileSync(file,'utf8'));
      if(current.lockId!==lockId)return false;
      const next={...current,heartbeatAt:now()};
      const temp=file+'.'+lockId+'.tmp';
      fs.writeFileSync(temp,JSON.stringify(next),{mode:0o600});
      fs.renameSync(temp,file);
      return true;
    } catch { return false; }
  };
  for(let attempt=0;attempt<2;attempt++){
    try{
      const fd=fs.openSync(file,'wx',0o600);
      try{fs.writeFileSync(fd,JSON.stringify(payload));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      const heartbeat=setIntervalFn(()=>{if(!writeOwned())clearIntervalFn(heartbeat);},heartbeatMs);
      heartbeat?.unref?.();
      let released=false;
      return {file,pid,hostname,lockId,heartbeat,heartbeatNow:writeOwned,release(){
        if(released)return;
        released=true;
        clearIntervalFn(heartbeat);
        try {
          const current=JSON.parse(fs.readFileSync(file,'utf8'));
          if(current.lockId===lockId)fs.unlinkSync(file);
        } catch {}
      }};
    }catch(error){
      if(error.code!=='EEXIST')throw error;
      let owner;
      try{owner=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
      if(!owner?.pid||!owner.lockId)throw Error('Lock de instância existe, mas está ilegível; remova-o manualmente somente após confirmar que não há bot ativo.');
      const heartbeatAt=Number(owner.heartbeatAt||0);
      const heartbeatStale=!Number.isFinite(heartbeatAt)||now()-heartbeatAt>staleMs;
      const hostChanged=Boolean(owner.hostname)&&owner.hostname!==hostname;
      let alive=true;
      try{kill(owner.pid,0);}catch(e){alive=e.code==='EPERM';}
      const observedToken=getProcessStartToken(owner.pid);
      const pidReused=Boolean(owner.processStartToken&&observedToken&&owner.processStartToken!==observedToken);
      const processMissing=!alive;
      if(!heartbeatStale&&!hostChanged&&!pidReused&&!processMissing)
        throw Error('Outra instância do BOT Paneleiro já está ativa (PID '+owner.pid+').');
      try{fs.unlinkSync(file);}catch(e){if(e.code!=='ENOENT')throw e;}
    }
  }
  throw Error('Não foi possível adquirir a trava de instância única.');
}
