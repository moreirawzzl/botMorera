import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const LIMIT=1000*1024,INPUT_LIMIT=8*1024*1024,AUDIO_LIMIT=2*1024*1024
const wrappers=['futureProofMessage','associatedChildMessage','deviceSentMessage','ephemeralMessage','stickerWithAudioMessage','documentWithCaptionMessage']
function isViewOnce(message,depth=0){if(!message||depth>8)return false;if(message.viewOnceMessage||message.viewOnceMessageV2||message.viewOnceMessageV2Extension)return true;return wrappers.some(key=>isViewOnce(message[key]?.message,depth+1))}
function descriptor(message,normalize,soundOf,depth=0){
 if(!message||depth>8||isViewOnce(message))return null
 const sound=soundOf(message)
 if(sound?.sticker&&!sound.sticker.viewOnce)return {type:'sticker',item:sound.sticker,audio:sound.audio}
 for(const type of ['sticker','image','video']){
  const item=message[type+'Message'];if(item&&!item.viewOnce)return {type,item}
 }
 for(const key of wrappers){const found=descriptor(message[key]?.message,normalize,soundOf,depth+1);if(found)return found}
 const normalized=normalize(message)
 if(normalized&&normalized!==message)return descriptor(normalized,()=>null,soundOf,depth+1)
 return null
}
function contextOf(message,normalize){
 const m=normalize(message)||message
 return m?.extendedTextMessage?.contextInfo||m?.imageMessage?.contextInfo||m?.videoMessage?.contextInfo||m?.documentMessage?.contextInfo||null
}
export function createQuotedMediaCache({now=Date.now,limit=200,ttl=15*60000,normalize=x=>x,soundOf=()=>null}={}){
 const cache=new Map()
 return {
  remember(m){if(!m?.key?.remoteJid?.endsWith('@g.us')||!m.key.id)return;const media=descriptor(m.message,normalize,soundOf);if(!media)return;const key=m.key.remoteJid+'/'+m.key.id;cache.set(key,{media,until:now()+ttl});if(cache.size>limit)cache.delete(cache.keys().next().value)},
  get(group,id){const key=group+'/'+id,row=cache.get(key);if(!row||row.until<now()){cache.delete(key);return null}return row.media}
 }
}
export async function readMarkedMedia(c,{normalize,soundOf,download,convertImage,convertVideo}){
 const ctx=contextOf(c.info?.message,normalize)
 if(!ctx?.stanzaId)throw Error('Marque a mensagem original da figurinha, foto ou vídeo.')
 const marked=descriptor(ctx.quotedMessage,normalize,soundOf)
 const cached=c.columbina?.paneleiroQuotedMedia?.get(c.from,ctx.stanzaId)
 const candidates=[cached,marked].filter(Boolean).sort((a,b)=>Number(Boolean(b.audio))-Number(Boolean(a.audio)))
 const unique=candidates.filter((candidate,i)=>!candidates.slice(0,i).some(previous=>previous.type===candidate.type&&previous.item?.directPath===candidate.item?.directPath&&previous.item?.url===candidate.item?.url&&Boolean(previous.item?.mediaKey)===Boolean(candidate.item?.mediaKey)&&Boolean(previous.audio)===Boolean(candidate.audio)))
 if(!candidates.length)throw Error('Não identifiquei a mídia marcada. Envie novamente a figurinha e responda a ela.')
 let last
 async function fetch(item,type,max){
  if(Number(item?.fileLength)>max)throw Error('Arquivo acima do limite permitido.')
  if(!item?.mediaKey||!(item.url||item.directPath))throw Error('Mídia sem dados de download. Reenvie a figurinha original.')
  const parts=[];let length=0
  for await(const part of await download(item,type)){length+=part.length;if(length>max)throw Error('Arquivo acima do limite permitido.');parts.push(part)}
  if(!length)throw Error('Mídia vazia.')
  return Buffer.concat(parts,length)
 }
 for(const candidate of unique){
  try{
   let bytes=await fetch(candidate.item,candidate.type,candidate.type==='sticker'?LIMIT:INPUT_LIMIT)
   if(candidate.type==='image')bytes=await convertImage(bytes)
   if(candidate.type==='video')bytes=await convertVideo(bytes,candidate.item)
   let audio=null
   if(candidate.audio){
    const data=await fetch(candidate.audio,'audio',AUDIO_LIMIT)
    audio={data,mimetype:candidate.audio.mimetype||'audio/ogg; codecs=opus',seconds:Math.max(1,Math.min(30,Number(candidate.audio.seconds)||1))}
   }
   return {bytes,audio}
  }catch(e){last=e}
 }
 throw last||Error('Não consegui baixar a mídia.')
}
export async function loadCallSticker(c){
 const B=await import('@whiskeysockets/baileys')
 const {audioDaFigurinha,gerarFigurinha}=await import('./lib.mjs')
 return readMarkedMedia(c,{
  normalize:B.normalizeMessageContent,soundOf:audioDaFigurinha,download:B.downloadContentFromMessage,
  convertImage:async bytes=>{
   const sharp=(await import('sharp')).default
   return sharp(bytes,{limitInputPixels:20_000_000}).rotate().resize(512,512,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).webp({quality:80}).toBuffer()
  },
  convertVideo:async(bytes,item)=>{
   const duration=Number(item.seconds)
   if(!Number.isFinite(duration)||duration<=0||duration>10)throw Error('Use um vídeo de até 10 segundos.')
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-call-'))
   try{const input=path.join(dir,'input.mp4');fs.writeFileSync(input,bytes);return await gerarFigurinha(input,path.join(dir,'sticker.webp'),duration,900*1024)}finally{fs.rmSync(dir,{recursive:true,force:true})}
  }
 })
}
