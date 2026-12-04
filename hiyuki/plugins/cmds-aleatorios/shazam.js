const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
let active=0,used=0,day=''
const cooldowns=new Map()
const sizeLimit=8*1024*1024
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x||{},k)
const hasViewOnce=m=>['viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension'].some(k=>own(m,k))||Boolean(m?.ephemeralMessage?.message&&hasViewOnce(m.ephemeralMessage.message))
function extract(message,normalize){
 if(hasViewOnce(message))return null
 const m=normalize(message),ctx=m?.extendedTextMessage?.contextInfo||m?.videoMessage?.contextInfo
 const raw=ctx?.quotedMessage||m
 if(hasViewOnce(raw))return null
 const q=normalize(raw)
 for(const type of ['audio','video']){const media=q?.[type+'Message'];if(media&&!media.viewOnce)return {media,type}}
 return null
}
const safeLink=(s)=>{try{const u=new URL(s);return u.protocol==='https:'&&['open.spotify.com','song.link','music.apple.com','odesli.co'].includes(u.hostname)?u.href:''}catch{return ''}}
const clean=s=>String(s||'').replace(/[\r\n\u0000-\u001f]/g,' ').slice(0,180)
function resultText(r){
 const lines=['🎵 *MÚSICA IDENTIFICADA*','', '🎧 '+clean(r.title),'🎤 '+clean(r.artist)]
 if(r.album)lines.push('💿 '+clean(r.album))
 if(r.release_date)lines.push('📅 '+clean(r.release_date))
 const spotify=safeLink(r.spotify?.external_urls?.spotify),song=safeLink(r.song_link)
 if(spotify)lines.push('', 'Spotify: '+spotify)
 if(song&&song!==spotify)lines.push('Ouvir: '+song)
 return lines.join('\n')
}
async function recognize(bytes,token,fetcher=fetch){
 const form=new FormData();form.set('api_token',token);form.set('return','spotify');form.set('file',new Blob([bytes],{type:'audio/mpeg'}),'trecho.mp3')
 const res=await fetcher('https://api.audd.io/',{method:'POST',body:form,signal:AbortSignal.timeout(25000),redirect:'error'})
 if(!res.ok)throw Error('HTTP '+res.status)
 const body=await res.json()
 if(body.status!=='success')throw Error('API_ERROR')
 return body.result
}
async function execute(c){
 const token=process.env.AUDD_API_TOKEN?.trim()
 if(!token)return c.reply('Identificação musical ainda não configurada pelo responsável do bot.')
 const B=await import('@whiskeysockets/baileys')
 const source=extract(c.info?.message,B.normalizeMessageContent)
 if(!source)return c.reply('Marque um áudio ou vídeo comum e envie '+c.prefix+'shazam. Os primeiros 12 segundos serão enviados ao serviço AudD para reconhecimento; use somente mídia que você pode compartilhar.')
 const size=Number(source.media.fileLength||0)
 if(size>sizeLimit)return c.reply('Use áudio ou vídeo de até 8 MB.')
 if(active>=2)return c.reply('Reconhecimento ocupado; tente daqui a pouco.')
 const now=Date.now(),today=new Date(now).toISOString().slice(0,10),configured=Number(process.env.AUDD_DAILY_LIMIT||30),max=Number.isSafeInteger(configured)&&configured>0?Math.min(configured,500):30
 if(today!==day){day=today;used=0}
 if(used>=max)return c.reply('Limite diário de reconhecimento atingido.')
 for(const [id,time] of cooldowns)if(time+60000<=now)cooldowns.delete(id)
 if(cooldowns.has(c.from))return c.reply('Aguarde 1 minuto entre reconhecimentos nesta conversa.')
 active++;cooldowns.set(c.from,now)
 let dir
 try{
  const chunks=[];let total=0
  for await(const chunk of await B.downloadContentFromMessage(source.media,source.type)){total+=chunk.length;if(total>sizeLimit)throw Error('TOO_LARGE');chunks.push(chunk)}
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-reconhecer-'))
  const input=path.join(dir,'entrada'),output=path.join(dir,'trecho.mp3')
  fs.writeFileSync(input,Buffer.concat(chunks),{mode:0o600})
  const {ffmpeg}=await import('../../../lib.mjs')
  await ffmpeg(['-i',input,'-t','12','-vn','-ac','1','-ar','44100','-c:a','libmp3lame','-b:a','96k',output])
  const clip=fs.readFileSync(output);if(!clip.length||clip.length>512*1024)throw Error('BAD_AUDIO')
  if(used>=max)return c.reply('Limite diário de reconhecimento atingido.')
  used++
  const r=await recognize(clip,token)
  if(!r?.title||!r?.artist)return c.reply('Não reconheci a música. Tente um trecho mais nítido, sem conversa por cima.')
  return c.reply(resultText(r))
 }catch(e){console.warn('[shazam] Falha no reconhecimento:',/^HTTP \d{3}$/.test(e.message||'')?e.message:e.message==='API_ERROR'?'API recusou o pedido':'mídia ou serviço indisponível');return c.reply('Não consegui reconhecer esse áudio. Tente outro trecho ou mais tarde.')}
 finally{active--;if(dir)fs.rmSync(dir,{recursive:true,force:true})}
}
module.exports={name:'shazam',description:'Identifica música de áudio/vídeo marcado e traz o link do Spotify; envia 12 segundos ao AudD.',aliases:['identificarmusica'],execute,extract,recognize,resultText}
