import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const stickerFile=fileURLToPath(new URL('./auth/figurinha-chamada.webp',import.meta.url))
const norm=id=>String(id||'').trim().replace(/:\d+@/,'@').toLowerCase()
const valid=id=>/^\d+@(s\.whatsapp\.net|lid)$/.test(id)
export function isSticker(bytes){return Buffer.isBuffer(bytes)&&bytes.length>=12&&bytes.length<=900*1024&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length}
export function setCallSticker(bytes){
 if(!isSticker(bytes))throw Error('Figurinha WebP inválida ou acima de 900 KB.')
 fs.mkdirSync(path.dirname(stickerFile),{recursive:true})
 fs.writeFileSync(stickerFile+'.tmp',bytes,{mode:0o600});fs.renameSync(stickerFile+'.tmp',stickerFile)
}
export function clearCallSticker(){fs.rmSync(stickerFile,{force:true})}
export function getCallSticker(){try{const bytes=fs.readFileSync(stickerFile);return isSticker(bytes)?bytes:null}catch{return null}}
export function createCallGuard({getSticker=getCallSticker,now=Date.now}={}){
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
   const sticker=getSticker();if(!sticker)continue
   recent=recent.filter(x=>t-x<60000)
   if(recent.length>=5)continue
   recent.push(t);notified.set(caller,t);if(notified.size>4096)notified.delete(notified.keys().next().value)
   try{await sock.sendMessage(caller,{sticker})}catch{console.warn('Chamadas: figurinha não enviada; sem nova tentativa.')}
  }
 }
}
export const handleCalls=createCallGuard()
