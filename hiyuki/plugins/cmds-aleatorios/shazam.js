const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {parseEnv}=require('node:util')
const envFile=path.resolve(__dirname,'../../../.env')
// Node --env-file respects inherited vars first. The bot's explicit private
// .env is authoritative for this integration, so a stale panel var cannot
// override the token. Read only local configuration; never log its values.
function resolveAuddSettings({file=envFile,env=process.env}={}){
 let config={},fileStatus='ausente'
 try{
  const stat=fs.statSync(file);if(!stat.isFile()||stat.size>512*1024)throw Error('Arquivo inválido')
  config=parseEnv(fs.readFileSync(file,'utf8'));fileStatus='lido'
 }catch(e){if(e.code!=='ENOENT')fileStatus='inacessível'}
 const has=Object.hasOwn(config,'AUDD_API_TOKEN')
 const environment=String(env.AUDD_API_TOKEN||'').trim()
 const token=has?String(config.AUDD_API_TOKEN||'').trim():environment
 const daily=Number(Object.hasOwn(config,'AUDD_DAILY_LIMIT')?config.AUDD_DAILY_LIMIT:env.AUDD_DAILY_LIMIT||30)
 const limit=Number.isSafeInteger(daily)&&daily>0?Math.min(daily,500):30
 return {token,limit,source:has?'.env':environment?'variável do processo':'ausente',conflict:has&&!!environment&&token!==environment,fileStatus}
}
let active=0,day='',dailyBudget={used:0,reserved:0}
const cooldowns=new Map(),inFlight=new Set()
const sizeLimit=16*1024*1024
const wrappers=['ephemeralMessage','deviceSentMessage','documentWithCaptionMessage','associatedChildMessage','futureProofMessage']
function hasViewOnce(m,depth=0){if(!m||depth>8)return false;return Boolean(m.viewOnceMessage||m.viewOnceMessageV2||m.viewOnceMessageV2Extension)||wrappers.some(k=>hasViewOnce(m[k]?.message,depth+1))}
function contextOf(m){return m?.extendedTextMessage?.contextInfo||m?.videoMessage?.contextInfo||m?.documentMessage?.contextInfo}
function extract(message,normalize){
 if(hasViewOnce(message))return null
 const m=normalize(message)||message,ctx=contextOf(m),raw=ctx?.quotedMessage||m
 if(hasViewOnce(raw))return null
 const q=normalize(raw)||raw
 for(const type of ['audio','video','document']){
  const media=q?.[type+'Message']
  if(media&&!media.viewOnce&&(type!=='document'||/^(audio|video)\//i.test(media.mimetype||'')))return {media,type,context:ctx?.quotedMessage?ctx:null}
 }
 return null
}
const safeLink=(s)=>{try{const u=new URL(s);return u.protocol==='https:'&&['open.spotify.com','song.link','lis.tn','music.apple.com','odesli.co'].includes(u.hostname)?u.href:''}catch{return ''}}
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
function err(code){return Object.assign(Error(code),{code})}
async function recognize(bytes,token,fetcher=fetch){
 const form=new FormData();form.set('api_token',token);form.set('return','spotify');form.set('file',new Blob([bytes],{type:'audio/mpeg'}),'trecho.mp3')
 const res=await fetcher('https://api.audd.io/',{method:'POST',body:form,signal:AbortSignal.timeout(30000),redirect:'error'})
 if(!res.ok)throw err('HTTP_'+res.status)
 const body=await res.json()
 if(body.status!=='success'){
  const n=Number(body.error?.error_code??body.error?.code)
  throw err(Number.isInteger(n)&&n>0&&n<10000?'AUDD_'+n:'AUDD_ERROR')
 }
 return Array.isArray(body.result)?body.result[0]||null:body.result
}
function parseOffset(q){
 const text=String(q||'').trim();if(!text)return null
 if(/^\d{1,4}$/.test(text))return Number(text)
 const m=text.match(/^(\d{1,2}):([0-5]\d)$/);if(m)return Number(m[1])*60+Number(m[2])
 return NaN
}
function selectOffset(duration,requested){
 if(!Number.isFinite(duration)||duration<3)throw err('SHORT_AUDIO')
 if(requested!==null){
  if(!Number.isFinite(requested)||requested<0||requested>duration-3)throw err('BAD_OFFSET')
  return requested
 }
 return Math.floor(Math.max(0,Math.min(15,(duration-12)/2)))
}
function clipArgs(input,output,offset,length=12){return ['-ss',String(offset),'-i',input,'-t',String(length),'-map','0:a:0','-vn','-ac','2','-ar','44100','-c:a','libmp3lame','-b:a','128k',output]}

function scanCount(duration,requested=null){
 selectOffset(duration,requested)
 return requested===null?Math.ceil(duration/12):1
}
function planScan(duration,requested=null){
 const count=scanCount(duration,requested)
 if(requested!==null)return [{offset:requested,length:Math.min(12,duration-requested)}]
 // Balance the segments so a tiny final remainder is not sent as a separate
 // unusable sample. Every segment covers a distinct part of the original.
 const length=duration/count
 return Array.from({length:count},(_,i)=>({offset:i*length,length:i===count-1?duration-i*length:length}))
}
function reserveScan(budget,count,max){
 if(budget.used+budget.reserved+count>max)return null
 budget.reserved+=count
 let pending=count
 return {
  attempt(){if(!pending)throw err('SCAN_BUDGET');pending--;budget.reserved--;budget.used++},
  release(){budget.reserved-=pending;pending=0}
 }
}
async function scanAudio(plan,convert,identify,onAttempt){
 const results=[]
 for(const part of plan){
  const clip=await convert(part)
  onAttempt()
  const match=await identify(clip)
  results.push({...part,match:match?.title&&match?.artist?match:null})
 }
 return results
}
const matchKey=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()
function summarizeMatches(results){
 const groups=new Map()
 for(const part of results){
  if(!part.match)continue
  const key=JSON.stringify([matchKey(part.match.artist),matchKey(part.match.title)])
  if(!groups.has(key))groups.set(key,{match:part.match,offsets:[]})
  groups.get(key).offsets.push(part.offset)
 }
 return [...groups.values()].sort((a,b)=>b.offsets.length-a.offsets.length)
}
function timestamp(seconds){
 const n=Math.floor(seconds)
 return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
}
function scanReply(results,duration,requested,prefix){
 const groups=summarizeMatches(results),total=results.length
 const scope=requested===null?'Áudio inteiro: '+timestamp(duration)+' · '+total+' trecho(s) analisado(s).':'Trecho a partir de '+timestamp(requested)+'.'
 if(!groups.length)return '🔎 Não encontrei uma música com segurança.\n'+scope+'\nTente um áudio mais nítido ou use '+prefix+'shazam 20 para consultar um ponto específico.'
 if(groups.length===1){
  const winner=groups[0],possible=total>1&&winner.offsets.length===1
  return (possible?resultText(winner.match).replace('MÚSICA IDENTIFICADA','POSSÍVEL MÚSICA'):resultText(winner.match))+'\n\n'+scope+'\nCorrespondência em '+winner.offsets.length+'/'+total+' trecho(s).'+(possible?' Só um trecho correspondeu; identificação incerta.':'')
 }
 const lines=['🎵 *MAIS DE UMA MÚSICA ENCONTRADA*','',scope,'As respostas diferem entre trechos; confira as possibilidades:']
 for(const g of groups){
  lines.push('', '🎧 '+clean(g.match.title)+' — '+clean(g.match.artist),'Trecho(s): '+g.offsets.map(timestamp).join(', ')+' ('+g.offsets.length+'/'+total+')')
  const link=safeLink(g.match.spotify?.external_urls?.spotify)||safeLink(g.match.song_link)
  if(link)lines.push(link)
 }
 return lines.join('\n')
}

async function collect(source,download){
 if(Number(source.media?.fileLength||0)>sizeLimit)throw err('TOO_LARGE')
 const chunks=[];let total=0
 for await(const chunk of await download(source.media,source.type)){total+=chunk.length;if(total>sizeLimit)throw err('TOO_LARGE');chunks.push(chunk)}
 if(!total)throw err('EMPTY_MEDIA')
 return Buffer.concat(chunks,total)
}
const statusOf=e=>Number(e?.output?.statusCode||e?.response?.status||e?.statusCode||e?.status)
async function downloadMedia(c,source,B){
 try{return await collect(source,B.downloadContentFromMessage)}
 catch(e){
  if(![403,404,410].includes(statusOf(e))||typeof c.columbina?.updateMediaMessage!=='function')throw e
  const {quotedMediaKey}=await import('../../../call-sticker-media.mjs')
  const key=source.context?.stanzaId?quotedMediaKey(c,source.context):c.info?.key
  if(!key?.id)throw e
  const updated=await c.columbina.updateMediaMessage({key,message:{[source.type+'Message']:{...source.media}}})
  if(hasViewOnce(updated?.message))throw err('VIEW_ONCE')
  const fresh=B.normalizeMessageContent(updated?.message)?.[source.type+'Message']
  if(!fresh||fresh.viewOnce||!(fresh.url||fresh.directPath))throw e
  return collect({...source,media:{...source.media,...fresh}},B.downloadContentFromMessage)
 }
}
function errorReply(e,stage,prefix){
 const code=e.code
 if(['AUDD_900','AUDD_901','AUDD_903','HTTP_401','HTTP_403'].includes(code))return 'A API de identificação musical recusou o token. O responsável precisa verificar AUDD_API_TOKEN no servidor.'
 if(code==='AUDD_400'||code==='TOO_LARGE')return 'Arquivo muito grande. Envie um áudio ou vídeo de até 16 MB.'
 if(['AUDD_300','AUDD_500','SHORT_AUDIO','EMPTY_MEDIA','BAD_AUDIO'].includes(code))return 'A música não pôde ser analisada. Envie pelo menos 3 segundos de música nítida, de preferência 12.'
 if(code==='BAD_OFFSET')return 'O trecho indicado está fora do áudio. Tente '+prefix+'shazam 0.'
 if(code==='VIEW_ONCE')return 'Não reconheço mídia de visualização única.'
 if(code==='HTTP_429')return 'O serviço de reconhecimento limitou os pedidos. Tente mais tarde.'
 if(stage==='baixar')return 'Não consegui baixar a mídia do WhatsApp. Reenvie o áudio/vídeo original e marque a nova mensagem.'
 if(stage==='converter')return 'Não consegui extrair áudio da mídia. Envie áudio ou vídeo com som.'
 return 'O serviço de reconhecimento musical não respondeu corretamente. Tente mais tarde.'
}
async function execute(c){
 const config=resolveAuddSettings(),{token}=config
 if(!token){console.warn('[shazam] token ausente; .env='+config.fileStatus);return c.reply('Identificação musical ainda não configurada pelo responsável do bot.')}
 if(config.conflict)console.warn('[shazam] variável do processo diferente do arquivo; usando .env do bot.')
 const requested=parseOffset(c.q)
 if(Number.isNaN(requested))return c.reply('Use '+c.prefix+'shazam ou '+c.prefix+'shazam 20 (a partir de 20 segundos).')
 const B=await import('@whiskeysockets/baileys')
 const source=extract(c.info?.message,B.normalizeMessageContent)
 if(!source)return c.reply('Marque um áudio, vídeo ou arquivo de música comum e envie '+c.prefix+'shazam. O áudio inteiro será analisado em trechos de até 12 segundos enviados ao AudD; compartilhe somente mídia autorizada.')
 if(Number(source.media.fileLength||0)>sizeLimit)return c.reply('Use áudio ou vídeo de até 16 MB.')
 if(inFlight.has(c.from))return c.reply('Já estou analisando um áudio nesta conversa. Aguarde o resultado.')
 if(active>=2)return c.reply('Reconhecimento ocupado; tente daqui a pouco.')
 const now=Date.now(),today=new Date(now).toISOString().slice(0,10),max=config.limit
 if(today!==day){day=today;dailyBudget={used:0,reserved:0}}
 const budget=dailyBudget
 if(budget.used+budget.reserved>=max)return c.reply('Limite diário de reconhecimento atingido.')
 for(const [id,time] of cooldowns)if(time+60000<=now)cooldowns.delete(id)
 if(cooldowns.has(c.from))return c.reply('Aguarde 1 minuto entre reconhecimentos nesta conversa.')
 active++;inFlight.add(c.from);cooldowns.set(c.from,now)
 let dir,stage='baixar',billed=false,reservation
 try{
  const bytes=await downloadMedia(c,source,B)
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-reconhecer-'))
  const input=path.join(dir,'entrada')
  fs.writeFileSync(input,bytes,{mode:0o600})
  stage='converter'
  const {ffmpeg,duracao}=await import('../../../lib.mjs')
  const duration=await duracao(input),count=scanCount(duration,requested)
  reservation=reserveScan(budget,count,max)
  if(!reservation){
   const remaining=Math.max(0,max-budget.used-budget.reserved)
   return c.reply('Para analisar '+(requested===null?'o áudio inteiro':'esse trecho')+', preciso de '+count+' consulta(s), mas restam '+remaining+' hoje. Envie um trecho menor ou use '+c.prefix+'shazam 20 para analisar a partir de 20 segundos.')
  }
  const plan=planScan(duration,requested)
  console.log('[shazam] origem do token: '+config.source+'; .env '+config.fileStatus)
  console.log('[shazam] '+(requested===null?'análise completa':'trecho manual')+': '+duration.toFixed(2)+'s; '+count+' consulta(s) planejada(s)')
  if(count>3)await c.reply('🎵 Analisando o áudio inteiro em '+count+' trechos. Aguarde, isso pode levar alguns minutos.')
  let index=0
  const results=await scanAudio(plan,async part=>{
   stage='converter'
   const output=path.join(dir,'trecho-'+(++index)+'.mp3')
   await ffmpeg(clipArgs(input,output,part.offset,part.length))
   const clip=fs.readFileSync(output);if(!clip.length||clip.length>512*1024)throw err('BAD_AUDIO')
   fs.rmSync(output,{force:true})
   console.log('[shazam] trecho '+index+'/'+count+': início '+part.offset.toFixed(2)+'s, duração '+part.length.toFixed(2)+'s')
   return clip
  },clip=>recognize(clip,token),()=>{
   stage='consultar AudD';reservation.attempt();billed=true
  })
  console.log('[shazam] análise concluída: '+results.filter(part=>part.match).length+'/'+count+' correspondências')
  return c.reply(scanReply(results,duration,requested,c.prefix))
 }catch(e){
  const code=typeof e.code==='string'&&/^[A-Z0-9_]{2,40}$/.test(e.code)?e.code:statusOf(e)?'HTTP_'+statusOf(e):'FALHA'
  console.warn('[shazam]',stage,code)
  if(code==='AUDD_900')console.warn('[shazam] AudD retornou código 900 para a chave de '+config.source+'; valor não exibido.')
  return c.reply(errorReply(e,stage,c.prefix))
 }
 finally{reservation?.release();active--;inFlight.delete(c.from);if(billed)cooldowns.set(c.from,Date.now());else cooldowns.delete(c.from);if(dir)fs.rmSync(dir,{recursive:true,force:true})}
}
module.exports={name:'shazam',description:'Identifica música de áudio/vídeo marcado; opcionalmente indique segundos. Analisa todo o áudio em trechos de até 12s no AudD.',aliases:['identificarmusica'],execute,extract,recognize,resultText,parseOffset,selectOffset,clipArgs,errorReply,resolveAuddSettings,scanCount,planScan,reserveScan,scanAudio,summarizeMatches,scanReply}
