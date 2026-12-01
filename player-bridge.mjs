import {isPermanentOwner} from './owner-policy.mjs';
import fs from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
const root=new URL('./hiyuki/database/',import.meta.url),stateFile=new URL('./auth/player-links.json',import.meta.url),blockedFile=new URL('./auth/player-blocked.json',import.meta.url);
const secret=process.env.BOT_BRIDGE_SECRET||'',base=process.env.BOT_PANEL_URL||'';
const enabled=Boolean(/^https:\/\//.test(base)&&/^[a-f0-9]{64}$/i.test(secret));
const read=(f,fallback)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return fallback}};
const write=(f,d)=>{const tmp=new URL(f.href+'.'+randomUUID()+'.tmp');fs.writeFileSync(tmp,JSON.stringify(d),{mode:0o600});fs.renameSync(tmp,f)};
const norm=id=>String(id||'').replace(/:\d+@/,'@');
export async function idsFor(sock,key){const raw=key.fromMe?[sock.user?.id,sock.user?.lid]:key.remoteJid?.endsWith('@g.us')?[key.participant,key.participantAlt]:[key.remoteJid,key.remoteJidAlt];const ids=new Set(raw.filter(Boolean).map(norm));for(const id of [...ids])try{const m=sock.signalRepository?.lidMapping;const a=id.endsWith('@lid')?await m?.getPNForLID?.(id):await m?.getLIDForPN?.(id);if(a)ids.add(norm(a));}catch{}return ids}
const canonical=ids=>[...ids].find(i=>i.endsWith('@s.whatsapp.net'))||[...ids][0];
export function remoteBlocked(ids){const rows=read(blockedFile,[]);return Array.isArray(rows)&&rows.some(id=>ids.has(id));}
export async function isRemoteBlocked(sock,key,owner){const ids=await idsFor(sock,key),owners=new Set((Array.isArray(owner)?owner:[owner]).map(norm));return ![...ids].some(id=>owners.has(id))&&!key.fromMe&&remoteBlocked(ids);}
async function api(path,data){if(!enabled)throw Error('Integração indisponível');const url=new URL('/api/profile/'+path,base);if(url.protocol!=='https:'||url.username||url.password)throw Error('URL inválida');const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function snapshot(aliases){const data=read(new URL('aura-jogo.json',root),{}),det=read(new URL('detetive-v2.json',root),{}),black=read(new URL('blackjack.json',root),{}),stats=read(new URL('player-xp.json',root),{});let aura=0,groups=0,detetive=0,blackjack=0,truco=0,velha=0,xp=0;const max=(obj,fn)=>Math.max(0,...aliases.map(id=>Number(fn(obj?.[id]))||0));for(const g of Object.values(data)){const a=max(g?.players,p=>p?.score);if(aliases.some(id=>Object.hasOwn(g?.players||{},id)))groups++;aura+=a;velha+=Object.values(g?.soloPrizes||{}).filter(p=>p?.id&&aliases.includes(p.id)&&p.amount>0).length;}for(const g of Object.values(det))detetive+=max(g?.wins,p=>p);for(const g of Object.values(black))blackjack+=max(g?.wins,p=>p);for(const id of aliases){const x=stats[id]||{};xp=Math.max(xp,x.xp||0);truco=Math.max(truco,x.truco||0)}return {aura,groups,detetive,blackjack,truco,velha,xp:xp+detetive*100+blackjack*50}}
export function recordXP(id,kind='command'){if(!id)return;const f=new URL('player-xp.json',root),d=read(f,{}),k=norm(id),s=d[k]||(d[k]={xp:0,last:0,truco:0});const now=Date.now();if(kind==='truco'){s.truco++;s.xp+=100;}else{if(now-s.last<60000)return;s.last=now;s.xp+=10;}write(f,d)}
export const isLinkCommand=text=>/^\.(?:vincular|vincullar)(?:\s|$)/i.test(text);
export async function linkPlayer(sock,m,text,owner){
 if(!isLinkCommand(text))return false;
 const jid=m.key.remoteJid,group=jid?.endsWith('@g.us'),ids=await idsFor(sock,m.key),id=canonical(ids);
 if(!id||!/^\d{5,24}@(lid|s\.whatsapp\.net)$/.test(id))return true;
 // Outgoing messages in someone else's private chat must never disclose a code for our account.
 if(m.key.fromMe&&!group&&!ids.has(norm(jid)))return true;
 const email=text.trim().split(/\s+/)[1]?.toLowerCase();
 let deletion='';
 if(group&&email){try{await sock.sendMessage(jid,{delete:m.key});deletion='Solicitei a exclusão da mensagem com seu Gmail. ';}catch{deletion='Não consegui apagar a mensagem; peça a um administrador para removê-la. ';}}
 if(!email||!/^[a-z0-9.+_-]{1,64}@gmail\.com$/.test(email)||text.trim().split(/\s+/).length!==2){
 await sock.sendMessage(jid,{text:deletion+'Use .vincular seu@gmail.com no privado do bot. Em grupo, tentamos apagar a mensagem que contém o Gmail. O código é entregue apenas no privado.'});return true;
 }
 const destination=group?id:jid;
 try{
 const code=randomBytes(16).toString('hex');await api('issue',{waId:id,email,code});const d=read(stateFile,{});d[id]=[...ids];write(stateFile,d);
 await sock.sendMessage(destination,{text:'🔐 VINCULAÇÃO DE JOGADOR\nEntre em https://site-bot-kappa.vercel.app/perfil com o mesmo Gmail e cole o código abaixo. Válido por 10 minutos, uma única vez. Nunca compartilhe.\n\n'+code+'\n\nSeu perfil mostra XP, nível, medalhas e jogos. O saldo permanece separado por grupo.'});
 if(group)await sock.sendMessage(jid,{text:deletion+'✅ Código enviado no privado do solicitante.'});
 }catch(e){console.error('[Arena] Vinculação falhou:',e.message==='Integração indisponível'?'BOT_PANEL_URL/BOT_BRIDGE_SECRET não configurados':/^HTTP \d{3}$/.test(e.message)?e.message:e.name);await sock.sendMessage(jid,{text:deletion+'Não consegui entregar o código. '+(!enabled?'A integração do bot com o site está indisponível. Avise o responsável.':'Abra uma conversa privada com o bot e tente .vincular novamente. Se persistir, avise o responsável.')});}
 return true;
}
let events=[],busy=false,cursor=0;
export function recordOperation(command,elapsed,failed){if(!/^[a-z0-9_-]{1,40}$/.test(command))return;events.push({id:randomUUID(),command,elapsed:Math.min(3600000,Math.max(0,Math.round(elapsed))),failed:!!failed});if(events.length>1000)events.shift()}
export function startPlayerBridge(){if(!enabled)return;async function poll(){if(busy)return;busy=true;try{const controls=await api('controls',{});if(Array.isArray(controls.blocked))write(blockedFile,controls.blocked);const batch=events.slice(0,30);if(batch.length){await api('ops',{events:batch});const sent=new Set(batch.map(e=>e.id));events=events.filter(e=>!sent.has(e.id))}const links=Object.entries(read(stateFile,{}));for(let i=0;i<Math.min(5,links.length);i++){const [id,aliases]=links[(cursor+i)%links.length];await api('sync',{waId:id,stats:snapshot(aliases)})}cursor=links.length?(cursor+5)%links.length:0}catch(e){console.error('[Arena] Sincronização indisponível:',e.message)}finally{busy=false}}void poll();setInterval(poll,15000).unref()}
