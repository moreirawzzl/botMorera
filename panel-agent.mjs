import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const configFile=fileURLToPath(new URL('./auth/panel-stats.json',import.meta.url));
const base=process.env.BOT_PANEL_URL||'',secret=process.env.BOT_BRIDGE_SECRET||'';
export const enabled=Boolean(base&&/^[a-f0-9]{64}$/i.test(secret));
let stats={};try{stats=JSON.parse(fs.readFileSync(configFile,'utf8'));}catch{}
const policyFile=fileURLToPath(new URL('./auth/panel-policy.json',import.meta.url));
let policies=[];try{policies=JSON.parse(fs.readFileSync(policyFile,'utf8'));if(!Array.isArray(policies))policies=[];}catch{}
let dirty=false,inventory=false,inventoryDirty=false,connection='offline',rss=0,uptime=0,blocked=[],busy=false,revision=null,cursor=0;
function save(){if(!dirty)return;try{fs.mkdirSync(fileURLToPath(new URL('./auth/',import.meta.url)),{recursive:true});fs.writeFileSync(configFile+'.tmp',JSON.stringify(stats));fs.renameSync(configFile+'.tmp',configFile);dirty=false;}catch(e){console.error('Painel: não foi possível salvar estatísticas',e.code);}}
function group(jid){return stats[jid]||(stats[jid]={jid,name:'',commands:0,elapsed:0,heavy:0,last:0,present:true});}
export function receive(m){if(m?.type==='panel-status'){connection=m.connection||'offline';rss=m.rss||0;uptime=m.uptime||0;}if(m?.type==='panel-inventory'&&Array.isArray(m.groups)){for(const g of Object.values(stats))g.present=false;for(const item of m.groups){const g=group(item.jid);g.name=String(item.name||'').slice(0,100);g.present=true;}inventory=true;inventoryDirty=true;dirty=true;}if(m?.type==='panel-command'&&typeof m.jid==='string'&&m.jid.endsWith('@g.us')){const g=group(m.jid);g.present=true;g.commands++;g.elapsed+=Math.max(0,Math.round(m.ms||0));g.heavy+=m.heavy?1:0;g.last=Date.now();dirty=true;}if(m?.type==='panel-duration'&&typeof m.jid==='string'&&m.jid.endsWith('@g.us')){const g=group(m.jid);g.elapsed+=Math.max(0,Math.round(m.ms||0));dirty=true;}}
export function workerState(state){connection=state;rss=0;uptime=0;}
export function sendPolicy(child){if(child?.connected)child.send({type:'panel-policy',blocked,policies},()=>{});}
export function startPanel({getChild,apply,version='main'}){
 if(!enabled)return;
 let url;try{url=new URL('/api/bridge/poll',base);if(url.protocol!=='https:'||url.username||url.password)throw Error();}catch{console.error('Painel: BOT_PANEL_URL deve ser HTTPS');return;}
 async function poll(){if(busy)return;busy=true;try{save();const child=getChild();const all=Object.values(stats);const groups=all.slice(cursor,cursor+20);const start=inventory&&inventoryDirty&&cursor===0;const data={connection:child?connection:'stopped',worker:!!child,rss,uptime,version,groups,inventory,inventoryStart:start};const res=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(12000),redirect:'error'});if(!res.ok)throw Error('HTTP '+res.status);const result=await res.json();if(!result.control||typeof result.control.running!=='boolean'||!Number.isInteger(result.control.revision)||!Array.isArray(result.blocked))throw Error('Resposta inválida');blocked=result.blocked;if(Array.isArray(result.policies)){policies=result.policies;try{fs.mkdirSync(fileURLToPath(new URL('./auth/',import.meta.url)),{recursive:true});fs.writeFileSync(policyFile+'.tmp',JSON.stringify(policies));fs.renameSync(policyFile+'.tmp',policyFile);}catch(e){console.error('Painel: política não salva',e.code);}}sendPolicy(child);const restart=revision!==null&&revision!==result.control.revision;revision=result.control.revision;apply(result.control.running,restart);cursor+=groups.length;if(cursor>=all.length){cursor=0;inventoryDirty=false;}}catch(e){console.error('Painel:',e.message);}finally{busy=false;}}
 poll();setInterval(poll,15000);setInterval(save,5000).unref();process.on('exit',save);
}
