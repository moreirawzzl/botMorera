import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const configFile=fileURLToPath(new URL('./auth/panel-stats.json',import.meta.url));
const base=process.env.BOT_PANEL_URL||'',secret=process.env.BOT_BRIDGE_SECRET||'';
export const enabled=Boolean(base&&/^[a-f0-9]{64}$/i.test(secret));
let stats={};try{stats=JSON.parse(fs.readFileSync(configFile,'utf8'));}catch{}
const policyFile=fileURLToPath(new URL('./auth/panel-policy.json',import.meta.url));
let policies=[];try{policies=JSON.parse(fs.readFileSync(policyFile,'utf8'));if(!Array.isArray(policies))policies=[];}catch{}
const leaveResults=new Map(),leaveInflight=new Map(),appliedRevisions=new Map(),membershipUpdates=new Map(),sentRevisions=new Map();
let instance=process.env.BOT_PANEL_INSTANCE||process.env.BOT_CLOUD_INSTANCE||'moreira';
let session=null,verified=false,pendingMembership=null,liveMembers=new Set(),lastSnapshot=0;
for(const g of Object.values(stats))g.present=false;
let dirty=false,connection='offline',rss=0,uptime=0,blocked=[],busy=false,revision=null,cursor=0;
function save(){if(!dirty)return;try{fs.mkdirSync(fileURLToPath(new URL('./auth/',import.meta.url)),{recursive:true});fs.writeFileSync(configFile+'.tmp',JSON.stringify(stats));fs.renameSync(configFile+'.tmp',configFile);dirty=false;}catch(e){console.error('Painel: não foi possível salvar estatísticas',e.code);}}
function group(jid){return stats[jid]||(stats[jid]={jid,name:'',commands:0,elapsed:0,heavy:0,last:0,present:false});}
function resetPresence(nextSession=null){
 session=nextSession;verified=false;pendingMembership=null;liveMembers.clear();membershipUpdates.clear();appliedRevisions.clear();sentRevisions.clear();leaveInflight.clear();leaveResults.clear();lastSnapshot=0;cursor=0;
 for(const g of Object.values(stats))g.present=false;
 dirty=true;
}
export function receive(m){
 if(m?.type==='panel-status'){
  const next=['moreira','andrade'].includes(m.instance)?m.instance:instance;
  const nextSession=typeof m.session==='string'?m.session:null;
  if(next!==instance||nextSession!==session||m.connection!=='online')resetPresence(nextSession);
  instance=next;connection=m.connection||'offline';rss=m.rss||0;uptime=m.uptime||0;return;
 }
 // Do not trust data from a previous socket or a stopped worker.
 if(!session||m?.session!==session||connection!=='online')return;
 if(m?.type==='panel-inventory'&&Array.isArray(m.groups)){
  for(const g of Object.values(stats))g.present=false;
  liveMembers=new Set();
  for(const item of m.groups){if(typeof item?.jid!=='string'||!/^\d+(?:-\d+)?@g\.us$/.test(item.jid))continue;const g=group(item.jid);g.name=String(item.name||'').slice(0,100);g.present=true;liveMembers.add(item.jid);}
  verified=true;pendingMembership=[...liveMembers];membershipUpdates.clear();dirty=true;return;
 }
 if(m?.type==='panel-presence'&&typeof m.jid==='string'&&m.jid.endsWith('@g.us')&&typeof m.present==='boolean'){
  const g=group(m.jid);if(liveMembers.has(m.jid)===m.present&&(!m.name||m.name===g.name))return;g.present=m.present;if(m.name)g.name=String(m.name).slice(0,100);
  if(m.present)liveMembers.add(m.jid);else liveMembers.delete(m.jid);
  membershipUpdates.set(m.jid,{jid:m.jid,present:m.present,name:g.name});if(verified)pendingMembership=[...liveMembers];dirty=true;return;
 }
 if(m?.type==='panel-policy-applied'&&Array.isArray(m.revisions)){for(const r of m.revisions)if(typeof r.jid==='string'&&Number.isSafeInteger(r.revision))appliedRevisions.set(r.jid,r.revision);return;}
 if(m?.type==='panel-leave-result'&&leaveInflight.has(m.id)&&['success','failed','retry'].includes(m.status)){
  leaveInflight.delete(m.id);if(m.status==='retry')return;leaveResults.set(m.id,{id:m.id,status:m.status,detail:String(m.detail||'').slice(0,200)});
  if(m.status==='success'){liveMembers.delete(m.jid);if(stats[m.jid])stats[m.jid].present=false;if(verified)pendingMembership=[...liveMembers];dirty=true;}return;
 }
 if(m?.type==='panel-command'&&typeof m.jid==='string'&&m.jid.endsWith('@g.us')){const g=group(m.jid);g.commands++;g.elapsed+=Math.max(0,Math.round(m.ms||0));g.heavy+=m.heavy?1:0;g.last=Date.now();dirty=true;}
 if(m?.type==='panel-duration'&&typeof m.jid==='string'&&m.jid.endsWith('@g.us')){const g=group(m.jid);g.elapsed+=Math.max(0,Math.round(m.ms||0));dirty=true;}
}
export function workerState(state){connection=state;rss=0;uptime=0;if(state!=='online')resetPresence();}
export function sendPolicy(child){if(child?.connected)child.send({type:'panel-policy',blocked,policies},()=>{});}
export function startPanel({getChild,apply,version='main'}){
 if(!enabled)return;
 let url;try{url=new URL('/api/bridge/poll',base);if(url.protocol!=='https:'||url.username||url.password)throw Error();}catch{console.error('Painel: BOT_PANEL_URL deve ser HTTPS');return;}
 let stopped=false,controller,lastStats=0;
 async function poll(){if(busy||stopped)return;busy=true;controller=new AbortController();try{save();const child=getChild();const pollSession=session;const all=Object.values(stats).filter(g=>liveMembers.has(g.jid));const membership=verified&&connection==='online'?(pendingMembership??(Date.now()-lastSnapshot>=30000?[...liveMembers]:null)):null;const groups=membership!==null||Date.now()-lastStats>=10000?all.slice(cursor,cursor+20):[];const sentUpdates=[...membershipUpdates.values()].slice(0,100);const sentResults=[...leaveResults.values()].slice(0,20);const policyAcks=[...appliedRevisions].filter(([jid,rev])=>{const prev=sentRevisions.get(jid);return stats[jid]?.present&&(!prev||prev.revision!==rev||Date.now()-prev.at>30000)}).slice(0,100).map(([jid,revision])=>({jid,revision}));const data={instance,session:pollSession??undefined,policyAcks,leaveResults:sentResults,connection:child?connection:'stopped',worker:!!child,rss,uptime,version,groups,inventory:membership!==null,membership:membership??undefined,membershipUpdates:sentUpdates};const res=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]),redirect:'error'});if(!res.ok)throw Error('HTTP '+res.status);const result=await res.json();if(stopped||session!==pollSession)return;if(!result.control||typeof result.control.running!=='boolean'||!Number.isInteger(result.control.revision)||!Array.isArray(result.blocked))throw Error('Resposta inválida');for(const ack of sentResults)leaveResults.delete(ack.id);for(const ack of policyAcks)sentRevisions.set(ack.jid,{revision:ack.revision,at:Date.now()});if(groups.length)lastStats=Date.now();for(const change of sentUpdates)if(membershipUpdates.get(change.jid)===change)membershipUpdates.delete(change.jid);blocked=result.blocked;if(Array.isArray(result.policies)){policies=result.policies;try{fs.mkdirSync(fileURLToPath(new URL('./auth/',import.meta.url)),{recursive:true});fs.writeFileSync(policyFile+'.tmp',JSON.stringify(policies));fs.renameSync(policyFile+'.tmp',policyFile);}catch(e){console.error('Painel: política não salva',e.code);}}sendPolicy(child);const restart=revision!==null&&revision!==result.control.revision;revision=result.control.revision;apply(result.control.running,restart);if(child?.connected&&connection==='online'&&result.control.running&&!restart){for(const job of (Array.isArray(result.leaveJobs)?result.leaveJobs:[])){if(!/^[a-f0-9-]{36}$/i.test(job.id||'')||!/^\d+(?:-\d+)?@g\.us$/.test(job.jid||'')||!liveMembers.has(job.jid)||leaveResults.has(job.id))continue;if(Date.now()-(leaveInflight.get(job.id)||0)<90000)continue;leaveInflight.set(job.id,Date.now());console.log('[Painel] Enviando ordem de saída:',job.jid);child.send({type:'panel-leave',id:job.id,jid:job.jid,session:pollSession},err=>{if(err){leaveInflight.delete(job.id);console.error('[Painel] Falha IPC:',err.message);}});}}if(membership!==null){lastSnapshot=Date.now();if(pendingMembership===membership)pendingMembership=null;}cursor+=groups.length;if(cursor>=all.length){cursor=0;}}catch(e){if(!stopped)console.error('Painel:',e.message);}finally{busy=false;controller=undefined;}}
 poll();const pollTimer=setInterval(poll,2000);const saveTimer=setInterval(save,5000);saveTimer.unref();process.on('exit',save);
 return ()=>{stopped=true;clearInterval(pollTimer);clearInterval(saveTimer);controller?.abort();save();};
}
