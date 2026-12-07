import {parseFigAudioArgs} from './figaudio-cut.mjs'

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

// Only supported media URLs used as an actual sticker command are exempt.
export function isStickerLinkCommand(text,prefix){
 const input=String(text||'').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu,'').trim()
 if(!prefix||!input.startsWith(prefix))return false
 const [name,...args]=input.slice(prefix.length).trim().split(/\s+/)
 const cmd=name.toLowerCase()
 if(/^fig[aá]udio$/u.test(cmd)){
  const parsed=parseFigAudioArgs(args.join(' '))
  return Boolean(parsed?.link&&publicVideo(parsed.link))
 }
 return ['fig','sticker','s'].includes(cmd)&&args.length===1&&Boolean(publicVideo(args[0]))
}

function validSpotifyTrack(raw){
 try{
  const u=new URL(raw)
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname==='open.spotify.com'&&/^\/(?:intl-[a-z]{2}(?:-[A-Z]{2})?\/)?track\/[A-Za-z0-9]{22}\/?$/i.test(u.pathname)
 }catch{return false}
}

// Only exempt commands whose documented input is a supported media URL.
// This keeps ordinary links (and unknown commands used to disguise them) under antilink.
export function isLinkCommandAllowed(text,prefix){
 const input=String(text||'').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu,'').trim()
 if(!prefix||!input.startsWith(prefix))return false
 if(isStickerLinkCommand(input,prefix))return true
 const [name,...args]=input.slice(prefix.length).trim().split(/\s+/)
 const cmd=String(name||'').toLowerCase()
 if(cmd==='tt'&&args[0]?.toLowerCase()==='fig')args.shift()
 if((cmd==='play'||cmd==='youtube')&&args[0]?.toLowerCase()==='direto')args.shift()
 if(args.length!==1)return false
 const videoUrl=(cmd==='play'||cmd==='youtube')?args[0].replace(/(?:\/|\.)(?:mp3|mp4|audio|video)$/i,''):args[0]
 const video=publicVideo(videoUrl)
 if((cmd==='tt')&&video?.platform==='TikTok')return true
 if((cmd==='play'||cmd==='youtube')&&video?.platform==='YouTube')return true
 if(cmd==='spotify'&&validSpotifyTrack(args[0]))return true
 return false
}
