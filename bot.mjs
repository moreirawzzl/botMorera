import {publicPrivateCommand,createExitFeedback} from './private-feedback.mjs'
import atendimento from './hiyuki/arquivos/js/atendimento-flow.cjs'
import {GROUP_URL} from './sticker-brand.mjs'
import {stickerLink,downloadStickerVideo} from './sticker-links.mjs'
import {isLinkCommandAllowed} from './sticker-link-policy.mjs'
import {reserveAudio} from './figaudio-limit.mjs'
import {parseFigAudioArgs,clipDuration} from './figaudio-cut.mjs'
import {namedRequest} from './message-ingress.mjs'
import {startCommandReaction} from './command-reactions.mjs'
import {createQuotedMediaCache} from './call-sticker-media.mjs'
import {handleCalls} from './call-guard.mjs'
import {brandSticker} from './sticker-brand.mjs'
import {createInventoryGate} from './panel-inventory.mjs'
import {createGroupParticipantsHandler} from './group-membership-events.mjs'
import {isFreshNotify,suppressSignalKeyLogs} from './message-ingress.mjs'
import {featureEnabled} from './feature-flags.mjs'
import {createOutbox} from './outbox.mjs'
import {createKzShopBot} from './kz-shop-bot.mjs'
import {createGroupMetadataCache,connectionDecision,reconnectDelay,createHealthStore,acquireInstanceLock} from './runtime-hardening.mjs'
import {ia,quoteId} from './ia-chat.mjs'
import {isPermanentOwner} from './owner-policy.mjs'
import autoSticker from './hiyuki/arquivos/js/autosticker.js'
import {media as convertMedia} from './paneleiro.mjs'
import {cloudAuth,cloudAuthEnabled} from './cloud-auth.mjs'
import sharedDB from './hiyuki/arquivos/js/shared-store.js'
import {startPlayerBridge,linkPlayer,isLinkCommand,isRemoteBlocked,remoteBlocked,idsFor,recordXP,recordOperation} from './player-bridge.mjs'
import './runtime-info.mjs'
import moderacao from './hiyuki/arquivos/js/moderacao.js'
import rankinggrupo from './hiyuki/arquivos/js/rankinggrupo.js'
import { rememberName, rememberContacts, temPermissaoDono, commercialOnly, commercialOnlyIds } from './extras.mjs'
import agenda from './hiyuki/arquivos/js/agenda.js'
import * as Baileys from '@whiskeysockets/baileys'
import { randomUUID } from 'node:crypto'
import qrcode from 'qrcode-terminal'
import { boasVindas, comandoBase, nomeBot, podeUsar, prefixo, applyGroupPolicies, groupBrand, groupCommandAllowed, groupAdminOnlyAllowed } from './paneleiro.mjs'
import pino from 'pino'
import { donosJid, donoJid } from './owner-config.mjs'

import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'node:url'
import {
  aplicarPatchEncode, montarCampo134, verificarFfmpeg,
  temAudio, duracao, gerarAudio, gerarFigurinha, audioDaFigurinha
} from './lib.mjs'

// Astral inicia bot.mjs diretamente. Encaminhe a inicialização ao supervisor
// para que AUTO_UPDATE preserve alterações locais antes de iniciar o worker.
if (process.env.BOT_SUPERVISED !== '1') {
  await import('./supervisor.mjs')
  // Mantém este processo como launcher enquanto o supervisor administra o worker.
  setInterval(() => {}, 0x7fffffff)
} else {
  suppressSignalKeyLogs()
  const supervisorPid=Number(process.env.BOT_SUPERVISOR_PID)
  if(Number.isInteger(supervisorPid)&&supervisorPid>1){
    const parentMonitor=setInterval(()=>{
      if(process.ppid!==supervisorPid){
        console.error('[Supervisor] Processo pai não está mais ativo; encerrando o worker órfão.')
        process.exit(75)
      }
    },5000)
    parentMonitor.unref?.()
    process.once('exit',()=>clearInterval(parentMonitor))
  }
  process.on('uncaughtExceptionMonitor',error=>console.error('[Fatal] Exceção não capturada:',error))
  process.on('unhandledRejection',reason=>{
    console.error('[Fatal] Promise rejeitada sem tratamento:',reason)
    if(process.env.BOT_SUPERVISED==='1'){
      const timer=setTimeout(()=>process.exit(1),250)
      timer.unref?.()
    }
  })
  await sharedDB.ready()
const makeWASocket = Baileys.default || Baileys.makeWASocket
const { useMultiFileAuthState, DisconnectReason, downloadMediaMessage } = Baileys

// ================== CONFIGURACAO ==================
const DURACAO_MAXIMA = 10               // segundos de video/audio aproveitados
const LIMITE_FIGURINHA = 900 * 1024     // bytes (o WhatsApp aceita ate ~1 MB)
const AUTO_STICKER_MAX_INPUT_BYTES = 32 * 1024 * 1024
const configNumber=(name,fallback,min)=>{const value=Number(process.env[name]);return Number.isFinite(value)?Math.max(min,value):fallback}
const IGNORE_OLDER_THAN_SEC = configNumber('IGNORE_OLDER_THAN_SEC',60,1)
const PRIVATE_NOTICE_ENABLED=featureEnabled('PRIVATE_NOTICE_ENABLED')
const AUTOSTICKER_ENABLED=featureEnabled('AUTOSTICKER_ENABLED')
const AI_ENABLED=featureEnabled('AI_ENABLED')
const RECONNECT_BASE_MS = configNumber('RECONNECT_BASE_MS',5000,1000)
const RECONNECT_MAX_MS = Math.max(RECONNECT_BASE_MS,configNumber('RECONNECT_MAX_MS',300000,RECONNECT_BASE_MS))
const RECONNECT_FAILURES_BEFORE_PAUSE = configNumber('RECONNECT_FAILURES_BEFORE_PAUSE',5,1)
const RECONNECT_PAUSE_MS = configNumber('RECONNECT_PAUSE_MS',900000,60000)
const OUTBOX_MIN_DELAY_MS=configNumber('OUTBOX_MIN_DELAY_MS',250,0)
const OUTBOX_MAX_DELAY_MS=Math.max(OUTBOX_MIN_DELAY_MS,configNumber('OUTBOX_MAX_DELAY_MS',650,OUTBOX_MIN_DELAY_MS))
// A rate-limit cooldown must be short enough that a single 429 never makes
// the bot look offline for many minutes. The outbox also caps retry-after.
const OUTBOX_RATE_PAUSE_MS=configNumber('OUTBOX_RATE_PAUSE_MS',15000,1000)
const OUTBOX_MAX_RATE_PAUSE_MS=configNumber('OUTBOX_MAX_RATE_PAUSE_MS',30000,1000)
const OUTBOX_SEND_TIMEOUT_MS=configNumber('OUTBOX_SEND_TIMEOUT_MS',30000,5000)
// A WebSocket can remain apparently open while no longer accepting queries.
// Probe it periodically so the supervisor can recreate the socket instead of
// leaving the bot online but silent.
const SOCKET_HEALTH_INTERVAL_MS=configNumber('SOCKET_HEALTH_INTERVAL_MS',60000,15000)
const SOCKET_HEALTH_TIMEOUT_MS=configNumber('SOCKET_HEALTH_TIMEOUT_MS',15000,5000)
const SOCKET_HEALTH_FAILURES=configNumber('SOCKET_HEALTH_FAILURES',2,1)
// ==================================================

const logger = pino({ level: 'silent' })
const pastaAuth = fileURLToPath(new URL('./auth/', import.meta.url))
fs.mkdirSync(pastaAuth, { recursive: true })
const dataDir = path.join(path.dirname(pastaAuth), 'data')
const healthStore = createHealthStore(path.join(dataDir, 'health.json'))
let instanceLock
try { instanceLock = acquireInstanceLock(path.join(dataDir, 'session.lock')) }
catch (error) { console.error('[Segurança] Inicialização bloqueada:', error.message); process.exit(1) }
process.once('exit', () => instanceLock?.release())
const seletorSessao = path.join(pastaAuth, 'sessao-ativa.txt')
const nomeSalvo = fs.existsSync(seletorSessao) ? fs.readFileSync(seletorSessao, 'utf8').trim() : ''
const pedidoPareamento = path.join(pastaAuth, 'parear.txt')
const novoPareamento = process.argv.includes('--parear') || fs.existsSync(pedidoPareamento)
const pastaSessao = novoPareamento
  ? fs.mkdtempSync(path.join(pastaAuth, 'aparelho-'))
  : /^aparelho-[a-z0-9]+$/i.test(nomeSalvo) ? path.join(pastaAuth, nomeSalvo) : pastaAuth
const arquivo = path.join(pastaAuth, 'pedidos-figaudio.json')
const registro = fs.existsSync(arquivo)
  ? JSON.parse(fs.readFileSync(arquivo, 'utf8'))
  : { desde: Math.floor(Date.now() / 1000), pedidos: {} }
const donoPrincipal=donoJid
let ativo,papel,panelSession=null,panelOpenedAt=0,panelVerified=false;
const panelSend=m=>{if(process.connected)process.send({...m,session:panelSession},()=>{});};
let panelBlocked=new Set(),panelPolicies=new Map(),panelConnection='connecting';
try{const saved=JSON.parse(fs.readFileSync(path.join(pastaAuth,'panel-policy.json'),'utf8'));if(Array.isArray(saved)){panelPolicies=new Map(saved.map(g=>[g.jid,g]));applyGroupPolicies(saved);}}catch{}
// The dashboard is telemetry/configuration only. It must never silence the
// WhatsApp bot when the panel is unavailable or has stale billing policies.
const panelDenied=()=>false;
process.on('message',m=>{if(m?.type==='panel-policy'&&Array.isArray(m.blocked)){panelBlocked=new Set(m.blocked);if(Array.isArray(m.policies)){panelPolicies=new Map(m.policies.map(g=>[g.jid,g]));applyGroupPolicies(m.policies);panelSend({type:'panel-policy-applied',revisions:m.policies.filter(g=>Number.isSafeInteger(g.settingsRevision)).map(g=>({jid:g.jid,revision:g.settingsRevision}))});}}});
const panelStatus=()=>panelSend({type:'panel-status',connection:panelConnection,instance:papel,rss:process.memoryUsage().rss,uptime:Math.floor(process.uptime())});
setInterval(panelStatus,15000).unref();
const inventoryGate=createInventoryGate();
const panelEnabled=Boolean(process.connected&&process.env.BOT_PANEL_URL&&/^[a-f0-9]{64}$/i.test(process.env.BOT_BRIDGE_SECRET||''));
const observedPresence=new Map();
const reportInventory=(sock,groups)=>{if(ativo===sock){observedPresence.clear();for(const [jid,g] of Object.entries(groups))observedPresence.set(jid,{present:true,name:g.subject||''});panelVerified=true;panelSend({type:'panel-inventory',groups:Object.entries(groups).map(([jid,g])=>({jid,name:g.subject||''}))});}};
const reportPresence=(sock,jid,present,name='')=>{if(ativo===sock&&/^\d+(?:-\d+)?@g\.us$/.test(jid||'')){const old=observedPresence.get(jid);if(old?.present===present&&(!name||old.name===name))return;observedPresence.set(jid,{present,name:name||old?.name||''});panelSend({type:'panel-presence',jid,present,name});}};
const manualInventory=async sock=>{const groups=await inventoryGate.fetch(sock,{manual:true});reportInventory(sock,groups);return groups;};
const panelInventory=async sock=>{if(ativo!==sock||Date.now()-panelOpenedAt<20000)return;try{reportInventory(sock,await inventoryGate.fetch(sock,{manual:!panelVerified}));}catch{/* gate logs real errors once and suppresses cooldown attempts */}};
setInterval(()=>{if(panelEnabled&&ativo)void panelInventory(ativo);},30000).unref();
const panelHeavy=cmd=>/^(figaudio|fig|sticker|figfrase|play|mp4|tomp3|removerfundo|ocr|pdf|zip|togif|toimg|transcrever|traduziraudio|resumiraudio)$/.test(cmd);
const panelNotice=new Map();
const leaveBusy=new Set(),leaveDone=new Map();
process.on('message',async m=>{
 if(m?.type!=='panel-leave'||m.session!==panelSession||!/^\d+(?:-\d+)?@g\.us$/.test(m.jid||'')||! /^[a-f0-9-]{36}$/i.test(m.id||''))return;
 const jobSession=panelSession;const report=(status,detail)=>{if(panelSession===jobSession)panelSend({type:'panel-leave-result',id:m.id,jid:m.jid,status,detail});};
 if(leaveDone.has(m.id)){const v=leaveDone.get(m.id);return report(v.status,v.detail);}
 if(leaveBusy.has(m.id))return;
 if(!ativo){return report('retry','WhatsApp desconectado');}
 leaveBusy.add(m.id);const sock=ativo;let status='failed',detail='Não foi possível confirmar a saída';
 console.log('[Painel] Solicitação de saída recebida:',m.jid);
 try{
   // Não condicionar a saída ao inventário, que pode estar incompleto ou desatualizado.
   await sock.groupLeave(m.jid);
   // groupLeave resolved with WhatsApp acknowledgement. Inventory cooldown must not turn success into failure.
   reportPresence(sock,m.jid,false);status='success';detail='Saída confirmada pelo WhatsApp';
 }catch(e){
   const code=e?.output?.statusCode||e?.data?.statusCode||e?.code;
   detail='Falha do WhatsApp'+(code?' ('+String(code).slice(0,30)+')':'')+': '+String(e?.message||'erro desconhecido').slice(0,130);
   if(ativo!==sock)status='retry';
 }finally{
   leaveBusy.delete(m.id);
   if(status!=='retry'){leaveDone.set(m.id,{status,detail});if(leaveDone.size>500)leaveDone.delete(leaveDone.keys().next().value);}
   console.log('[Painel] Saída:',m.jid,status,detail);report(status,detail);
   // The regular inventory scheduler will refresh after cooldown.
 }
});
const responde = jid => Boolean(ativo)
const debugMessages=process.env.BOT_DEBUG_MESSAGES!=='0';
const debugMessage=(stage,detail='')=>{if(debugMessages)console.log('[MSG]',new Date().toISOString(),stage,detail);};
// Keep database telemetry off the command path; bound pending work on small hosts.
const rankingQueue=[];let rankingWorker=false;
function queueRanking(m){if(rankingQueue.length>=500){console.warn('Ranking: fila cheia; contagem descartada.');return;}rankingQueue.push(m);if(rankingWorker)return;rankingWorker=true;void (async()=>{try{while(rankingQueue.length){const item=rankingQueue.shift();try{await rankinggrupo.count(item)}catch(e){console.error('Ranking compartilhado:',e.message)}}}finally{rankingWorker=false}})();}
setInterval(() => agenda.entregar(ativo).catch(e => console.log("Agenda:",e.message)), 15000).unref()
let fila = Promise.resolve()
let autoPending=0
const autoSeen=new Set(),autoCooldown=new Map()
let ffmpegDisponivel = await verificarFfmpeg()

function salvar(dados = registro) {
  fs.writeFileSync(arquivo + '.tmp', JSON.stringify(dados))
  fs.renameSync(arquivo + '.tmp', arquivo)
}

function limparPedidos() {
  const quantidade = Object.keys(registro.pedidos).length
  const desde = Math.floor(Date.now() / 1000)
  const novo = { audioLimits: registro.audioLimits, desde, limpoEm: desde, pedidos: {} }
  salvar(novo)
  Object.assign(registro, novo)
  return quantidade
}

aplicarPatchEncode()

function souEu(sock, jid) {
  return Boolean(jid) && [sock.user?.id, sock.user?.lid].some(id =>
    id && Baileys.jidNormalizedUser(id) === Baileys.jidNormalizedUser(jid))
}

async function responderTexto(sock, jid, texto, solicitacao) {
  await sock.sendMessage(jid, { text: texto }, solicitacao ? { quoted: solicitacao } : {})
}

async function downloadAutoStickerVideo(m) {
  const content=Baileys.normalizeMessageContent(m.message)||m.message
  const item=content?.videoMessage
  if(!item)return null
  const parts=[];let totalBytes=0
  for await(const part of await Baileys.downloadContentFromMessage(item,'video')) {
    totalBytes+=part.length
    if(totalBytes>AUTO_STICKER_MAX_INPUT_BYTES)throw Error('Auto Sticker: vídeo acima de 32 MB; envie um menor.')
    parts.push(part)
  }
  return Buffer.concat(parts,totalBytes)
}
// Retry only the media transfer. Repeating relayMessage could duplicate the sticker.
async function transferirMidia(transferir, vigente) {
  try {
    return await transferir()
  } catch (erro) {
    const status = erro.response?.status ?? erro.output?.statusCode ?? erro.statusCode
    const temporario = [408, 425, 429, 500, 502, 503, 504].includes(status)
      || /AUDIO_UPLOAD_INCOMPLETE|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ECONNREFUSED|EPIPE|socket hang up|timed? ?out|fetch failed|empty video/i.test(erro.code + ' ' + erro.message)
    if (!temporario || !vigente()) throw erro
    await new Promise(resolve => setTimeout(resolve, 1200))
    if (!vigente()) throw erro
    return transferir()
  }
}

// Check the audio referenced by the outgoing sticker before relaying it once.
async function conferirAudioPublicado(audio, ogg) {
  const controller = new AbortController()
  let stream
  const timer = setTimeout(() => {
    controller.abort()
    stream?.destroy?.()
  }, 6000)
  try {
    stream = await Baileys.downloadContentFromMessage(audio, 'audio', {
      options: { signal: controller.signal, timeout: 6000 }
    })
    let offset = 0
    for await (const chunk of stream) {
      if (!ogg.subarray(offset, offset + chunk.length).equals(chunk)) return false
      offset += chunk.length
    }
    return !controller.signal.aborted && offset === ogg.length
  } finally {
    clearTimeout(timer)
    stream?.destroy?.()
  }
}

async function processarVideo(sock, m, jid, vigente, solicitacao, link, start = 0, { automatico = false, end } = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'figsom-'))
  try {
    console.log('Baixando video...')
    const buf = await transferirMidia(async () => {
      let video
      if (link) video = await downloadStickerVideo(link)
      else if (automatico) video = await downloadAutoStickerVideo(m)
      else video = await downloadMediaMessage(m, 'buffer', {}, {
        logger,
        reuploadRequest: sock.updateMediaMessage
      })
      if (!video?.length) throw Error('Empty video')
      return video
    }, vigente)
    if (!vigente()) return false
    const entrada = path.join(pasta, 'entrada.mp4')
    fs.writeFileSync(entrada, buf)

    if (!(await temAudio(entrada))) {
      if (automatico) {
        const total=await duracao(entrada)
        const segundos=clipDuration(total,0,DURACAO_MAXIMA)
        if(!segundos)throw Error('Não consegui verificar a duração do vídeo.')
        const webpPath=path.join(pasta,'figurinha.webp')
        const sticker=await gerarFigurinha(entrada,webpPath,segundos,LIMITE_FIGURINHA,0)
        if(!vigente())return false
        await sock.sendMessage(jid,{sticker},{quoted:solicitacao})
        return true
      }
      if (vigente()) await responderTexto(sock, jid, 'Esse video nao tem audio. Mande um video com som para eu fazer a figurinha com som.', solicitacao)
      return
    }

    const total = await duracao(entrada)
    const segundos = clipDuration(total, start, DURACAO_MAXIMA, end)
    if (!segundos) {
      if (vigente()) await responderTexto(sock, jid, total > 0 ? 'O segundo inicial precisa ser menor que a duração do vídeo ('+total.toFixed(1)+'s).' : 'Não consegui verificar a duração desse vídeo. Tente sem informar um segundo inicial.', solicitacao)
      return
    }

    console.log(`Convertendo (${start}s até ${(start+segundos).toFixed(1)}s)...`)
    const oggPath = path.join(pasta, 'audio.ogg')
    const webpPath = path.join(pasta, 'figurinha.webp')
    await gerarAudio(entrada, oggPath, segundos, start)
    const webp = brandSticker(await gerarFigurinha(entrada, webpPath, segundos, LIMITE_FIGURINHA, start))
    const ogg = fs.readFileSync(oggPath)
    const audioDuration = await duracao(oggPath)
    if (!audioDuration || !(await temAudio(oggPath))) {
      throw Error('O trecho escolhido não gerou áudio. Confira o intervalo do vídeo.')
    }
    const segundosAudio = Math.max(1, Math.round(audioDuration))

    console.log('Enviando arquivos para o WhatsApp...')
    const upload = sock.waUploadToServer
    const aud = await transferirMidia(async () => {
      const result = await Baileys.prepareWAMessageMedia(
        { audio: ogg, mimetype: 'audio/ogg; codecs=opus', seconds: segundosAudio },
        { upload, logger }
      )
      const audio = result?.audioMessage
      if (!audio?.mediaKey?.length || !audio.fileSha256?.length || !audio.fileEncSha256?.length ||
          !(audio.directPath || audio.url)) {
        throw Object.assign(Error('WhatsApp devolveu um upload de áudio incompleto.'), { code: 'AUDIO_UPLOAD_INCOMPLETE' })
      }
      return result
    }, vigente)

    if (!vigente()) return
    const fig = await transferirMidia(() => Baileys.prepareWAMessageMedia({ sticker: webp }, { upload, logger }), vigente)
    const sticker = fig.stickerMessage
    sticker.isAnimated = true
    sticker.width = 512
    sticker.height = 512

    if (solicitacao?.key?.id && solicitacao.message) {
      const citado = Baileys.normalizeMessageContent(solicitacao.message) || solicitacao.message
      const participante = solicitacao.key.fromMe
        ? Baileys.jidNormalizedUser(sock.user.id)
        : solicitacao.key.participant || solicitacao.key.remoteJid
      sticker.contextInfo = {
        ...sticker.contextInfo,
        stanzaId: solicitacao.key.id,
        participant: participante,
        remoteJid: jid,
        quotedMessage: citado
      }
    }
    const raw = montarCampo134(sticker, aud.audioMessage)
    const outgoing = { stickerMessage: sticker, __raw134: raw }
    const encoded = Baileys.proto.Message.encode(outgoing).finish()
    const embedded = audioDaFigurinha(Baileys.proto.Message.decode(encoded))?.audio
    if (!embedded || !Buffer.from(embedded.fileSha256 || []).equals(aud.audioMessage.fileSha256)) {
      throw Error('Não consegui incluir o áudio na figurinha.')
    }
    await transferirMidia(async () => {
      if (!vigente()) return
      const ok = await conferirAudioPublicado(embedded, ogg).catch(() => false)
      if (!ok) {
        console.warn('[figaudio] áudio remoto indisponível ou diferente do original')
        throw Object.assign(Error('Não consegui confirmar o áudio no WhatsApp.'), { code: 'AUDIO_UPLOAD_INCOMPLETE' })
      }
      console.log('[figaudio] áudio conferido antes do envio:', ogg.length, 'bytes')
    }, vigente)
    const gerarId = Baileys.generateMessageIDV2 || Baileys.generateMessageID
    if (!vigente()) return
    await sock.relayMessage(jid, outgoing, { messageId: gerarId(sock.user.id) })
    console.log('Figurinha com som enviada.')
    return true
  } catch (e) {
    if (!vigente()) return
    if (ativo !== sock) throw e
    console.log('ERRO:', e)
    await responderTexto(sock, jid, 'Nao consegui fazer a figurinha: ' + (e.message || e), solicitacao)
    if (automatico) throw e
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true })
  }
}

let reconnect405=0,reconnectFailures=0,restartRequiredAttempts=0,reconnectTimer,waWebVersion,waWebVersionAt=0,waWebVersionPending
const groupMetadataCache=createGroupMetadataCache({ttlMs:configNumber('GROUP_METADATA_CACHE_TTL_MS',300000,1000),maxEntries:configNumber('GROUP_METADATA_CACHE_MAX',500,50)})
async function latestWaWebVersion(force=false){
 if(force)waWebVersionAt=0
 if(waWebVersion&&Date.now()-waWebVersionAt<30*60*1000)return waWebVersion
 if(waWebVersionPending)return waWebVersionPending
 waWebVersionPending=(async()=>{
  try{
   const result=await Baileys.fetchLatestWaWebVersion()
   if(!Array.isArray(result?.version))return undefined
   waWebVersion=result.version;waWebVersionAt=Date.now()
   if(result.error)console.error('Não consegui consultar a versão atual do WhatsApp Web; usando a versão incluída no Baileys.')
   else console.log('Versão do WhatsApp Web:',waWebVersion.join('.'))
   return waWebVersion
  }catch(e){console.error('Falha ao consultar a versão do WhatsApp Web:',e.message);return waWebVersion}
 })()
 try{return await waWebVersionPending}finally{waWebVersionPending=undefined}
}
let cloudState;
function scheduleReconnect(delay){
 if(reconnectTimer)return
 reconnectTimer=setTimeout(()=>{reconnectTimer=undefined;if(!ativo)iniciar().catch(error=>{console.error('Falha ao recriar conexão:',error.message);if(!ativo)scheduleReconnect(RECONNECT_BASE_MS)})},delay)
}
async function privateOwner(sock,key) {
  if(key.fromMe && !souEu(sock,key.remoteJid) && !souEu(sock,key.remoteJidAlt))return false
  return temPermissaoDono(key.fromMe?sock.user.id:key.remoteJid,donosJid,sock,key)
}

async function iniciar() {
  const { state, saveCreds } = cloudAuthEnabled ? (cloudState ||= await cloudAuth(Baileys)) : await useMultiFileAuthState(pastaSessao)
  const version=await latestWaWebVersion()
  let sock,outbox
  sock = makeWASocket({ auth: state, logger, markOnlineOnConnect:false, syncFullHistory:false, getMessage:async key=>outbox?.getMessage(key), cachedGroupMetadata:async jid=>groupMetadataCache.get(jid,()=>sock.groupMetadataOriginal(jid)), ...(version?{version}:{}) })
  sock.groupMetadataOriginal=sock.groupMetadata.bind(sock)
  sock.groupMetadata=jid=>groupMetadataCache.get(jid,()=>sock.groupMetadataOriginal(jid))
  let conectadoEm,closed=false,openedAt=0,healthTimer,healthProbeInFlight=false,healthFailures=0,healthRestarting=false
  const clearHealthWatchdog=()=>{if(healthTimer){clearInterval(healthTimer);healthTimer=undefined}}
  const startHealthWatchdog=()=>{
    clearHealthWatchdog();healthFailures=0;healthRestarting=false
    const probe=async()=>{
      if(closed||ativo!==sock||healthProbeInFlight||healthRestarting)return
      if(!sock.ws?.isOpen){
        healthFailures=SOCKET_HEALTH_FAILURES
      }else{
        healthProbeInFlight=true
        let timeout
        try{
          const check=Promise.resolve().then(()=>sock.fetchBlocklist())
          const expired=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('consulta de saúde expirou')),SOCKET_HEALTH_TIMEOUT_MS);timeout.unref?.()})
          await Promise.race([check,expired]);healthFailures=0
        }catch(error){
          const status=Number(error?.output?.statusCode??error?.response?.status??error?.statusCode??0)
          // A blocklist query can receive a transient 500/ACK while Baileys is
          // already closing the stream. Let connection.update handle that
          // event instead of making the watchdog create a false failure loop.
          if(status===500||/stream errored\s*\(\s*ack\s*\)|\back\b/i.test(String(error?.message||''))){
            healthFailures=0
            console.warn('[Saúde] Consulta transitória do WhatsApp falhou; aguardando o estado do socket.')
            return
          }
          healthFailures++
          console.warn('[Saúde] Falha na verificação do WhatsApp '+healthFailures+'/'+SOCKET_HEALTH_FAILURES+':',error.message)
        }finally{if(timeout)clearTimeout(timeout);healthProbeInFlight=false}
      }
      if(healthFailures<SOCKET_HEALTH_FAILURES||closed||ativo!==sock||healthRestarting)return
      healthRestarting=true
      const error=Error('Conexão do WhatsApp sem resposta; recriando o socket.')
      console.error('[Saúde] '+error.message)
      void sock.end(error).catch(endError=>console.error('[Saúde] Falha ao encerrar socket silencioso:',endError.message))
    }
    healthTimer=setInterval(()=>{void probe()},SOCKET_HEALTH_INTERVAL_MS)
    healthTimer.unref?.()
  }
  sock.paneleiroInventory=()=>manualInventory(sock)
  sock.paneleiroQuotedMedia=createQuotedMediaCache({normalize:Baileys.normalizeMessageContent,soundOf:audioDaFigurinha})
  const sendOriginal = sock.sendMessage.bind(sock)
  const relayOriginal = sock.relayMessage.bind(sock)
  // Every module and plugin uses this per-socket serialized outbox.
  outbox=createOutbox({
    sendMessage:sendOriginal,relayMessage:relayOriginal,canSend:responde,
    transformContent:content=>Buffer.isBuffer(content?.sticker)?{...content,sticker:brandSticker(content.sticker)}:content,
    limits:{minDelayMs:OUTBOX_MIN_DELAY_MS,maxDelayMs:OUTBOX_MAX_DELAY_MS,pauseOn429Ms:OUTBOX_RATE_PAUSE_MS,maxPauseMs:OUTBOX_MAX_RATE_PAUSE_MS,sendTimeoutMs:OUTBOX_SEND_TIMEOUT_MS},
    onPause:({until,status})=>console.warn('[Outbox] Rate-overlimit; envios pausados até '+new Date(until).toISOString()+' (status '+status+').')
  })
  sock.outbox=outbox
  // Compatibility adapter: legacy modules still pass through the same queue.
  sock.sendMessage=(jid,content,options)=>outbox.sendMessage(jid,content,options)
  sock.relayMessage=(jid,message,options)=>outbox.relayMessage(jid,message,options)
  sock.kzShopBot=createKzShopBot({sock,downloadMediaMessage,normalizeMessageContent:Baileys.normalizeMessageContent,resolveWhatsAppJid:async message=>{const ids=await idsFor(sock,message.key);return [...ids].find(id=>id.endsWith('@s.whatsapp.net'))||message.key.remoteJid;},logger})
  sock.kzShopBot.startDeliveryWorker()
  salvar()

  function enfileirar(chave, finishReaction) {
    fila = fila.then(async () => {
      const pedido = registro.pedidos[chave]
      if (!pedido || ativo !== sock || !responde(pedido.jid)) return
      const solicitacao = pedido.solicitacao ? Baileys.proto.WebMessageInfo.decode(Buffer.from(pedido.solicitacao, 'base64')) : undefined
      if (!pedido.jid?.endsWith('@g.us') && (!solicitacao?.key || !(await privateOwner(sock,solicitacao.key)))) {
        registro.pedidos[chave]=null;salvar();return
      }
      if(solicitacao?.key&&(await commercialOnly(sock,solicitacao.key)||await isRemoteBlocked(sock,solicitacao.key,donosJid))){registro.pedidos[chave]=null;salvar();return}
      const k=solicitacao?.key||{},senderIds=new Set((k.fromMe?[sock.user?.id,sock.user?.lid]:pedido.jid?.endsWith('@g.us')?[k.participant,k.participantAlt]:[k.remoteJid,k.remoteJidAlt]).filter(Boolean).map(Baileys.jidNormalizedUser))
      for(const id of [...senderIds]){try{const map=sock.signalRepository?.lidMapping;const alias=id.endsWith('@lid')?await map?.getPNForLID?.(id):await map?.getLIDForPN?.(id);if(alias)senderIds.add(Baileys.jidNormalizedUser(alias));}catch{}}
      const vigente = () => !commercialOnlyIds(senderIds) && (donosJid.some(id=>senderIds.has(id))||k.fromMe||!remoteBlocked(senderIds)) && responde(pedido.jid) && !panelDenied(pedido.jid) && !panelPolicies.get(pedido.jid)?.disabledCommands?.includes('figaudio') && ativo === sock && registro.pedidos[chave] === pedido
      if (pedido.video || pedido.link) {
        if (!ffmpegDisponivel) {
          ffmpegDisponivel = await verificarFfmpeg()
          if (!vigente()) return
          if (!ffmpegDisponivel) {
            if (!pedido.avisouFfmpeg) {
              await responderTexto(sock, pedido.jid, 'Recebi seu '+prefixo(pedido.jid)+'figaudio. O conversor de vídeo está indisponível. Guardei seu pedido para quando o bot reiniciar.', solicitacao)
              pedido.avisouFfmpeg = true
              salvar()
            }
            return
          }
        }
        const video = pedido.video && Baileys.proto.WebMessageInfo.decode(Buffer.from(pedido.video, 'base64'))
        const panelStarted=Date.now();
        const enviada = await processarVideo(sock, video, pedido.jid, vigente, solicitacao, pedido.link, pedido.start ?? 0, { end: pedido.end }).finally(()=>{if(ativo===sock&&pedido.jid?.endsWith('@g.us'))panelSend({type:'panel-duration',jid:pedido.jid,ms:Date.now()-panelStarted});})
        if (!vigente()) return
        if (enviada && pedido.offline) {
          delete pedido.video
          delete pedido.link
          pedido.aviso = true
          salvar()
        }
      } else if (!pedido.aviso) {
        await responderTexto(sock, pedido.jid, 'Responda a um vídeo com '+prefixo(pedido.jid)+'figaudio, use o comando na legenda ou envie '+prefixo(pedido.jid)+'figaudio <link> 18 | 20 para recortar do segundo 18 ao 20.', solicitacao)
      }
      if (pedido.aviso) {
        await responderTexto(sock, pedido.jid, 'Desculpa, estava off, toma sua figurinha!', solicitacao)
      }
      if (!vigente()) return
      registro.pedidos[chave] = null
      salvar()
    }).catch(e => {console.log('Pedido pendente:', e.message);void finishReaction?.(true)}).finally(()=>{void finishReaction?.()})
  }

  sock.ev.on('creds.update', () => Promise.resolve(saveCreds()).catch(()=>{console.error('Não foi possível salvar credenciais');if(cloudAuthEnabled)process.exit(1)}))
  sock.ev.on('contacts.upsert', rememberContacts)
  sock.ev.on('contacts.update', rememberContacts)

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr){panelConnection='qr';panelStatus();qrcode.generate(qr, { small: true });}
    if (connection === 'open') {
      if (novoPareamento && !cloudAuthEnabled) {
        fs.writeFileSync(seletorSessao + '.tmp', path.basename(pastaSessao))
        fs.renameSync(seletorSessao + '.tmp', seletorSessao)
        fs.rmSync(pedidoPareamento,{force:true})
      }
      reconnect405=0
      openedAt=Date.now()
      conectadoEm = Math.floor(Date.now() / 1000)
      ativo = sock
      const id = Baileys.jidNormalizedUser(sock.user.id)
      const cloudRole=id===donoPrincipal?'moreira':'andrade'
      papel=cloudRole;
      if(cloudAuthEnabled&&cloudRole!==process.env.BOT_CLOUD_INSTANCE){console.error('WhatsApp pareado não corresponde à sessão configurada. Desvincule no aparelho e procure o administrador.');process.exit(1)}
      observedPresence.clear();panelSession=randomUUID();panelOpenedAt=Date.now();panelVerified=false;panelConnection='online';panelStatus();
      startHealthWatchdog();
      if(panelEnabled){const t=setTimeout(()=>void panelInventory(sock),20000);t.unref();}
      console.log('WhatsApp conectado; conta única respondendo em todos os grupos.');
      if(process.connected)process.send({type:'bot-ready',version:String(global.botRuntimeVersion||'').split(/\r?\n/,1)[0]},()=>{});
      void ia.prepareModel().catch(()=>console.warn('[IA] Não foi possível preparar o modelo local.'));
      for (const [chave, pedido] of Object.entries(registro.pedidos)) {
        if (pedido) enfileirar(chave)
      }
      console.log(nomeBot + ' conectado. Use ' + prefixo('') + 'menu ou '+prefixo('')+'figaudio. Comandos disponíveis em grupos.')
    }
    if (connection === 'close') {
      if(closed)return
      closed=true
      sock.kzShopBot?.stop()
      clearHealthWatchdog()
      if(openedAt&&Date.now()-openedAt>=10*60*1000)reconnectFailures=0
      if (ativo === sock){ativo=undefined;panelSession=null;panelVerified=false;panelConnection='offline';panelStatus();}
      const code = lastDisconnect?.error?.output?.statusCode
      const reason = lastDisconnect?.error?.message || lastDisconnect?.error?.toString?.() || 'motivo desconhecido'
      healthStore.recordDisconnect({code,reason})
      console.log('Conexao encerrada. Codigo:', code ?? 'desconhecido', 'Motivo:', String(reason).slice(0,300))
      const decision=connectionDecision(code,DisconnectReason,reason)
      if (decision === 'stop-replaced') {
        console.error('Outra conexao assumiu esta sessao. Feche a outra instancia antes de reiniciar.')
      } else if (decision === 'stop-logged-out') {
        console.error('Sessao encerrada no celular. Inicie com --parear para conectar novamente.')
      } else if (decision === 'stop-bad-session' || decision === 'stop-md-mismatch') {
        console.error('Sessão inválida/incompatível; reconexão automática bloqueada para evitar ciclo de falhas.')
      } else if (decision === 'restart') {
        if(restartRequiredAttempts++===0){console.warn('Baileys solicitou restartRequired; recriando o socket uma única vez.');scheduleReconnect(0)}
        else console.error('restartRequired repetido; parei para exigir intervenção humana.')
      } else {
        if(code===405&&reconnect405===0){reconnect405=1;waWebVersionAt=0;console.warn('Falha 405 no handshake; atualizando a versão do WhatsApp Web antes de uma nova tentativa.');}
        reconnectFailures++
        if(reconnectFailures>=RECONNECT_FAILURES_BEFORE_PAUSE){
          console.error('Muitas falhas consecutivas; pausa de segurança por '+Math.round(RECONNECT_PAUSE_MS/60000)+' min.')
          reconnectFailures=0
          scheduleReconnect(RECONNECT_PAUSE_MS)
        }else{
          const delay=reconnectDelay(reconnectFailures,{baseMs:RECONNECT_BASE_MS,maxMs:RECONNECT_MAX_MS})
          console.log('Reconexão em '+Math.round(delay/1000)+' segundos.')
          scheduleReconnect(delay)
        }
      }
    }
  })

  const recentes = new Set()
  const privateNotices = new Map()
  // Persistent acknowledgement for every accepted live command.
  const reactCommand=(m,command)=>startCommandReaction(sock,m,command)
  async function receber(messages, historico, eventType) {
    if(historico || eventType!=='notify'){debugMessage('lote ignorado',`tipo=${eventType} historico=${historico}`);return;}
    debugMessage('lote recebido',`quantidade=${messages.length} tipo=${eventType} historico=${historico}`);
    for (const m of messages) {
      try {
      const rawJid=m.key?.remoteJid||'jid-indisponivel'
      const rawText=m.message?(Baileys.normalizeMessageContent?Baileys.normalizeMessageContent(m.message):m.message):null
      const rawBody=rawText?.conversation??rawText?.extendedTextMessage?.text??rawText?.imageMessage?.caption??rawText?.videoMessage?.caption??rawText?.documentMessage?.caption??''
      const rawKind=rawText?Object.keys(rawText).filter(k=>k!=='messageContextInfo').join(','):'sem-conteudo'
      debugMessage('recebida',`tipo=${eventType} jid=${rawJid} id=${m.key?.id||'sem-id'} fromMe=${!!m.key?.fromMe} kind=${rawKind} texto=${String(rawBody).slice(0,100)}`)
      if (!m.message || !m.key?.id) { debugMessage('ignorada','mensagem sem conteúdo ou ID'); continue }
      rememberName(m)
      const horario = Number(m.messageTimestamp)
      const agora = Math.floor(Date.now() / 1000)
      const timestampRecente = isFreshNotify(eventType,horario,agora,IGNORE_OLDER_THAN_SEC)
      if(eventType==='notify'&&Number.isFinite(horario)&&horario<agora-IGNORE_OLDER_THAN_SEC){
        healthStore.recordOldMessageDiscard({timestamp:horario,nowSeconds:agora,maxAgeSeconds:IGNORE_OLDER_THAN_SEC})
        console.warn('[MSG] Mensagem antiga descartada:',{jid:rawJid,ageSeconds:agora-horario,limitSeconds:IGNORE_OLDER_THAN_SEC})
      }
      const aoVivo=!historico&&timestampRecente
      if(!aoVivo){debugMessage('ignorada',`somente notify recente é processado; tipo=${eventType} timestamp=${horario}`);continue;}
      const conteudo = Baileys.normalizeMessageContent
        ? Baileys.normalizeMessageContent(m.message)
        : m.message
      const texto = conteudo?.videoMessage?.caption ?? conteudo?.imageMessage?.caption ?? conteudo?.documentMessage?.caption ?? conteudo?.extendedTextMessage?.text ?? conteudo?.conversation
      let comando = (texto || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu, '').trim()
      const jid = m.key.remoteJid
      if(ativo!==sock){debugMessage('ignorado: socket não ativo');continue;}
      if(aoVivo&&!historico)try{sock.paneleiroQuotedMedia.remember(m)}catch{}
      // A freshly delivered, non-history message proves this socket is in that group.
      if(panelEnabled&&aoVivo&&!historico&&eventType==='notify'&&!m.key.fromMe&&timestampRecente&&jid?.endsWith('@g.us'))reportPresence(sock,jid,true);
      if(!jid?.endsWith('@g.us')){
        const direct=jid?.endsWith('@s.whatsapp.net')||jid?.endsWith('@lid');
        const incoming=conteudo&&(typeof texto==='string'||['imageMessage','videoMessage','audioMessage','stickerMessage','documentMessage','contactMessage','locationMessage'].some(k=>conteudo[k]));
        if(!direct||!aoVivo||historico||!incoming)continue
        const prefix=prefixo(jid)
        const name=comando.startsWith(prefix)?comando.slice(prefix.length).trim().split(/\s+/,1)[0].toLowerCase():''
        const owner=Boolean(name)&&await privateOwner(sock,m.key)
        if(m.key.fromMe&&!owner)continue
        const activeConversation=name===''&&atendimento.hasActive(jid)
        const hasKzReceiptMedia=Boolean(conteudo?.imageMessage||conteudo?.documentMessage)
        const pendingKzConfirmation=hasKzReceiptMedia&&!name&&sock.kzShopBot?await sock.kzShopBot.hasPending(jid,m):false
        if(pendingKzConfirmation&&await sock.kzShopBot.handlePendingMedia(m,conteudo))continue
        if(!owner&&!publicPrivateCommand(name)&&!activeConversation&&!pendingKzConfirmation){
          const now=Date.now(),key=jid+'/'+m.key.id
          if(PRIVATE_NOTICE_ENABLED&&!recentes.has(key)&&now-(privateNotices.get(jid)||0)>=300000){
            recentes.add(key);if(recentes.size>4096)recentes.delete(recentes.values().next().value)
            privateNotices.set(jid,now);if(privateNotices.size>4096)privateNotices.delete(privateNotices.keys().next().value)
            try{await sock.sendMessage(jid,{text:'No privado você pode usar '+['feedback','sugestao','rastreio','vincular'].map(cmd=>prefix+cmd).join(', ')+'. Grupo oficial: '+GROUP_URL},{quoted:m})}catch{privateNotices.delete(jid)}
          }
          continue
        }
      }
      if(!responde(jid))continue
      if (aoVivo && jid?.endsWith('@g.us') && !panelDenied(jid)) {
        const removida = await moderacao.inspect(sock,m,comando,groupBrand(jid),donosJid,isLinkCommandAllowed(comando,prefixo(jid)),({target,reason})=>moderacao.notifyRemoval(sock,jid,target,reason,prefixo(target))).catch(e=>{console.error('Moderacao:',e.message);return false})
        if (removida) continue
        queueRanking(m)
      }
      const restricted=Boolean(comando)&&(await commercialOnly(sock,m.key)||await isRemoteBlocked(sock,m.key,donosJid))
      if(aoVivo&&!historico&&!restricted&&!m.key.fromMe&&!jid?.endsWith('@g.us')&&typeof texto==='string'&&!comando.startsWith(prefixo(jid))&&atendimento.hasActive(jid)){
        const flowKey=jid+'/'+m.key.id
        if(recentes.has(flowKey))continue
        recentes.add(flowKey);if(recentes.size>4096)recentes.delete(recentes.values().next().value)
        const result=await atendimento.handleText({jid,text:comando,prefix:prefixo(jid),supportJid:process.env.BOT_HUMAN_SUPPORT_JID,resolveContact:async()=>[...(await idsFor(sock,m.key))].find(id=>id.endsWith('@s.whatsapp.net')),sendHandoff:({groupJid,text})=>sock.sendMessage(groupJid,{text})})
        if(result.reply)await responderTexto(sock,jid,result.reply,m)
        continue
      }
      const named = aoVivo && !historico && !restricted && !m.key.fromMe && !comando.startsWith(prefixo(jid))
        ? namedRequest(comando, AI_ENABLED&&ia.canContinue(jid,m.key.id,quoteId({...m,message:conteudo})), AI_ENABLED&&ia.enabled(jid)) : null
      if (named) comando = prefixo(jid)+named.command+' '+named.args
      if (AI_ENABLED && !restricted && ia.enabled(jid) && !panelDenied(jid) && !m.key.fromMe &&
          comando && !comando.startsWith(prefixo(jid)) && (m.message.conversation || m.message.extendedTextMessage?.text) &&
          !m.message.extendedTextMessage?.contextInfo?.expiration) {
        try { ia.recordGroup(jid,m.key.id,horario*1000,m.pushName,comando) }
        catch (error) { console.error('IA: falha ao guardar conversa',error.code || error.name) }
      }
      if (historico && !(horario >= registro.desde)) continue
      if(/^\.(andrade|moreira|ambos)$/i.test(comando)){
        if(!restricted&&aoVivo&&!historico){void reactCommand(m,'info')();await sock.sendMessage(jid,{text:'O Bot Paneleiro agora usa uma única conta; a troca de sessão por grupo foi desativada.'},{quoted:m})}
        continue
      }
      // Auto Sticker: only new ordinary group media, bounded queue and no bot loops.
      if(aoVivo&&!historico&&!m.key.fromMe&&jid?.endsWith('@g.us')&&ativo===sock&&!panelDenied(jid)&&!comando.startsWith(prefixo(jid))&&AUTOSTICKER_ENABLED&&autoSticker.enabled(jid)){
        const item=conteudo?.imageMessage||conteudo?.videoMessage;
        const key=jid+'/'+m.key.id;
        if(item&&!item.viewOnce&&!m.message.viewOnceMessage&&!m.message.viewOnceMessageV2&&!m.message.viewOnceMessageV2Extension&&(!conteudo.videoMessage||Number(item.seconds)>0)&&Number(item.fileLength||0)<=(conteudo.videoMessage?AUTO_STICKER_MAX_INPUT_BYTES:8*1024*1024)&&!autoSeen.has(key)&&autoPending<3&&Date.now()-(autoCooldown.get(jid)||0)>=4000){
          autoSeen.add(key);if(autoSeen.size>4096)autoSeen.delete(autoSeen.values().next().value);
          autoCooldown.set(jid,Date.now());if(autoCooldown.size>4096)autoCooldown.delete(autoCooldown.keys().next().value);
          autoPending++;
          fila=fila.catch(()=>{}).then(async()=>{
            if(!AUTOSTICKER_ENABLED||ativo!==sock||!responde(jid)||!autoSticker.enabled(jid)||panelDenied(jid)||await isRemoteBlocked(sock,m.key,donosJid)||!(await podeUsar(sock,m.key))||!(await groupCommandAllowed(sock,m,'autosticker'))||!(await groupCommandAllowed(sock,m,'sticker')))return;
            const finishReaction=reactCommand(m,'autosticker');
            try {
              if (conteudo.videoMessage) {
                const original = { ...m, message: conteudo }
                const autoVigente = () => {
                  const disabled = panelPolicies.get(jid)?.disabledCommands || []
                  return ativo === sock && responde(jid) && autoSticker.enabled(jid) && !panelDenied(jid) && !disabled.includes('autosticker') && !disabled.includes('sticker')
                }
                await processarVideo(sock, original, jid, autoVigente, original, undefined, 0, { automatico: true })
              } else {
                await convertMedia('sticker',{info:{...m,message:conteudo},columbina:sock,from:jid,q:'inteira',autoSticker:true,reply:reason=>{throw Error(reason)}})
              }
            } catch(error) {
              void finishReaction(true);
              throw error;
            }
          }).catch(e=>console.error('Auto Sticker:',e.message)).finally(()=>{autoPending--});
        }
      }
      // Only replies to known IA messages start a conversation turn; no group-wide AI listener.
      if(aoVivo&&!historico&&jid?.endsWith('@g.us')&&comando&&!comando.startsWith(prefixo(jid))&&ia.canContinue(jid,m.key.id,quoteId({...m,message:conteudo}))){
        const key=jid+'/'+m.key.id;
        if(restricted||panelDenied(jid)||recentes.has(key))continue;
        recentes.add(key);if(recentes.size>4096)recentes.delete(recentes.values().next().value);
        debugMessage('resposta direta à IA');
        const finishReaction=reactCommand(m,'ia');
        const start=Date.now();let failed=false;
        try{await comandoBase(sock,{...m,message:conteudo},prefixo(jid)+'ia '+comando,limparPedidos,false,true);}
        catch(e){failed=true;console.error('IA:',e.message);}
        finally{void finishReaction(failed);recordOperation('ia',Date.now()-start,failed);if(ativo===sock)panelSend({type:'panel-command',jid,ms:Date.now()-start,heavy:false});}
        continue;
      }
      if (!comando) continue
      const emGrupo = jid?.endsWith('@g.us')
      if (!emGrupo && !jid?.endsWith('@s.whatsapp.net') && !jid?.endsWith('@lid')) continue
      const chave = jid + '/' + m.key.id
      if(aoVivo&&!historico&&isLinkCommand(comando)){
        if(recentes.has(chave))continue;
        recentes.add(chave);if(recentes.size>4096)recentes.delete(recentes.values().next().value);
        if(restricted){if(emGrupo)await sock.sendMessage(jid,{delete:m.key}).catch(()=>{});continue;}
        const finishReaction=reactCommand(m,'perfil');let failed=false;
        try { await linkPlayer(sock,m,comando,donoPrincipal) } catch(e){failed=true;throw e} finally { void finishReaction(failed) }
        continue;
      }
      if(restricted){debugMessage('ignorado: usuário restrito');continue;}

      const prefix = prefixo(jid)
      const isCommand=comando.startsWith(prefix);
      if(aoVivo)debugMessage(isCommand?'comando identificado':'mensagem sem comando',`prefixo=${JSON.stringify(prefix)}`);
      if(emGrupo&&isCommand&&panelDenied(jid)){if(aoVivo&&Date.now()-(panelNotice.get(jid)||0)>600000){panelNotice.set(jid,Date.now());await responderTexto(sock,jid,'O acesso deste grupo está pausado ou o teste gratuito terminou. Fale com o responsável pelo Paneleiro.',m).catch(()=>{});}continue;}
      const commandName=isCommand?comando.slice(prefix.length).trim().split(/\s+/)[0].toLowerCase():'';
      // Command availability is defined by the bot and WhatsApp checks, never
      // by a possibly stale dashboard policy.
      const fig = comando.startsWith(prefix) && /^\s*fig[aá]udio(?:\s|$)/iu.test(comando.slice(prefix.length))
      if(fig&&!aoVivo){debugMessage('figaudio antigo ignorado');continue;}
      if (!fig) {
        const ehComando = comando.startsWith(prefix)
        if (aoVivo && ehComando && !recentes.has(chave)) {
          recentes.add(chave)
          if (recentes.size > 4096) recentes.delete(recentes.values().next().value)
          const finishReaction=commandName ? reactCommand(m,commandName) : null
          const started=Date.now();let failed=false;try{debugMessage('executando',commandName);await comandoBase(sock,{...m,message:conteudo},comando,limparPedidos,false,named?.command==='ia'?'addressed':false);debugMessage('execução encerrada',commandName);if(emGrupo&&!m.key.fromMe&&/^(?:truco|detetive|blackjack|velha|quiz|termo|stop|memoria|cacapalavras|bandeira|adivinhe|charada|enigma)$/.test(commandName)){const ids=await idsFor(sock,m.key);recordXP([...ids].find(i=>i.endsWith('@s.whatsapp.net'))||[...ids][0]);}}catch(e){failed=true;console.error('Falha no comando '+commandName+':',e.message);if(aoVivo&&!historico)await responderTexto(sock,jid,'Não consegui executar este comando agora. O responsável pode conferir o erro no console.',m).catch(()=>{});}finally{void finishReaction?.(failed);recordOperation(commandName,Date.now()-started,failed);if(emGrupo&&ativo===sock&&aoVivo&&!historico)panelSend({type:'panel-command',jid,ms:Date.now()-started,heavy:panelHeavy(commandName)});}
        }
        continue
      }
      if (!(await podeUsar(sock, m.key))) continue
      if(emGrupo&&!(await groupAdminOnlyAllowed(sock,m.key))){if(aoVivo)await responderTexto(sock,jid,'🔒 Este grupo está no modo somente administradores. Apenas admins podem usar comandos.',m).catch(()=>{});continue;}
      if(emGrupo&&!(await groupCommandAllowed(sock,m,'figaudio'))){if(aoVivo)await responderTexto(sock,jid,groupBrand(jid)?.customization?.disabledReply||'Comando desativado ou restrito neste grupo.',m).catch(()=>{});continue;}
      if (registro.limpoEm && !(horario > registro.limpoEm)) continue
      if (Object.hasOwn(registro.pedidos, chave)) continue
      console.log('Comando '+prefix+'figaudio recebido.')
      if(emGrupo&&aoVivo&&ativo===sock)panelSend({type:'panel-command',jid,ms:0,heavy:true});

      let video = m
      if (!conteudo.videoMessage) {
        const contexto = conteudo.extendedTextMessage?.contextInfo
        let citado = Baileys.normalizeMessageContent(contexto?.quotedMessage)
        if (contexto?.stanzaId && !citado?.videoMessage?.viewOnce) {
          const original = sock.paneleiroQuotedMedia.get(jid, contexto.stanzaId)
          const videoCitado = citado?.videoMessage
          if (original?.type === 'video' && (!videoCitado?.mediaKey?.length || !videoCitado.directPath)) {
            citado = { videoMessage: original.item }
          }
        }
        if (!citado?.videoMessage || !contexto.stanzaId) {
          video = undefined
        } else {
          const fromMe = souEu(sock, contexto.participant || jid)
          const key = { remoteJid: jid, fromMe, id: contexto.stanzaId }
          if (emGrupo) key.participant = contexto.participant
          video = { key, message: citado }
        }
      }
      const args = comando.slice(prefix.length).trim().replace(/^\S+\s*/,'')
      const cut = parseFigAudioArgs(args, { hasVideo: Boolean(video), quotedLink: stickerLink('',conteudo.extendedTextMessage?.contextInfo?.quotedMessage) })
      if (!cut) {
        registro.pedidos[chave] = null
        salvar()
        const finishReaction = reactCommand(m,'figaudio')
        try { await responderTexto(sock,jid,'Use '+prefix+'figaudio <link> 18 | 20 ou responda a um vídeo com '+prefix+'figaudio 18 | 20. O fim deve ser maior que o início. Máximo de 10 segundos.',m) } finally { void finishReaction(true) }
        continue
      }
      const identities = await idsFor(sock,m.key)
      if (Object.hasOwn(registro.pedidos,chave)) continue
      const limit = reserveAudio(registro,identities)
      if (!limit.allowed) {
        if (limit.seconds) {
          salvar()
          await responderTexto(sock,jid,'⏳ Aguarde '+limit.seconds+'s para fazer outra figurinha com áudio. Limite de 1 a cada 2 minutos por pessoa.',m)
        }
        continue
      }
      registro.pedidos[chave] = {
        jid,
        offline: !conectadoEm || horario < conectadoEm,
        solicitacao: Buffer.from(Baileys.proto.WebMessageInfo.encode(m).finish()).toString('base64'),
        link: cut.link,
        start: cut.start,
        end: cut.end,
        video: video && Buffer.from(Baileys.proto.WebMessageInfo.encode(video).finish()).toString('base64')
      }
      salvar()
      if (ativo === sock) enfileirar(chave, reactCommand(m,'figaudio'))
      }catch(e){console.error('[MSG] Erro ao processar mensagem:',e);}
    }
  }
  sock.ev.on('messages.upsert', ({ messages=[], type }) => {debugMessage('upsert recebido',`tipo=${type} quantidade=${messages.length}`);if(type!=='notify')return;receber(messages, false, type).catch(e => console.error('[MSG] Falha no processador de mensagens:',e));})
  sock.ev.on('messaging-history.set', ({ contacts }) => { debugMessage('histórico isolado','nenhuma mensagem do histórico será processada');rememberContacts(contacts); })
  sock.ev.on('call', calls=>{if(ativo===sock)void handleCalls(sock,calls,()=>ativo===sock).catch(()=>console.warn('Chamadas: falha ao processar evento.'))})
  sock.ev.on('groups.update', updates=>{for(const group of updates||[])if(group.id){moderacao.invalidate(group.id);groupMetadataCache.invalidate(group.id)}})
  sock.ev.on('groups.upsert', groups=>{
    const own=[sock.user?.id,sock.user?.lid].filter(Boolean).map(Baileys.jidNormalizedUser);
    for(const g of groups||[])if(g?.id&&Array.isArray(g.participants)&&g.participants.some(p=>[p?.id,p?.jid,p?.lid,p?.phoneNumber].filter(Boolean).map(Baileys.jidNormalizedUser).some(id=>own.includes(id))))reportPresence(sock,g.id,true,g.subject||'')
  })
  const requestExitFeedback=createExitFeedback({
    file:path.join(pastaAuth,'feedback-saidas.json'),prefix:prefixo,
    allowed:async (socket,key)=>ativo===socket && await podeUsar(socket,key) && !await isRemoteBlocked(socket,key,donosJid)
  })
  const handleParticipants=createGroupParticipantsHandler({
    moderation:moderacao,isActive:socket=>ativo===socket,responds:responde,panelDenied,
    getOwnIds:socket=>[socket.user?.id,socket.user?.lid],normalizeJid:Baileys.jidNormalizedUser,
    reportPresence,requestExitFeedback,boasVindas,
    log:(label,error)=>console.error(label,error?.message)
  })
  sock.ev.on('group-participants.update',evento=>{if(evento?.id)groupMetadataCache.invalidate(evento.id);void handleParticipants(sock,evento).catch(error=>console.error('Participantes:',error?.message||error))})
}

if (!ffmpegDisponivel) {
  console.log('FFmpeg ou FFprobe indisponivel. O bot vai receber os pedidos. Para converter, confira a instalacao de Gyan.FFmpeg e reinicie o bot.')
}

console.log('Arquivo do bot:', fileURLToPath(import.meta.url))
if (process.argv.includes('--limpar-pedidos')) {
  console.log('Pedidos removidos:', limparPedidos())
} else {
  await iniciar()
}

startPlayerBridge();
}

