import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const defaults={welcome:false,goodbye:false,welcomeText:'',goodbyeText:''};
const base=process.env.BOT_PANEL_URL||'',secret=process.env.BOT_BRIDGE_SECRET||'';
export const panelConfigured=Boolean(base||secret);
async function remoteRequest(jid,patch){
 if(!base||!(/^[a-f0-9]{64}$/i.test(secret)))throw Error('Integração do painel incompleta.');
 const url=new URL('/api/bridge/welcome',base);
 if(url.protocol!=='https:'||url.username||url.password)throw Error('URL do painel inválida.');
 const res=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify({jid,...(patch?{patch}:{})}),signal:AbortSignal.timeout(8000),redirect:'error'});
 const r=await res.json().catch(()=>({}));if(!res.ok)throw Error(r.error||'Painel HTTP '+res.status);
 if(!r.settings||typeof r.settings.client_brand!=='object'||!r.settings.client_brand)throw Error('Resposta do painel inválida.');
 return r.settings.client_brand;
}
export function createWelcomeStore({dir=fileURLToPath(new URL('./hiyuki/arquivos/json/',import.meta.url)),remote=panelConfigured?remoteRequest:null}={}){
 const read=(name,fallback)=>{try{return JSON.parse(fs.readFileSync(path.join(dir,name),'utf8').replace(/^\uFEFF/,''))}catch(e){if(e.code==='ENOENT')return fallback;throw e}};
 const local=jid=>{const enabled=read('welkon.json',[]).includes(jid);return {...defaults,welcome:enabled,goodbye:enabled,welcomeText:read('legendas.json',{})[jid]||'',...read('welcome-settings.json',{})[jid]}};
 const pick=v=>Object.fromEntries(Object.keys(defaults).filter(k=>typeof v?.[k]===typeof defaults[k]).map(k=>[k,v[k]]));
 const valid=jid=>{if(!/^\d+(?:-\d+)?@g\.us$/.test(jid))throw Error('Grupo inválido.')};
 return {
 async get(jid){valid(jid);return {...local(jid),...(remote?pick(await remote(jid)): {})}},
 async patch(jid,patch){valid(jid);if(!patch||!Object.keys(patch).length||Object.keys(patch).some(k=>!Object.hasOwn(defaults,k)||typeof patch[k]!==typeof defaults[k]||(typeof patch[k]==='string'&&(patch[k].length>400||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(patch[k])))))throw Error('Configuração de boas-vindas inválida.');
 if(remote)return {...local(jid),...pick(await remote(jid,patch))};
 const all=read('welcome-settings.json',{});all[jid]={...local(jid),...patch};fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'welcome-settings.json'),tmp=file+'.'+randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(all,null,2));fs.renameSync(tmp,file);return all[jid];
 }
 };
}
export const welcomeStore=createWelcomeStore();
export function memberJid(p){const candidates=typeof p==='string'?[p]:[p?.id,p?.jid,p?.phoneNumber,p?.lid];return candidates.filter(x=>typeof x==='string').map(x=>x.replace(/:\d+@/,'@')).find(x=>/^\d+@(s\.whatsapp\.net|lid|c\.us)$/.test(x))||''}
export async function welcomeMessage(sock,group,member,template,{includeCommands=false,prefix='.'}={}){
 const jid=memberJid(member);if(!jid)throw Error('Membro sem identificador WhatsApp válido.');
 const mention='@'+jid.split('@')[0];
 let groupName='este grupo';
 if(/\{grupo\}/i.test(template))try{groupName=String((await sock.groupMetadata(group)).subject||'este grupo').slice(0,100)}catch{}
 const text=template.replace(/\{nome\}/gi,()=>mention).replace(/\{grupo\}/gi,()=>groupName);
 const entry=/\{nome\}/i.test(template)?text:mention+' '+text;
 const footer=includeCommands?'\n\n📋 *'+prefix+'menu* — veja todos os comandos.\n🎨 *'+prefix+'figaudio* — transforme vídeos em figurinhas com som.':'';
 return {text:entry+footer,mentions:[jid]};
}
export async function deliverWelcome(sock,event,store=welcomeStore,prefix='.'){
 const {id,action,participants}=event||{};
 if(!['add','remove'].includes(action)||!Array.isArray(participants)||!participants.length||!id?.endsWith('@g.us'))return 0;
 const settings=await store.get(id),add=action==='add';
 if(!(add?settings.welcome:settings.goodbye))return 0;
 const template=add?(settings.welcomeText||'Bem-vindo(a) ao grupo!'):(settings.goodbyeText||'Saiu do grupo.');
 const ids=[...new Set(participants.map(memberJid).filter(Boolean))];let sent=0;
 for(const jid of ids){try{await sock.sendMessage(id,await welcomeMessage(sock,id,jid,template,{includeCommands:add,prefix}));sent++}catch(e){console.error('Boas-vindas: falha ao enviar mensagem:',e.message)}}
 return sent;
}

