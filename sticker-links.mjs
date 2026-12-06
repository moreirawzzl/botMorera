import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import music from './hiyuki/arquivos/js/musicas.js'
import youtubeSession from './hiyuki/arquivos/js/youtube-session.js'
import tikTok from './hiyuki/plugins/downloads/tt.js'

const maxBytes=32*1024*1024
let active=0

import {publicVideo} from './sticker-link-policy.mjs'
export {publicVideo} from './sticker-link-policy.mjs'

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
 }catch(error){
  const failure = Error(post.platform+' não entregou um vídeo público de até 32 MB. Você também pode enviar o vídeo aqui e responder a ele com o comando.')
  // Keep transient errors visible to the existing one-retry policy without exposing URLs or logs.
  const status = error.response?.status ?? error.statusCode ?? error.cause?.status
  const detail = [error.message, error.stderr, error.cause?.message].join(' ')
  failure.code = error.cause?.code ?? error.code
  failure.statusCode = status ?? Number(detail.match(/HTTP(?: Error)?[: ]+(408|425|429|500|502|503|504)\b/i)?.[1] ?? 0)
  if (!failure.statusCode && /timed? ?out|connection reset|socket hang up|fetch failed|temporarily unavailable|serviço de download do TikTok está indisponível|^no media\b/i.test(detail)) {
    failure.statusCode = 503
  }
  throw failure
 }finally{active--;if(dir)fs.rmSync(dir,{recursive:true,force:true})}
}

