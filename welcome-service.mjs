import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {featureEnabled} from './feature-flags.mjs';
import {GROUP_URL} from './sticker-brand.mjs';
const defaults={welcome:false,goodbye:false,welcomeText:'',goodbyeText:''};
const base=process.env.BOT_PANEL_URL||'',secret=process.env.BOT_BRIDGE_SECRET||'';
const moderation=createRequire(import.meta.url)('./hiyuki/arquivos/js/moderacao.js');
const groupRulesFile=fileURLToPath(new URL('./hiyuki/arquivos/json/regras-grupos.json',import.meta.url));
export const panelConfigured=Boolean(base&&/^[a-f0-9]{64}$/i.test(secret));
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
 async get(jid){
 valid(jid);
 const cached=local(jid),all=read('welcome-settings.json',{}),explicit=pick(all[jid]||{});
 if(!remote)return {...cached,...explicit};
 try{
  // Panel values provide defaults; explicit WhatsApp commands survive stale panel snapshots.
  return {...cached,...pick(await remote(jid)),...explicit};
 }catch(error){
  console.error('Boas-vindas: painel indisponível; usando configuração local:',error?.message||error);
  return {...cached,...explicit};
 }
 },
 async patch(jid,patch){
 valid(jid);
 if(!patch||!Object.keys(patch).length||Object.keys(patch).some(k=>!Object.hasOwn(defaults,k)||typeof patch[k]!==typeof defaults[k]||(typeof patch[k]==='string'&&(patch[k].length>400||Array.from(patch[k]).some(ch=>(ch.charCodeAt(0)<32&&![9,10,13].includes(ch.charCodeAt(0)))||ch.charCodeAt(0)===127)))))throw Error('Configuração de boas-vindas inválida.');
 // Persist before contacting the panel so a network failure cannot lose the command.
 const all=read('welcome-settings.json',{});
 all[jid]={...pick(all[jid]||{}),...patch};
 fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,'welcome-settings.json'),tmp=file+'.'+randomUUID()+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(all,null,2));
 fs.renameSync(tmp,file);
 const saved={...local(jid),...pick(all[jid])};
 if(!remote)return saved;
 try{return {...saved,...pick(await remote(jid,patch)),...pick(all[jid])}}
 catch(error){console.error('Boas-vindas: não foi possível sincronizar com o painel; configuração local preservada:',error?.message||error);return saved}
 }
 };
}
export const welcomeStore=createWelcomeStore();
export function memberJid(p){const candidates=typeof p==='string'?[p]:[p?.id,p?.jid,p?.phoneNumber,p?.lid];return candidates.filter(x=>typeof x==='string').map(x=>x.replace(/:\d+@/,'@')).find(x=>/^\d+@(s\.whatsapp\.net|lid|c\.us)$/.test(x))||''}
function configuredRules(group){
 try{const data=JSON.parse(fs.readFileSync(groupRulesFile,'utf8').replace(/^\uFEFF/,'')),value=data?.[group],text=typeof value==='string'?value:value?.texto;return typeof text==='string'?text.trim().slice(0,2500):''}catch{return ''}
}
function currentRules(group,prefix,brand,override,statusOverride){
 const status=statusOverride||moderation.rules(group,brand),panelRules=typeof brand?.customization?.rules==='string'?brand.customization.rules.trim().slice(0,2500):'',manual=typeof override==='string'?override:panelRules||configuredRules(group),lines=['📜 *REGRAS VIGENTES*'];
 if(manual)lines.push('*Regras definidas pelos administradores:*\n'+manual);
 if(status.antilink)lines.push('• Links: fora dos comandos de mídia compatíveis, a mensagem será apagada. As duas primeiras infrações recebem aviso; a terceira tentativa remove o membro. A contagem zera após 24 horas sem novos links.');
 else lines.push('• Antilink: desligado.');
 if(status.antiflood)lines.push('• Antiflood: a 7ª mensagem enviada em até 8 segundos é apagada e o membro é removido.');
 else lines.push('• Antiflood: desligado.');
 if(status.antitodos)lines.push('• Menção a todos: mensagens que mencionem todos os membros são apagadas.');
 else lines.push('• Antitodos: desligado.');
 lines.push('Consulte '+prefix+'regras para ver as regras escritas do grupo.');
 return lines.join('\n\n');
}
export async function welcomeMessage(sock,group,member,template,{includeCommands=false,includeCommunity=false,prefix='.'}={}){
 const jid=memberJid(member);if(!jid)throw Error('Membro sem identificador WhatsApp válido.');
 const mention='@'+jid.split('@')[0];
 let groupName='este grupo';
 if(/\{grupo\}/i.test(template))try{groupName=String((await sock.groupMetadata(group)).subject||'este grupo').slice(0,100)}catch{}
 const text=template.replace(/\{nome\}/gi,()=>mention).replace(/\{grupo\}/gi,()=>groupName);
 const entry=/\{nome\}/i.test(template)?text:mention+' '+text;
 const footer=(includeCommands?'\n\n📋 *'+prefix+'menu* — veja todos os comandos.\n🎨 *'+prefix+'figaudio* — transforme vídeos em figurinhas com som.':'')+(includeCommunity?'\n\n📢 *Comunidade oficial do BOT Paneleiro*\nEntre para acompanhar novidades e participar: '+GROUP_URL:'');
 return {text:entry+footer,mentions:[jid]};
}
export async function deliverWelcome(sock,event,store=welcomeStore,prefix='.',options={}){
 const {id,action,participants}=event||{};
 if(!['add','remove'].includes(action)||!Array.isArray(participants)||!participants.length||!id?.endsWith('@g.us'))return 0;
 const settings=await store.get(id),add=action==='add';
 const joinRulesEnabled=options.joinRulesEnabled??featureEnabled('JOIN_RULES_ENABLED');
 if(!add&&!settings.goodbye)return 0;
 if(add&&!settings.welcome&&!joinRulesEnabled)return 0;
 const template=add?(settings.welcome?(settings.welcomeText||'Bem-vindo(a) ao grupo!'):'Confira as regras vigentes para participar do grupo.'):(settings.goodbyeText||'Saiu do grupo.');
 const ids=[...new Set(participants.map(memberJid).filter(Boolean))];let sent=0;
 for(const jid of ids){try{const message=await welcomeMessage(sock,id,jid,template,{includeCommands:add&&settings.welcome,includeCommunity:add,prefix});if(add&&joinRulesEnabled)message.text+='\n\n'+currentRules(id,prefix,options.brand,options.rules,options.status);await sock.sendMessage(id,message);sent++}catch(e){console.error('Boas-vindas: falha ao enviar mensagem:',e.message)}}
 return sent;
}

