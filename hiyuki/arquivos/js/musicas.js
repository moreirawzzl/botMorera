const fs=require('node:fs'), path=require('node:path')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const os=require('node:os')
const {prepareSession,statusLabels,isLoginRefusal}=require('./youtube-session')
const run=promisify(execFile)
let activeDownloads=0
const cache=path.resolve(__dirname,'../../database/musicas')
const sessions=new Map()
const ttl=5*60*1000
let token, tokenUntil=0
function resolveSessionFile(dir){
 const configured=process.env.YTDLP_COOKIES_FILE?.trim()
 if(configured)return configured
 const hostedSession='/home/container/privado/youtube-cookies.txt'
 if(fs.existsSync(hostedSession))return hostedSession
 // Some hosts expose secrets as environment variables instead of allowing a
 // private file upload. Decode only into this request's private temp directory.
 const encoded=(process.env.YTDLP_COOKIES_BASE64||'').replace(/\\s+/g,'')
 if(!encoded)return null
 if(encoded.length>3*1024*1024)throw Error('Sessão do YouTube excede o limite de 2 MB.')
 const cookies=Buffer.from(encoded,'base64')
 const canonical=cookies.toString('base64').replace(/=+$/,'')
 if(!cookies.length||cookies.length>2*1024*1024||canonical!==encoded.replace(/=+$/,''))throw Error('YTDLP_COOKIES_BASE64 inválido.')
 const target=path.join(dir,'youtube-cookies.txt')
 fs.writeFileSync(target,cookies,{mode:0o600,flag:'wx'})
 return target
}
function ytdlp(){
 if(process.env.YTDLP_PATH)return process.env.YTDLP_PATH
 if(process.platform==='win32'&&process.env.LOCALAPPDATA){
  const winget=path.join(process.env.LOCALAPPDATA,'Microsoft','WinGet','Packages','yt-dlp.yt-dlp_Microsoft.Winget.Source_8wekyb3d8bbwe','yt-dlp.exe')
  if(fs.existsSync(winget))return winget
 }
 return 'yt-dlp'
}
// Hosts that only install npm dependencies may lack a system yt-dlp.
let installing
async function installDownloader(){
 const assets={linux:{x64:'yt-dlp_linux',arm64:'yt-dlp_linux_aarch64'},win32:{x64:'yt-dlp.exe'}}
 const asset=assets[process.platform]?.[process.arch]
 if(!asset)throw Error('Instale yt-dlp para esta plataforma.')
 const folder=path.join(process.env.XDG_CACHE_HOME||path.join(os.homedir(),'.cache'),'paneleiro')
 const target=path.join(folder,asset)
 if(fs.existsSync(target))return target
 fs.mkdirSync(folder,{recursive:true})
 const tmp=fs.mkdtempSync(path.join(folder,'install-'))
 try{
  const base='https://github.com/yt-dlp/yt-dlp/releases/latest/download/'
  const sums=await fetch(base+'SHA2-256SUMS',{signal:AbortSignal.timeout(20000)})
  if(!sums.ok)throw Error('Falha ao obter verificação do yt-dlp.')
  const entry=(await sums.text()).split(/\r?\n/).map(line=>line.trim().split(/\s+\*?/)).find(parts=>parts[1]===asset)
  if(!entry || !/^[a-f0-9]{64}$/i.test(entry[0]))throw Error('Verificação do yt-dlp indisponível.')
  const binary=await fetch(base+asset,{signal:AbortSignal.timeout(120000)})
  if(!binary.ok)throw Error('Falha ao obter yt-dlp.')
  const file=path.join(tmp,asset)
  const {pipeline}=require('node:stream/promises')
  const hash=require('node:crypto').createHash('sha256')
  await pipeline(binary.body,async function* (source){for await(const chunk of source){hash.update(chunk);yield chunk}},fs.createWriteStream(file,{mode:0o700}))
  if(hash.digest('hex')!==entry[0])throw Error('Verificação do yt-dlp falhou.')
  fs.renameSync(file,target)
  return target
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
async function runDownloader(args,opts){
 let exe=ytdlp()
 async function invoke(){
  try{return await run(exe,['--js-runtimes','node',...args],opts)}
  catch(error){if(!/no such option: --js-runtimes/i.test(error.stderr||''))throw error;return run(exe,args,opts)}
 }
 try{return await invoke()}
 catch(error){
  if(error.code!=='ENOENT'||process.env.YTDLP_PATH)throw error
  installing??=installDownloader().finally(()=>{installing=undefined})
  exe=await installing
  return invoke()
 }
}
async function json(url,options={}) {
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(15000)})
 if(!r.ok) throw Error('Serviço retornou HTTP '+r.status)
 return r.json()
}
async function spotifyToken(){
 if(token && Date.now()<tokenUntil) return token
 const id=process.env.SPOTIFY_CLIENT_ID,secret=process.env.SPOTIFY_CLIENT_SECRET
 if(!id||!secret) throw Error('Configure SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET.')
 const r=await json('https://accounts.spotify.com/api/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'})
 token=r.access_token;tokenUntil=Date.now()+(r.expires_in-30)*1000;return token
}
function youtubeId(q){
 try{const u=new URL(q);if(u.hostname==='youtu.be')return u.pathname.slice(1);if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(u.hostname))return u.searchParams.get('v')||u.pathname.match(/^\/(?:shorts|live)\/([^/]+)/)?.[1]}catch{}
}
// Pesquisa inspirada na função Youtoba de PSYKHE; integração independente.
async function youtube(q){
 const key=process.env.YOUTUBE_API_KEY
 const id=youtubeId(q)
 if(/^https?:\/\//i.test(q)&&(!id||! /^[\w-]{11}$/.test(id)))throw Error('Use um link válido de vídeo do YouTube.')
 if(id)return [{title:'Vídeo do YouTube',url:'https://www.youtube.com/watch?v='+id,service:'youtube'}]
 if(key){
  try{
   const u=new URL('https://www.googleapis.com/youtube/v3/search')
   u.search=new URLSearchParams({key,part:'snippet',q,type:'video',maxResults:'5'})
   const r=await json(u)
   const items=(r.items||[]).map(x=>({title:x.snippet.title,url:'https://www.youtube.com/watch?v='+x.id.videoId,service:'youtube'}))
   if(items.length)return items
  }catch{console.warn('[play] Busca pela API indisponível, tentando busca alternativa.')}
 }
 try{
   const mod=require('youtube-sr');const api=mod.default||mod.YouTube||mod
   const results=await api.search(q,{limit:5,type:'video'})
   const items=results.filter(x=>/^[\w-]{11}$/.test(x.id)).slice(0,5).map(x=>({title:x.title||'Vídeo do YouTube',url:'https://www.youtube.com/watch?v='+x.id,duration:x.durationFormatted,service:'youtube'}))
   if(items.length)return items
  }catch(e){console.log('Pesquisa alternativa yt-dlp:',e.code||e.name)}
  const target='ytsearch5:'+q.slice(0,250)
  const {stdout}=await runDownloader(['--ignore-config','--no-playlist','--flat-playlist','--dump-json','--skip-download','--',target],{timeout:45000,maxBuffer:4*1024*1024,windowsHide:true})
  return stdout.trim().split('\n').filter(Boolean).slice(0,5).map(line=>JSON.parse(line)).filter(x=>/^[\w-]{11}$/.test(x.id)).map(x=>({title:x.title||'Vídeo do YouTube',url:'https://www.youtube.com/watch?v='+x.id,service:'youtube'}))
}
async function spotify(q){
 let id
 try{
  const u=new URL(q)
  if(u.hostname==='open.spotify.com')id=u.pathname.match(/^\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{22})\/?$/i)?.[1]
 }catch{}
 if(/^https?:\/\//i.test(q)&&!id)return []
 if(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET){
  try{
   const t=await spotifyToken(),headers={Authorization:'Bearer '+t}
   const r=await json(id?'https://api.spotify.com/v1/tracks/'+id:'https://api.spotify.com/v1/search?'+new URLSearchParams({q,type:'track',limit:'5'}),{headers})
   const tracks=(id?[r]:r.tracks?.items||[]).filter(x=>x?.name&&x.artists?.length&&x.external_urls?.spotify)
   if(tracks.length)return tracks.slice(0,5).map(x=>({title:x.name+' — '+x.artists.map(a=>a.name).join(', '),url:x.external_urls.spotify,preview:x.preview_url}))
  }catch(e){console.warn('[spotify] Catálogo oficial indisponível:',/^Serviço retornou HTTP \d{3}$/.test(e.message||'')?e.message:'falha na consulta','— usando busca alternativa do YouTube.')}
 }else{console.warn('[spotify] Credenciais da API do Spotify não configuradas; usando fonte alternativa.')}
 if(!id)return youtube(q)
 const url='https://open.spotify.com/track/'+id
 const data=await json('https://open.spotify.com/oembed?'+new URLSearchParams({url}))
 if(!data.title)return []
 // oEmbed pode omitir o artista. Deixe o usuário escolher a gravação.
 return youtube([data.title,data.author_name].filter(Boolean).join(' '))
}
async function downloadYouTube(ctx,item){
 const id=youtubeId(item.url)
 if(!id||!/^[\w-]{11}$/.test(id))return ctx.reply('Link de vídeo inválido.')
 if(activeDownloads>=2)return ctx.reply('Conversor ocupado. Tente novamente em instantes.')
 activeDownloads++
 let dir,stage='baixar a mídia do YouTube',sessionStatus='missing'
 try {
  const url='https://www.youtube.com/watch?v='+id
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'bot-paneleiro-musica-'))
  const video=item.format==='mp4'
  await ctx.reply('🎵 Preparando '+(video?'vídeo':'áudio')+': '+item.title)
  const session=prepareSession(resolveSessionFile(dir),dir)
  sessionStatus=session.status
  console.log('[play]',statusLabels[sessionStatus])
  const authentication=session.args
  const filter='!is_live & live_status!=?is_upcoming'+(authentication.length?' & availability=public':'')
  // O bot converte o arquivo para o WhatsApp. Prefira uma faixa direta e evite
  // que o yt-dlp tente corrigir o contêiner com outro FFmpeg antes dessa etapa.
  const format=video
   ? 'best[ext=mp4][height<=480][protocol=https]/best[ext=mp4][height<=480]/best[height<=480]'
   : 'bestaudio[ext=m4a][protocol=https]/bestaudio[protocol=https]/bestaudio[ext=m4a]/bestaudio/best'
  const download=(credentials)=>runDownloader(['--ignore-config','--no-playlist',...credentials,'--match-filters',filter,'--no-progress','--fixup','never','--max-filesize','64M','-f',format,'-o',path.join(dir,'audio.%(ext)s'),'--',url],{timeout:120000,maxBuffer:8*1024*1024,windowsHide:true})
  // Do not retry without credentials after a refusal: it hides the first
  // failure and increases requests to a service that has denied access.
  const {stdout,stderr}=await download(authentication)
  const loginWarning=isLoginRefusal(String(stderr||''));if(loginWarning)console.warn('[play] O YouTube informou um problema de autenticação durante a consulta.')
  const input=fs.readdirSync(dir).find(n=>/^audio\.[a-z0-9]+$/i.test(n)&&!/\.(part|ytdl)$/i.test(n))
  if(!input && /does not pass filter|does not match filter/i.test(stdout))return ctx.reply('Escolha uma gravação pública disponível no YouTube.')
  if(!input&&loginWarning)return ctx.reply('O YouTube exigiu autenticação e não liberou o arquivo. Abra a gravação aqui: '+item.url)
  if(!input)return ctx.reply('O YouTube não entregou um arquivo dentro do limite de 64 MB. Abra a gravação aqui: '+item.url)
  stage='converter a mídia'
  const {ffmpeg}=await import('../../../lib.mjs')
  const output=path.join(dir,video?'saida.mp4':'saida.mp3')
  let mediaFile=output
  let mime=video?'video/mp4':'audio/mpeg'
  try{await ffmpeg(['-i',path.join(dir,input),...(video?['-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart']:['-vn','-c:a','libmp3lame','-b:a','128k']),output])
  }catch(error){
   if(video || !/\.m4a$/i.test(input))throw error
   mediaFile=path.join(dir,input)
   mime='audio/mp4'
  }
  stage='enviar o arquivo ao WhatsApp'
  const size=fs.statSync(mediaFile).size
  if(size>64*1024*1024)return ctx.reply('O arquivo convertido ultrapassou 64 MB.')
  const media={url:mediaFile}
  const payload=size>16*1024*1024
   ? {document:media,mimetype:mime,fileName:'musica'+path.extname(mediaFile)}
   : video?{video:media,mimetype:mime}:{audio:media,mimetype:mime}
  return await ctx.columbina.sendMessage(ctx.from,payload,{quoted:ctx.info})
 }catch(error){
  const details=String(error.stderr||'').split(/\r?\n/).findLast(line=>line.includes('ERROR:'))||error.code||String(error.message||error.name).split('\n')[0]
  console.error('[play]',stage,String(details).replace(/https?:\/\/\S+/g,'[url]').slice(0,360))
  const diagnostic=String(error.stderr||error.message||'')
  if(isLoginRefusal(diagnostic)){
   console.error('[play]',sessionStatus==='ready'?'O YouTube recusou a autenticação apesar de carregar os cookies.':statusLabels[sessionStatus])
   const hint=sessionStatus==='ready'
    ? 'A sessão configurada foi recusada; será necessário renová-la no servidor.'
    : 'A hospedagem precisa de uma sessão válida. Configure YTDLP_COOKIES_FILE ou YTDLP_COOKIES_BASE64 nas variáveis secretas do servidor.'
   return ctx.reply('O YouTube não autorizou o áudio nesta hospedagem. '+hint+' Não envie cookies no grupo nem no GitHub. Abra a gravação aqui: '+item.url)
  }
  if(/HTTP Error 429/i.test(diagnostic))return ctx.reply('O YouTube limitou os pedidos por enquanto. Tente mais tarde.')
  if(/HTTP Error 403/i.test(diagnostic))
   return ctx.reply('O YouTube recusou o acesso desta hospedagem ao arquivo. Abra a gravação aqui: '+item.url)
  if(/private video|video unavailable|video is unavailable|members.only/i.test(diagnostic))
   return ctx.reply('Esse vídeo está privado, indisponível ou restrito. Escolha outro resultado.')
  if(['ENOENT','EACCES','ENOEXEC'].includes(error.code) && stage==='baixar a mídia do YouTube')
   return ctx.reply('O servidor não conseguiu iniciar o downloader. O responsável pode conferir a linha [play] no console.')
  return ctx.reply('Não consegui '+stage+'. '+(stage==='enviar o arquivo ao WhatsApp'?'Tente o envio novamente.':'Você pode abrir a faixa aqui: '+item.url))
 }finally{activeDownloads--;if(dir)fs.rmSync(dir,{recursive:true,force:true})}
}
async function deliver(ctx,item){
 if(item.service==='youtube')return downloadYouTube(ctx,item)
 let versions
 try{versions=await youtube(item.title+' official audio')}catch{}
 if(versions?.length){
  await ctx.reply('🎧 '+item.title+'\n'+item.url+'\nÁudio via YouTube.')
  return downloadYouTube(ctx,versions[0])
 }
 await ctx.reply('Nenhuma gravação encontrada no YouTube. Faixa no Spotify:\n'+item.url+(item.preview?'\nEnviando a prévia disponível.':''))
 if(!item.preview)return
 const u=new URL(item.preview)
 if(u.protocol!=='https:'||!['p.scdn.co','audio-fa.scdn.co','audio-ak-spotify-com.akamaized.net'].includes(u.hostname))return
 const r=await fetch(u,{signal:AbortSignal.timeout(15000),redirect:'error'})
 if(!r.ok)return
 const reader=r.body.getReader(),chunks=[];let total=0
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>5*1024*1024){await reader.cancel();return}chunks.push(Buffer.from(value))}}finally{reader.releaseLock()}
 await ctx.columbina.sendMessage(ctx.from,{audio:Buffer.concat(chunks),mimetype:'audio/mpeg'},{quoted:ctx.info})
}
async function execute(ctx,service,options={}){
 const command=options.command||(service==='youtube'?'play':service)
 let q=ctx.q?.trim()
 if(service==='youtube'&&q?.startsWith('direto ')){options={...options,first:true};q=q.slice(7).trim()}
 let format=options.format||'mp3'
 if(service==='youtube'&&q){const m=q.match(/(?:\/|\.)(mp3|mp4|audio|video)$/i);if(m){format=/mp4|video/i.test(m[1])?'mp4':'mp3';q=q.slice(0,-m[0].length).trim()}}
 if(!q)return ctx.reply('Use '+ctx.prefix+command+' nome da música ou link.')
 const owner=ctx.from+'|'+ctx.sender+'|'+service+'|'+command
 const now=Date.now()
 for(const [k,v] of sessions)if(v.until<now)sessions.delete(k)
 try{
  if(/^[1-5]$/.test(q)){
   const s=sessions.get(owner),item=s?.items[Number(q)-1]
   if(!item)return ctx.reply('Faça uma pesquisa primeiro. A seleção expira em 5 minutos.')
   return await deliver(ctx,item)
  }
  const items=await (service==='youtube'?youtube(q):spotify(q))
  if(!items.length)return ctx.reply('Nenhum resultado encontrado.'+(service==='youtube'?' Pesquise diretamente: https://www.youtube.com/results?search_query='+encodeURIComponent(q):''))
  if(service==='youtube')for(const item of items)item.format=format
  if(service==='youtube'&&options.first)return await deliver(ctx,items[0])
  if(items.length===1)return await deliver(ctx,items[0])
  if(sessions.size>=500)sessions.delete(sessions.keys().next().value)
  sessions.set(owner,{items,until:now+ttl})
  const source=service==='spotify' && items[0].service==='youtube'?' (YouTube)':''
  return ctx.reply('🎵 *'+command.toUpperCase()+' — RESULTADOS'+source+'*\n\n'+items.map((x,i)=>(i+1)+'. '+x.title+(x.duration?' • '+x.duration:'')).join('\n')+'\n\nEscolha com '+ctx.prefix+command+' 1 até '+items.length+'.\nSeleção válida por 5 minutos.')
 }catch(e){console.error('[play] falha na busca:',e.code||e.name);return ctx.reply(service==='youtube'?'A busca no YouTube falhou. Você pode pesquisar aqui: https://www.youtube.com/results?search_query='+encodeURIComponent(q)+'\nOu envie o link direto com '+ctx.prefix+command+'.':'Não consegui consultar o Spotify agora.')}
}
function clear(){sessions.clear();if(!fs.existsSync(cache)||!fs.lstatSync(cache).isDirectory()||fs.lstatSync(cache).isSymbolicLink())return 0;let n=0;for(const e of fs.readdirSync(cache,{withFileTypes:true})){if(e.isFile()){fs.unlinkSync(path.join(cache,e.name));n++}}return n}
module.exports={execute,clear,runDownloader}
