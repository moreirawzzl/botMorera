import {randomBytes} from 'node:crypto';
import {generateWAMessageFromContent,proto,jidNormalizedUser} from '@whiskeysockets/baileys';
const pending=new Map();
const ttl=5*60*1000;
function prune(){const now=Date.now();for(const [id,v] of pending)if(v.until<=now)pending.delete(id);while(pending.size>2000)pending.delete(pending.keys().next().value);}
const ids=k=>[k.participant,k.participantAlt,k.remoteJid?.endsWith('@g.us')?null:k.remoteJid,k.remoteJidAlt].filter(Boolean).map(jidNormalizedUser);
export function consumeButton(content,key){let id;try{id=JSON.parse(content?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson||'{}').id;}catch{return null;}id=id||content?.buttonsResponseMessage?.selectedButtonId||content?.listResponseMessage?.singleSelectReply?.selectedRowId;if(typeof id!=='string'||!id.startsWith('pan:'))return null;prune();const v=pending.get(id);if(!v||v.chat!==key.remoteJid||(!v.shared&&!ids(key).some(x=>v.owners.includes(x))))return null;if(!v.shared)for(const [k,a] of pending)if(a.batch===v.batch)pending.delete(k);return v;}
export async function choices(ctx,text,options,{shared=false,quote=false,mentions=[]}={}){
 if(!options.length)return ctx.reply(text);
 const fallback=()=>ctx.columbina.sendMessage(ctx.from,{text:text+'\n\n'+options.map(o=>o.label+' — '+o.command).join('\n'),mentions},{quoted:ctx.info});
 if(process.env.PANELEIRO_BUTTONS==='0')return fallback();
 prune();const batch=randomBytes(12).toString('hex'),keys=[];
 const rows=options.slice(0,20).map(o=>{const id='pan:'+randomBytes(16).toString('hex');keys.push(id);pending.set(id,{batch,chat:ctx.from,owners:[ctx.sender,...ids(ctx.info.key)].filter(Boolean).map(jidNormalizedUser),shared,command:o.command,original:quote?ctx.info.message:null,until:Date.now()+ttl});return {id,title:String(o.label).slice(0,70),description:String(o.description||'').slice(0,100)}});
 try{const buttons=rows.length<=3?rows.map(o=>({name:'quick_reply',buttonParamsJson:JSON.stringify({display_text:o.title,id:o.id})})):[{name:'single_select',buttonParamsJson:JSON.stringify({title:'Escolher opção',sections:[{title:'Opções',rows}]})}];
 const msg=generateWAMessageFromContent(ctx.from,{viewOnceMessage:{message:{messageContextInfo:{deviceListMetadata:{},deviceListMetadataVersion:2},interactiveMessage:proto.Message.InteractiveMessage.create({body:{text:text+'\n\n'+options.map(o=>o.label+' — '+o.command).join('\n')},footer:{text:'BOT Paneleiro • alternativas por texto acima'},contextInfo:{mentionedJid:mentions},nativeFlowMessage:{buttons}})}}},{userJid:ctx.columbina.user.id,quoted:ctx.info});
 await ctx.columbina.relayMessage(ctx.from,msg.message,{messageId:msg.key.id});return msg;
 }catch(e){for(const id of keys)pending.delete(id);console.warn('Native Flow indisponível:',e?.message);return fallback();}
}
