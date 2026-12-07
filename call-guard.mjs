import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const stickerFile=fileURLToPath(new URL('./auth/figurinha-chamada.webp',import.meta.url))
const soundFile=fileURLToPath(new URL('./auth/figurinha-chamada.json',import.meta.url))
const norm=id=>String(id||'').trim().replace(/:\d+@/,'@').toLowerCase()
const valid=id=>/^\d+@(s\.whatsapp\.net|lid)$/.test(id)
export function isSticker(bytes){return Buffer.isBuffer(bytes)&&bytes.length>=12&&bytes.length<=1000*1024&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length}
export function setCallSticker(bytes,audio=null){
 if(!isSticker(bytes))throw Error('Figurinha WebP inválida ou acima de 1000 KB.')
 if(audio&&(!Buffer.isBuffer(audio.data)||audio.data.length>2*1024*1024))throw Error('Arquivo acima do limite permitido.')
 fs.mkdirSync(path.dirname(stickerFile),{recursive:true})
 const entry={sticker:bytes.toString('base64'),audio:audio?{...audio,data:audio.data.toString('base64')}:null}
 fs.writeFileSync(soundFile+'.tmp',JSON.stringify(entry),{mode:0o600});fs.renameSync(soundFile+'.tmp',soundFile)
}
export function clearCallSticker(){fs.rmSync(stickerFile,{force:true});fs.rmSync(soundFile,{force:true})}
export function getCallMedia(){
 try{const v=JSON.parse(fs.readFileSync(soundFile,'utf8')),sticker=Buffer.from(v.sticker,'base64');if(!isSticker(sticker))return null;return {sticker,audio:v.audio?{...v.audio,data:Buffer.from(v.audio.data,'base64')}:null}}
 catch(e){if(e.code!=='ENOENT')return null}
 try{const sticker=fs.readFileSync(stickerFile);return isSticker(sticker)?{sticker,audio:null}:null}catch{return null}
}
export function getCallSticker(){return getCallMedia()?.sticker||null}
export async function sendMediaSticker(sock,jid,media){
 if(!media.audio)return sock.sendMessage(jid,{sticker:media.sticker})
 const B=await import('@whiskeysockets/baileys'),{montarCampo134}=await import('./lib.mjs'),{brandSticker}=await import('./sticker-brand.mjs')
 const opts={upload:sock.waUploadToServer}
 const fig=await B.prepareWAMessageMedia({sticker:brandSticker(media.sticker)},opts)
 const header=media.sticker
 fig.stickerMessage.isAnimated=header.toString('ascii',12,16)==='VP8X'&&Boolean(header[20]&2)
 const aud=await B.prepareWAMessageMedia({audio:media.audio.data,mimetype:media.audio.mimetype,seconds:media.audio.seconds},opts)
 return sock.relayMessage(jid,{stickerMessage:fig.stickerMessage,__raw134:montarCampo134(fig.stickerMessage,aud.audioMessage)},{messageId:(B.generateMessageIDV2||B.generateMessageID)(sock.user.id)})
}
export function createCallGuard({getSticker=getCallMedia,sendSticker=sendMediaSticker,now=Date.now}={}){
 const seen=new Map(),notified=new Map()
 let recent=[]
 return async function handle(sock,calls,isActive=()=>true){
  for(const call of Array.isArray(calls)?calls:[]){
   if(!isActive())return
   if(call?.status!=='offer'||call.offline||call.fromMe||!call.id||typeof call.from!=='string')continue
   const t=now(),stamp=call.date instanceof Date?call.date.getTime():typeof call.date==='number'?call.date:NaN
   if(Number.isFinite(stamp)&&(t-stamp>120000||stamp-t>30000))continue
   const caller=[norm(call.callerPn),norm(call.from),norm(call.chatId)].find(valid)
   const self=[norm(sock.user?.id),norm(sock.user?.lid)].filter(valid)
   const from=norm(call.from),groupCall=Boolean(call.isGroup||call.groupJid||from.endsWith('@g.us'))
   if((!valid(from)&&!/^\d+(?:-\d+)?@g\.us$/.test(from))||(!caller&&!groupCall)||self.includes(caller)||self.includes(from))continue
   const key=call.id
   if(seen.has(key))continue
   seen.set(key,t);if(seen.size>4096)seen.delete(seen.keys().next().value)
   try{await sock.rejectCall(call.id,call.from)}catch(e){console.warn('Chamadas: não foi possível recusar uma chamada.');continue}
   if(!isActive()||groupCall||!caller||t-(notified.get(caller)??-Infinity)<60000)continue
   const selected=getSticker();if(!selected)continue
   const media=Buffer.isBuffer(selected)?{sticker:selected,audio:null}:selected
   recent=recent.filter(x=>t-x<60000)
   if(recent.length>=5)continue
   recent.push(t);notified.set(caller,t);if(notified.size>4096)notified.delete(notified.keys().next().value)
   try{await sendSticker(sock,caller,media)}catch{console.warn('Chamadas: figurinha não enviada; sem nova tentativa.')}
  }
 }
}
export const handleCalls=createCallGuard()
