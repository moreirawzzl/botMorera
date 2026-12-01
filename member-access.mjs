import {idsFor} from './player-bridge.mjs';
const base=process.env.BOT_PANEL_URL||'',secret=process.env.BOT_BRIDGE_SECRET||'';
const enabled=Boolean(base&&/^[a-f0-9]{64}$/i.test(secret));
const valid=s=>typeof s==='string'&&/^\d{5,25}@(s\.whatsapp\.net|lid)$/.test(s);
const norm=s=>String(s||'').replace(/:\d+@/,'@');
export async function memberRequest(data){
 if(!enabled)throw Error('Integração com o painel não configurada.');
 const url=new URL('/api/bridge/member-access',base);
 if(url.protocol!=='https:'||url.username||url.password)throw Error('URL do painel inválida.');
 const r=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(8000)});
 const j=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(j.error||'Painel HTTP '+r.status);return j;
}
export async function memberCheck(sock,m,command){
 if(!m.key.remoteJid?.endsWith('@g.us')||!enabled)return {allowed:true};
 try{
 const ids=[...await idsFor(sock,m.key)].filter(valid);
 if(!ids.length)return {allowed:false,reason:'Não consegui identificar seu usuário para conferir as permissões.'};
 return await memberRequest({action:'check',jid:m.key.remoteJid,ids,command,message:m.key.id});
 }catch(e){console.error('Permissões do painel:',e.message);return {allowed:false,reason:'Não consegui consultar as permissões do grupo. Tente novamente.'};}
}
export async function manageMember(c){
 if(!c.isGroup||!c.isAdm)return c.reply('Somente administradores do grupo.');
 const cmd=c.prefix+'limites',op=(c.args[0]||'').toLowerCase();
 if(!op||op==='ajuda')return c.reply('👥 *PERMISSÕES E LIMITES*\n'+cmd+' listar\n'+cmd+' @pessoa comandos 20\n'+cmd+' @pessoa figurinhas 10\n'+cmd+' @pessoa comandos ilimitado\n'+cmd+' @pessoa bloquear fig\n'+cmd+' @pessoa liberar fig\n'+cmd+' @pessoa remover\nLimites por dia, horário de Brasília. Use número com DDI ou mencione a pessoa.');
 try{
 if(op==='listar'){const r=await memberRequest({action:'list',jid:c.from});if(!r.members.length)return c.reply('Nenhuma restrição cadastrada.');return c.reply(r.members.slice(0,30).map(m=>m.member.split('@')[0]+' — comandos '+m.used_commands+'/'+(m.command_limit??'∞')+', figurinhas '+m.used_stickers+'/'+(m.sticker_limit??'∞')+', bloqueados: '+(m.denied.join(', ')||'nenhum')).join('\n')+(r.members.length>30?'\nVeja o restante no site.':''));}
 const mentions=c.info.message?.extendedTextMessage?.contextInfo?.mentionedJid||[];
 let target=mentions.length===1?norm(mentions[0]):/^\+?\d{10,15}$/.test(op)?op.replace(/^\+/,'')+'@s.whatsapp.net':'';
 if(!valid(target)||mentions.length>1)return c.reply('Marque um membro ou informe seu número com DDI.');
 const row=c.groupMembers.find(m=>[m.id,m.lid,m.phoneNumber].map(norm).includes(target));
 const ids=new Set([target,...(row?[row.id,row.lid,row.phoneNumber]:[])].map(norm).filter(valid));
 for(const id of [...ids])try{const map=c.columbina.signalRepository?.lidMapping;const a=norm(id.endsWith('@lid')?await map?.getPNForLID?.(id):await map?.getLIDForPN?.(id));if(valid(a))ids.add(a);}catch{}
 if(!row&&!c.groupMembers.some(m=>[m.id,m.lid,m.phoneNumber].map(norm).some(id=>ids.has(id))))return c.reply('O número não foi localizado neste grupo.');
 const action=c.args[1]?.toLowerCase(),value=c.args[2]?.toLowerCase(),data={jid:c.from,ids:[...ids]};
 if(action==='remover'){await memberRequest({...data,action:'remove'});return c.reply('✅ Restrições removidas no site e no bot.');}
 if(['comandos','figurinhas'].includes(action)){
 if(value!=='ilimitado'&&!/^\d{1,5}$/.test(value||''))return c.reply('Informe um limite de 0 a 10000 ou ilimitado.');
 await memberRequest({...data,action:'set',operation:action==='comandos'?'commands':'stickers',value:value==='ilimitado'?null:Number(value)});
 }else if(['bloquear','liberar'].includes(action)&&value){
 const name=value.startsWith(c.prefix)?value.slice(c.prefix.length):value;
 const plugin=c.commandManager.ObterComando(name);
 const canonical=plugin?.originalName||plugin?.name||name;
 await memberRequest({...data,action:'set',operation:action==='bloquear'?'block':'allow',command:canonical});
 }else return c.reply('Use '+cmd+' para ver os exemplos.');
 return c.reply('✅ Permissão salva no painel. Válida para as duas sessões.');
 }catch(e){return c.reply('Não foi possível salvar: '+e.message);}
}
