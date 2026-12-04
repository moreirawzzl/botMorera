import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import music from './hiyuki/arquivos/js/musicas.js'
import youtubeSession from './hiyuki/arquivos/js/youtube-session.js'
import tikTok from './hiyuki/plugins/downloads/tt.js'

const maxBytes=32*1024*1024
let active=0

// Accept post URLs only; discard share tracking and arbitrary redirect parameters.
export function publicVideo(raw){
 let u
 try{u=new URL(raw)}catch{return null}
 if(u.protocol!=='https:' || u.username || u.password || u.port || raw.length>2048)return null
 const host=u.hostname.replace(/^www\./,''),p=u.pathname
 let platform,id
 if(['youtube.com','m.youtube.com','youtu.be'].includes(host)){
  id=host==='youtu.be'?p.slice(1):p==='/watch'?u.searchParams.get('v'):p.match(/^\/shorts\/([\w-]+)\/?$/)?.[1]
  if(!/^[\w-]{11}$/.test(id||''))return null
  return {platform:'YouTube',url:'https://www.youtube.com/watch?v='+id}
 }
 if(host==='instagram.com' && /^\/(?:reels?|p|tv)\/[\w-]+\/?$/.test(p))platform='Instagram'
 if(['facebook.com','m.facebook.com','web.facebook.com'].includes(host)){
  if(/^\/watch\/?$/.test(p) && /^\d+$/.test(u.searchParams.get('v')||''))return {platform:'Facebook',url:'https://www.facebook.com/watch/?v='+u.searchParams.get('v')}
  if(/^\/(?:reels?\/\d+|share\/[rv]\/[\w-]+|[\w.%-]+\/videos\/(?:[\w%-]+\/)?\d+)\/?$/.test(p))platform='Facebook'
 }
 if(host==='fb.watch' && /^\/[\w-]+\/?$/.test(p))platform='Facebook'
 if((['tiktok.com','m.tiktok.com'].includes(host) && /^\/(?:@[\w.-]+\/video\/\d+|t\/[\w-]+)\/?$/.test(p)) || (['vt.tiktok.com','vm.tiktok.com'].includes(host)&&/^\/[\w-]+\/?$/.test(p)))platform='TikTok'
 if(['x.com','twitter.com'].includes(host) && /^\/(?:[\w]+|i\/web)\/status\/\d+(?:\/video\/\d+)?\/?$/.test(p))platform='X'
 if(host==='vimeo.com' && /^\/\d+\/?$/.test(p))platform='Vimeo'
 if(host==='reddit.com' && /^\/r\/\w+\/comments\/[a-z\d]+(?:\/[\w%-]*)?\/?$/i.test(p))platform='Reddit'
 if(!platform)return null
 u.search='';u.hash=''
 return {platform,url:u.href}
}

export function stickerLink(args,quoted){
 const text=String(args||quoted?.conversation||quoted?.extendedTextMessage?.text||'').trim()
 return /^https?:\/\//i.test(text)?text:null
}

export async function downloadStickerVideo(raw){
 const post=publicVideo(raw)
 if(!post)throw Error('Use um link HTTPS de vídeo do Instagram, YouTube, Facebook, TikTok, X, Reddit ou Vimeo.')
 if(active>=2)throw Error('Já estou baixando dois vídeos. Tente novamente em instantes.')
 active++
 let dir
 try{
  if(post.platform==='TikTok')return await tikTok.download(post.url)
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-link-'))
  const cookies=post.platform==='YouTube'?youtubeSession.prepareSession(process.env.YTDLP_COOKIES_FILE||'/home/container/privado/youtube-cookies.txt',dir).args:[]
  await music.runDownloader(['--ignore-config','--no-playlist','--playlist-end','1','--use-extractors','default,-generic',...cookies,'--match-filters','!is_live & live_status!=?is_upcoming & availability=?public','--no-progress','--fixup','never','--max-filesize','32M','-f','best[height<=720][ext=mp4]/best[height<=720]/bestvideo[height<=720]+bestaudio/best/bestvideo[height<=720]','--merge-output-format','mkv','-o',path.join(dir,'clip.%(ext)s'),'--',post.url],{timeout:90000,maxBuffer:1024*1024,windowsHide:true})
  const name=fs.readdirSync(dir).find(n=>/^clip\.(?:mp4|webm|mkv|mov|flv|3gp|ts)$/i.test(n))
  if(!name)throw Error('no media')
  const file=path.join(dir,name),size=fs.statSync(file).size
  if(!size||size>maxBytes)throw Error('size')
  return fs.readFileSync(file)
 }catch{
  throw Error(post.platform+' não entregou um vídeo público de até 32 MB. Você também pode enviar o vídeo aqui e responder a ele com o comando.')
 }finally{active--;if(dir)fs.rmSync(dir,{recursive:true,force:true})}
}
