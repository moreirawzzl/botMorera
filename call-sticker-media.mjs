import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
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
  remember(m){if(!m?.key?.remoteJid?.endsWith('@g.us')||!m.key.id)return;const media=descriptor(m.message,normalize,soundOf);if(!media)return;const key=m.key.remoteJid+'/'+m.key.id;cache.set(key,{media:{...media,key:m.key},until:now()+ttl});if(cache.size>limit)cache.delete(cache.keys().next().value)},
  get(group,id){const key=group+'/'+id,row=cache.get(key);if(!row||row.until<now()){cache.delete(key);return null}return row.media}
 }
}
export function mediaFailure(error,stage){
 const status=Number(error?.output?.statusCode||error?.response?.status||error?.statusCode||error?.status)
 const code=String(error?.cause?.code||error?.code||'')
 const label=Number.isInteger(status)&&status>=100&&status<=599?'HTTP '+status:/^[A-Z0-9_]{2,40}$/.test(code)?code:'falha de mídia'
 return Object.assign(Error(stage+' ('+label+')'),{statusCode:status,code:code||undefined,cause:error,stage})
}
const norm=id=>String(id||'').replace(/:\d+@/,'@').toLowerCase()
export function quotedMediaKey(c,ctx){
 const self=[c.columbina?.user?.id,c.columbina?.user?.lid,c.columbina?.user?.phoneNumber].map(norm).filter(Boolean)
 return {remoteJid:c.from,id:ctx.stanzaId,participant:ctx.participant||undefined,fromMe:self.includes(norm(ctx.participant))}
}
function bytesOf(value){
 if(Buffer.isBuffer(value)||value instanceof Uint8Array)return Buffer.from(value)
 if(value?.type==='Buffer'&&Array.isArray(value.data))return Buffer.from(value.data)
 if(typeof value==='string'&&/^[A-Za-z0-9+/_=-]+$/.test(value))return Buffer.from(value,'base64')
 return null
}
export async function readMarkedMedia(c,{normalize,soundOf,download,convertImage,convertVideo,refresh}){
 const ctx=contextOf(c.info?.message,normalize)
 if(!ctx?.stanzaId)throw Error('Marque a mensagem original da figurinha, foto ou vídeo.')
 const raw=descriptor(ctx.quotedMessage,normalize,soundOf)
 const marked=raw?{...raw,key:quotedMediaKey(c,ctx)}:null
 const cached=c.columbina?.paneleiroQuotedMedia?.get(c.from,ctx.stanzaId)
 const candidates=[cached,marked].filter(Boolean).sort((a,b)=>Number(Boolean(b.audio))-Number(Boolean(a.audio)))
 const unique=candidates.filter((candidate,i)=>!candidates.slice(0,i).some(previous=>previous.type===candidate.type&&previous.item?.directPath===candidate.item?.directPath&&previous.item?.url===candidate.item?.url&&Boolean(previous.item?.mediaKey)===Boolean(candidate.item?.mediaKey)&&Boolean(previous.audio)===Boolean(candidate.audio)))
 if(!candidates.length)throw Error('Não identifiquei a mídia marcada. Envie novamente a figurinha e responda a ela.')
 let last,visualFallback
 let refreshed=false
 async function fetch(item,type,max,key,allowRefresh=true){
  if(Number(item?.fileLength)>max)throw Error('Arquivo acima do limite permitido.')
  const mediaKey=bytesOf(item?.mediaKey)
  if(mediaKey?.length!==32||!(item.url||item.directPath))throw Error('Mídia sem dados de download. Reenvie a figurinha original.')
  item={...item,mediaKey}
  async function collect(value){
   const parts=[];let length=0
   for await(const part of await download(value,type)){length+=part.length;if(length>max)throw Error('Arquivo acima do limite permitido.');parts.push(part)}
   if(!length)throw Error('Mídia vazia.')
   const result=Buffer.concat(parts,length),hash=bytesOf(item.fileSha256)
   if(hash?.length===32&&!createHash('sha256').update(result).digest().equals(hash))throw Error('Integridade da mídia inválida.')
   return result
  }
  try{return await collect(item)}
  catch(e){
   if(/^(Arquivo acima|Mídia vazia|Integridade)/.test(e.message||''))throw e
   const status=Number(e?.output?.statusCode||e?.response?.status||e?.statusCode||e?.status)
   if(allowRefresh&&!refreshed&&refresh&&key?.id&&[403,404,410].includes(status)){
    refreshed=true
    let fresh
    try{fresh=await refresh(key,item,type)}catch(err){throw mediaFailure(err,'Não consegui recuperar a mídia do WhatsApp')}
    if(fresh?.directPath||fresh?.url){try{return await collect({...item,...fresh,mediaKey:bytesOf(fresh.mediaKey)||item.mediaKey})}catch(err){throw mediaFailure(err,'Download após recuperação')}} 
   }
   throw mediaFailure(e,'Download de '+(type==='sticker'?'figurinha':type==='audio'?'áudio':type==='video'?'vídeo':'imagem'))
  }
 }

 for(const candidate of unique){
  try{
   let bytes=await fetch(candidate.item,candidate.type,candidate.type==='sticker'?LIMIT:INPUT_LIMIT,candidate.key)
   if(candidate.type==='image'){try{bytes=await convertImage(bytes)}catch(e){throw mediaFailure(e,'Conversão de imagem')}}
   if(candidate.type==='video'){try{const converted=await convertVideo(bytes,candidate.item);return Buffer.isBuffer(converted)?{bytes:converted,audio:null}:converted}catch(e){if(/^Use um vídeo/.test(e.message||''))throw e;throw mediaFailure(e,'Conversão de vídeo')}}
   let audio=null
   if(candidate.audio){
    try{const data=await fetch(candidate.audio,'audio',AUDIO_LIMIT,candidate.key,false);audio={data,mimetype:candidate.audio.mimetype||'audio/ogg; codecs=opus',seconds:Math.max(1,Math.min(30,Number(candidate.audio.seconds)||1))}}
    catch(e){visualFallback={bytes,audio:null,audioWarning:e.message};last=e;continue}
   }
   return audio?{bytes,audio}:visualFallback||{bytes,audio}
  }catch(e){last=e}
 }
 if(visualFallback)return visualFallback
 throw last||Error('Não consegui baixar a mídia.')
}
export async function loadCallSticker(c){
 const B=await import('@whiskeysockets/baileys')
 const {audioDaFigurinha}=await import('./lib.mjs')
 return readMarkedMedia(c,{
  normalize:B.normalizeMessageContent,soundOf:audioDaFigurinha,download:B.downloadContentFromMessage,
  refresh:typeof c.columbina?.updateMediaMessage==='function'?async(key,item,type)=>{
   const updated=await c.columbina.updateMediaMessage({key,message:{[type+'Message']:{...item}}})
   return B.normalizeMessageContent(updated?.message)?.[type+'Message']
  }:undefined,
  convertImage:async bytes=>{
   const sharp=(await import('sharp')).default
   return sharp(bytes,{limitInputPixels:20_000_000}).rotate().resize(512,512,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).webp({quality:80}).toBuffer()
  },
  convertVideo:convertVideoMedia
 })
}
export async function convertVideoMedia(bytes,item={}){
 const {temAudio,duracao,gerarAudio,gerarFigurinha}=await import('./lib.mjs')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-call-'))
 try{
  const input=path.join(dir,'input.mp4');fs.writeFileSync(input,bytes)
  const duration=Number(item.seconds)||await duracao(input)
  if(!Number.isFinite(duration)||duration<=0)throw Error('Use um vídeo válido de até 10 segundos.')
  // Like .figaudio, use the first ten seconds.
  const seconds=Math.min(duration,10),sticker=await gerarFigurinha(input,path.join(dir,'sticker.webp'),seconds,900*1024)
  let audio=null
  if(await temAudio(input)){const output=path.join(dir,'audio.ogg');await gerarAudio(input,output,seconds);audio={data:fs.readFileSync(output),mimetype:'audio/ogg; codecs=opus',seconds:Math.max(1,Math.round(await duracao(output)))}}
  return {bytes:sticker,audio}
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
export async function loadCallStickerFile(){
 const dir=fileURLToPath(new URL('./auth/',import.meta.url))
 for(const ext of ['webp','mp4']){
  const file=path.join(dir,'figurinha-chamada-entrada.'+ext)
  if(!fs.existsSync(file))continue
  if(fs.statSync(file).size>(ext==='webp'?LIMIT:INPUT_LIMIT))throw Error('Arquivo acima do limite permitido.')
  const bytes=fs.readFileSync(file)
  return ext==='webp'?{bytes,audio:null}:convertVideoMedia(bytes)
 }
 throw Error('Arquivo não encontrado. Envie figurinha-chamada-entrada.webp ou figurinha-chamada-entrada.mp4 para a pasta auth.')
}
