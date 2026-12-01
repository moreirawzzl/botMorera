const recent=new Map(),busy=new Set(),MAX=16*1024*1024
const normalize=s=>String(s||'').trim()
const once=['viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension']
function unwrap(m){for(let i=0;i<5&&m;i++){if(once.some(k=>m[k]))throw Error('Mídia de visualização única não pode ser republicada.');if(m.ephemeralMessage){m=m.ephemeralMessage.message;continue}return m}return null}
function extract(info,q){
 const top=unwrap(info.message)||{},context=top.extendedTextMessage?.contextInfo||top.imageMessage?.contextInfo||top.videoMessage?.contextInfo||{};
 if(context.remoteJid&&context.remoteJid!==info.key.remoteJid)throw Error('Use apenas mídia deste grupo.');
 const source=unwrap(context.quotedMessage||top)||{};
 const image=source.imageMessage,video=source.videoMessage,audio=source.audioMessage;
 const type=image?'image':video?'video':audio?'audio':'text',item=image||video||audio;
 if(item?.viewOnce)throw Error('Mídia de visualização única não pode ser republicada.');
 const text=normalize(q)||normalize(context.quotedMessage?(source.conversation||source.extendedTextMessage?.text||item?.caption):'');
 if(text.length>700)throw Error('Use texto ou legenda de até 700 caracteres.');
 if(type==='text'&&!text)throw Error('Digite um texto ou responda a uma foto, vídeo ou áudio.');
 if(item&&Number(item.fileLength)>MAX)throw Error('Mídia acima de 16 MB.');
 if(['video','audio'].includes(type)&&Number(item.seconds)>60)throw Error('Use vídeo ou áudio de até 60 segundos.');
 return {type,item,text}
}
function wrapStatus(inner,type,author){
 const key={text:'extendedTextMessage',image:'imageMessage',video:'videoMessage',audio:'audioMessage'}[type];
 if(!inner?.[key])throw Error('Formato de status indisponível.');
 return {groupStatusMessageV2:{message:{[key]:{...inner[key],contextInfo:{isGroupStatus:true,statusAttributions:[{type:6,groupStatus:{authorJid:author}}]}}}}}
}
async function download(baileys,item,type){
 const chunks=[];let size=0;
 for await(const part of await baileys.downloadContentFromMessage(item,type)){size+=part.length;if(size>MAX)throw Error('Mídia acima de 16 MB.');chunks.push(part)}
 if(!size)throw Error('Mídia vazia.');
 return Buffer.concat(chunks)
}
module.exports={name:'statusgrupo',aliases:['gstatus','postarstatus'],category:'admin',description:'Publica status de texto, foto, vídeo ou áudio no grupo atual. Ex.: .statusgrupo Bom dia!',
 async execute(c){
 if(!c.isGroup||!c.from.endsWith('@g.us'))return c.reply('Este comando só funciona dentro de grupos.');
 if(!c.isAdm&&!c.isDono)return c.reply('Somente administradores podem publicar pelo bot.');
 const brand=String(c.brand?.name||'BOT PANELEIRO').replace(/[\r\n*_]/g,'').slice(0,60);
 const heading='╭─ *'+brand+'*\n│ 📢 Status do grupo\n╰────────────';
 let data;try{data=extract(c.info,c.rawArgs||c.q)}catch(e){return c.reply(heading+'\n\n'+e.message+'\nEx.: '+c.prefix+'statusgrupo Bom dia!')}
 const now=Date.now();for(const [id,t] of recent)if(now-t>60000)recent.delete(id);
 if(busy.has(c.from)||recent.has(c.from))return c.reply('Aguarde um minuto entre publicações de status.');
 if(busy.size>=3)return c.reply('O bot está publicando outros status. Tente novamente.');
 busy.add(c.from);recent.set(c.from,now);
 try{
 const b=await import('@whiskeysockets/baileys'),sock=c.columbina;
 if(!b.proto?.Message||typeof sock.relayMessage!=='function'||!sock.user?.id)throw Error('Protocolo indisponível.');
 const author=b.jidNormalizedUser(sock.user.id);let inner;
 if(data.type==='text'){inner={extendedTextMessage:{text:data.text,font:1,backgroundArgb:0xff302443,textArgb:0xffffffff}}}
 else{
 const bytes=await download(b,data.item,data.type);
 const media=data.type==='audio'?{audio:bytes,mimetype:data.item.mimetype||'audio/ogg; codecs=opus',ptt:true}:{[data.type]:bytes,caption:data.text,mimetype:data.type==='video'?'video/mp4':'image/jpeg'};
 inner=await b.prepareWAMessageMedia(media,{upload:sock.waUploadToServer});
 }
 const wrapped=wrapStatus(inner,data.type,author);
 const verified=b.proto.Message.decode(b.proto.Message.encode(b.proto.Message.fromObject(wrapped)).finish());
 if(!verified.groupStatusMessageV2?.message)throw Error('Versão da biblioteca sem suporte ao protocolo.');
 const generated=b.generateWAMessageFromContent(c.from,wrapped,{userJid:author});
 if(!generated.message?.groupStatusMessageV2||!generated.key?.id)throw Error('Não foi possível montar status.');
 await sock.relayMessage(c.from,generated.message,{messageId:generated.key.id});
 return c.reply(heading+'\n\n✅ Status enviado ao WhatsApp.\n▸ Visibilidade: grupo atual.\nConfira a exibição no aplicativo.');
 }catch(e){console.error('[statusgrupo] falha',e?.name||'Error');return c.reply(heading+'\n\nNão foi possível confirmar o envio. Confira a disponibilidade do status de grupo no WhatsApp. Nenhum status pessoal será enviado como alternativa.')}
 finally{busy.delete(c.from)}
 },extract,wrapStatus};
