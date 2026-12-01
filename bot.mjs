import {isPermanentOwner} from './owner-policy.mjs'
import {memberCheck} from './member-access.mjs'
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
import { createHash, randomUUID } from 'node:crypto'
import qrcode from 'qrcode-terminal'
import { boasVindas, comandoBase, nomeBot, podeUsar, prefixo, applyGroupPolicies, groupBrand, groupCommandAllowed } from './paneleiro.mjs'
import pino from 'pino'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'node:url'
import {
  aplicarPatchEncode, montarCampo134, verificarFfmpeg,
  temAudio, duracao, gerarAudio, gerarFigurinha
} from './lib.mjs'

await sharedDB.ready()
const makeWASocket = Baileys.default || Baileys.makeWASocket
const { useMultiFileAuthState, DisconnectReason, downloadMediaMessage } = Baileys

// ================== CONFIGURACAO ==================
const DURACAO_MAXIMA = 10               // segundos de video/audio aproveitados
const LIMITE_FIGURINHA = 900 * 1024     // bytes (o WhatsApp aceita ate ~1 MB)
// ==================================================

const logger = pino({ level: 'silent' })
const pastaAuth = fileURLToPath(new URL('./auth/', import.meta.url))
fs.mkdirSync(pastaAuth, { recursive: true })
const seletorSessao = path.join(pastaAuth, 'sessao-ativa.txt')
const nomeSalvo = fs.existsSync(seletorSessao) ? fs.readFileSync(seletorSessao, 'utf8').trim() : ''
const novoPareamento = process.argv.includes('--parear')
const pastaSessao = novoPareamento
  ? fs.mkdtempSync(path.join(pastaAuth, 'aparelho-'))
  : /^aparelho-[a-z0-9]+$/i.test(nomeSalvo) ? path.join(pastaAuth, nomeSalvo) : pastaAuth
const arquivo = path.join(pastaAuth, 'pedidos-figaudio.json')
const registro = fs.existsSync(arquivo)
  ? JSON.parse(fs.readFileSync(arquivo, 'utf8'))
  : { desde: Math.floor(Date.now() / 1000), pedidos: {} }
const donoPrincipal = JSON.parse(fs.readFileSync(new URL('./hiyuki/database/config.json',import.meta.url),'utf8').replace(/^\uFEFF/, '')).NumeroDoDono + '@s.whatsapp.net'
const controleGrupos = path.join(pastaAuth,'controle-respostas')
let ativo, papel
const panelSend=m=>{if(process.connected)process.send(m,()=>{});};
let panelBlocked=new Set(),panelPolicies=new Map(),panelConnection='connecting';
try{const saved=JSON.parse(fs.readFileSync(path.join(pastaAuth,'panel-policy.json'),'utf8'));if(Array.isArray(saved)){panelPolicies=new Map(saved.map(g=>[g.jid,g]));applyGroupPolicies(saved);}}catch{}
const panelDenied=jid=>{const p=panelPolicies.get(jid);return p?Boolean(p.paused||(p.clientUntil&&p.clientUntil<=Date.now())||(!p.paid&&p.trialEnd&&p.trialEnd<=Date.now())):panelBlocked.has(jid);};
process.on('message',m=>{if(m?.type==='panel-policy'&&Array.isArray(m.blocked)){panelBlocked=new Set(m.blocked);if(Array.isArray(m.policies)){panelPolicies=new Map(m.policies.map(g=>[g.jid,g]));applyGroupPolicies(m.policies);panelSend({type:'panel-policy-applied',revisions:m.policies.filter(g=>Number.isSafeInteger(g.settingsRevision)).map(g=>({jid:g.jid,revision:g.settingsRevision}))});}}});
const panelStatus=()=>panelSend({type:'panel-status',connection:panelConnection,instance:papel,rss:process.memoryUsage().rss,uptime:Math.floor(process.uptime())});
setInterval(panelStatus,15000).unref();
const panelInventory=async sock=>{try{const groups=await sock.groupFetchAllParticipating();panelSend({type:'panel-inventory',groups:Object.entries(groups).map(([jid,g])=>({jid,name:g.subject||''}))});}catch(e){console.error('Inventário do painel:',e.message);}};
const panelHeavy=cmd=>/^(figaudio|fig|sticker|figfrase|play|mp4|tomp3|removerfundo|ocr|pdf|zip|togif|toimg|transcrever|traduziraudio|resumiraudio)$/.test(cmd);
const panelNotice=new Map();
const leaveBusy=new Set(),leaveDone=new Map();
process.on('message',async m=>{
 if(m?.type!=='panel-leave'||!/^\d+(?:-\d+)?@g\.us$/.test(m.jid||'')||! /^[a-f0-9-]{36}$/i.test(m.id||''))return;
 const report=(status,detail)=>panelSend({type:'panel-leave-result',id:m.id,jid:m.jid,status,detail});
 if(leaveDone.has(m.id)){const v=leaveDone.get(m.id);return report(v.status,v.detail);}
 if(leaveBusy.has(m.id))return;
 if(!ativo){return report('retry','WhatsApp desconectado');}
 leaveBusy.add(m.id);const sock=ativo;let status='failed',detail='Não foi possível confirmar a saída';
 console.log('[Painel] Solicitação de saída recebida:',m.jid);
 try{
   // Não condicionar a saída ao inventário, que pode estar incompleto ou desatualizado.
   await sock.groupLeave(m.jid);
   const groups=await sock.groupFetchAllParticipating();
   if(!Object.hasOwn(groups,m.jid)){status='success';detail='Saída confirmada pelo WhatsApp';}
   else detail='WhatsApp ainda lista o grupo após a solicitação';
 }catch(e){
   const code=e?.output?.statusCode||e?.data?.statusCode||e?.code;
   detail='Falha do WhatsApp'+(code?' ('+String(code).slice(0,30)+')':'')+': '+String(e?.message||'erro desconhecido').slice(0,130);
   if(ativo!==sock)status='retry';
 }finally{
   leaveBusy.delete(m.id);
   if(status!=='retry'){leaveDone.set(m.id,{status,detail});if(leaveDone.size>500)leaveDone.delete(leaveDone.keys().next().value);}
   console.log('[Painel] Saída:',m.jid,status,detail);report(status,detail);
   if(ativo===sock)void panelInventory(sock);
 }
});
function arquivoControleGrupo(jid) {
  const id = createHash('sha256').update(jid).digest('hex')
  return path.join(controleGrupos,id+'.json')
}
function sessaoDoGrupo(jid) {
  if (!jid?.endsWith('@g.us')) return 'moreira'
  try {
    const nome = JSON.parse(fs.readFileSync(arquivoControleGrupo(jid),'utf8')).selecionado
    return ['moreira','andrade','ambos'].includes(nome) ? nome : 'moreira'
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('Controle de sessão:',e.message)
    return 'moreira'
  }
}
const responde = jid => Boolean(papel) && (!jid?.endsWith('@g.us') || sessaoDoGrupo(jid) === 'ambos' || papel === sessaoDoGrupo(jid))
function selecionar(jid,nome) {
  fs.mkdirSync(controleGrupos,{recursive:true})
  const file = arquivoControleGrupo(jid)
  const tmp = file+'.'+process.pid+'.'+randomUUID()+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify({selecionado:nome}))
  fs.renameSync(tmp,file)
}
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
  const novo = { desde, limpoEm: desde, pedidos: {} }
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

async function processarVideo(sock, m, jid, vigente, solicitacao) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'figsom-'))
  try {
    console.log('Baixando video...')
    const buf = await downloadMediaMessage(m, 'buffer', {}, {
      logger,
      reuploadRequest: sock.updateMediaMessage
    })
    const entrada = path.join(pasta, 'entrada.mp4')
    fs.writeFileSync(entrada, buf)

    if (!(await temAudio(entrada))) {
      if (vigente()) await responderTexto(sock, jid, 'Esse video nao tem audio. Mande um video com som para eu fazer a figurinha com som.', solicitacao)
      return
    }

    const total = await duracao(entrada)
    const segundos = Math.max(1, Math.min(DURACAO_MAXIMA, total || DURACAO_MAXIMA))

    console.log(`Convertendo (${segundos.toFixed(1)}s)...`)
    const oggPath = path.join(pasta, 'audio.ogg')
    const webpPath = path.join(pasta, 'figurinha.webp')
    await gerarAudio(entrada, oggPath, segundos)
    const webp = await gerarFigurinha(entrada, webpPath, segundos, LIMITE_FIGURINHA)
    const ogg = fs.readFileSync(oggPath)
    const segundosAudio = Math.max(1, Math.round(await duracao(oggPath)))

    console.log('Enviando arquivos para o WhatsApp...')
    const upload = sock.waUploadToServer
    const fig = await Baileys.prepareWAMessageMedia({ sticker: webp }, { upload, logger })
    const aud = await Baileys.prepareWAMessageMedia(
      { audio: ogg, mimetype: 'audio/ogg; codecs=opus', seconds: segundosAudio },
      { upload, logger }
    )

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
    const gerarId = Baileys.generateMessageIDV2 || Baileys.generateMessageID
    if (!vigente()) return
    await sock.relayMessage(jid, { __raw134: raw }, { messageId: gerarId(sock.user.id) })
    console.log('Figurinha com som enviada.')
    return true
  } catch (e) {
    if (!vigente()) return
    if (ativo !== sock) throw e
    console.log('ERRO:', e)
    await responderTexto(sock, jid, 'Nao consegui fazer a figurinha: ' + (e.message || e), solicitacao)
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true })
  }
}

let cloudState;
async function iniciar() {
  const { state, saveCreds } = cloudAuthEnabled ? (cloudState ||= await cloudAuth(Baileys)) : await useMultiFileAuthState(pastaSessao)
  const sock = makeWASocket({ auth: state, logger })
  let conectadoEm
  const sendOriginal = sock.sendMessage.bind(sock)
  const relayOriginal = sock.relayMessage.bind(sock)
  // Keep both connections alive, but allow replies only from the session assigned to each group.
  sock.sendMessage = (...args) => responde(args[0]) ? sendOriginal(...args) : Promise.reject(Error('Sessao em silencio neste grupo'))
  sock.relayMessage = (...args) => responde(args[0]) ? relayOriginal(...args) : Promise.reject(Error('Sessao em silencio neste grupo'))
  salvar()

  function enfileirar(chave) {
    fila = fila.then(async () => {
      const pedido = registro.pedidos[chave]
      if(pedido&&!pedido.jid?.endsWith('@g.us'))return;
      if (!pedido || ativo !== sock || !responde(pedido.jid)) return
      const solicitacao = pedido.solicitacao ? Baileys.proto.WebMessageInfo.decode(Buffer.from(pedido.solicitacao, 'base64')) : undefined
      if(solicitacao?.key&&(await commercialOnly(sock,solicitacao.key)||await isRemoteBlocked(sock,solicitacao.key,donoPrincipal))){registro.pedidos[chave]=null;salvar();return}
      const k=solicitacao?.key||{},senderIds=new Set((k.fromMe?[sock.user?.id,sock.user?.lid]:pedido.jid?.endsWith('@g.us')?[k.participant,k.participantAlt]:[k.remoteJid,k.remoteJidAlt]).filter(Boolean).map(Baileys.jidNormalizedUser))
      for(const id of [...senderIds]){try{const map=sock.signalRepository?.lidMapping;const alias=id.endsWith('@lid')?await map?.getPNForLID?.(id):await map?.getLIDForPN?.(id);if(alias)senderIds.add(Baileys.jidNormalizedUser(alias));}catch{}}
      const vigente = () => !commercialOnlyIds(senderIds) && (isPermanentOwner(senderIds,donoPrincipal)||k.fromMe||!remoteBlocked(senderIds)) && responde(pedido.jid) && !panelDenied(pedido.jid) && !panelPolicies.get(pedido.jid)?.disabledCommands?.includes('figaudio') && ativo === sock && registro.pedidos[chave] === pedido
      if (pedido.video) {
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
        const video = Baileys.proto.WebMessageInfo.decode(Buffer.from(pedido.video, 'base64'))
        const panelStarted=Date.now();
        const enviada = await processarVideo(sock, video, pedido.jid, vigente, solicitacao).finally(()=>{if(pedido.jid?.endsWith('@g.us'))panelSend({type:'panel-duration',jid:pedido.jid,ms:Date.now()-panelStarted});})
        if (!vigente()) return
        if (enviada && pedido.offline) {
          delete pedido.video
          pedido.aviso = true
          salvar()
        }
      } else if (!pedido.aviso) {
        await responderTexto(sock, pedido.jid, 'Responda a um vídeo com '+prefixo(pedido.jid)+'figaudio ou use esse comando na legenda.', solicitacao)
      }
      if (pedido.aviso) {
        await responderTexto(sock, pedido.jid, 'Desculpa, estava off, toma sua figurinha!', solicitacao)
      }
      if (!vigente()) return
      registro.pedidos[chave] = null
      salvar()
    }).catch(e => console.log('Pedido pendente:', e.message))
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
      }
      conectadoEm = Math.floor(Date.now() / 1000)
      ativo = sock
      panelConnection='online';panelStatus();void panelInventory(sock);
      const id = Baileys.jidNormalizedUser(sock.user.id)
      papel = id === donoPrincipal ? 'moreira' : 'andrade'
      panelStatus()
      if(cloudAuthEnabled&&papel!==process.env.BOT_CLOUD_INSTANCE){console.error('WhatsApp pareado não corresponde à sessão configurada. Desvincule no aparelho e procure o administrador.');process.exit(1)}
      console.log('Sessao:',papel,'| roteamento por grupo ativado')
      for (const [chave, pedido] of Object.entries(registro.pedidos)) {
        if (pedido) enfileirar(chave)
      }
      console.log(nomeBot + ' conectado. Use ' + prefixo('') + 'menu ou '+prefixo('')+'figaudio. Atendimento comercial: .iniciar no privado.')
    }
    if (connection === 'close') {
      if (ativo === sock){ativo=undefined;panelConnection='offline';panelStatus();}
      const code = lastDisconnect?.error?.output?.statusCode
      console.log('Conexao encerrada. Codigo:', code ?? 'desconhecido')
      if (code === DisconnectReason.connectionReplaced) {
        console.log('Outra conexao assumiu esta sessao. Feche a outra instancia antes de reiniciar.')
      } else if (code === DisconnectReason.loggedOut) {
        console.log('Sessao encerrada no celular. Inicie com --parear para conectar novamente.')
      } else {
        setTimeout(()=>iniciar().catch(()=>{console.error('Falha ao reconectar');process.exit(1)}),3000)
      }
    }
  })

  const recentes = new Set()
  const privateNotices = new Map()
  // Confirm receipt once, only for live commands; reaction failure must not block execution.
  const reacted = new Set()
  function reactCommand(m) {
    const jid = m.key.remoteJid
    const id = jid + '/' + m.key.id
    if (ativo !== sock || !responde(jid) || reacted.has(id)) return
    reacted.add(id)
    if (reacted.size > 4096) reacted.delete(reacted.values().next().value)
    void Promise.resolve().then(() => sock.sendMessage(jid, { react: { text: '⚡', key: m.key } })).catch(() => {})
  }
  const inventoryTimer=setInterval(()=>{if(ativo===sock)void panelInventory(sock);else if(ativo&&ativo!==sock)clearInterval(inventoryTimer);},60000);inventoryTimer.unref();
  async function receber(messages, historico, aoVivo) {
    for (const m of messages) {
      if (!m.message || !m.key?.id) continue
      rememberName(m)
      const horario = Number(m.messageTimestamp)
      if (historico && !(horario >= registro.desde)) continue

      const conteudo = Baileys.normalizeMessageContent
        ? Baileys.normalizeMessageContent(m.message)
        : m.message
      const texto = conteudo?.videoMessage?.caption ?? conteudo?.imageMessage?.caption ?? conteudo?.extendedTextMessage?.text ?? conteudo?.conversation
      const comando = (texto || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu, '').trim()
      const jid = m.key.remoteJid
      // Commands are group-only. Ignore history, outgoing messages and non-chat events.
      if(!jid?.endsWith('@g.us')){
        const privateChat=jid?.endsWith('@s.whatsapp.net')||jid?.endsWith('@lid');
        const incoming=conteudo&&(texto!==undefined||['imageMessage','videoMessage','audioMessage','stickerMessage','documentMessage','contactMessage','contactsArrayMessage','locationMessage','liveLocationMessage','pollCreationMessage'].some(k=>conteudo[k]));
        if(privateChat&&incoming&&aoVivo&&!historico&&!m.key.fromMe&&ativo===sock){
          const key=jid+'/'+m.key.id,now=Date.now();
          if(!recentes.has(key)&&now-(privateNotices.get(jid)||0)>=300000){
            recentes.add(key);if(recentes.size>4096)recentes.delete(recentes.values().next().value);
            privateNotices.set(jid,now);if(privateNotices.size>4096)privateNotices.delete(privateNotices.keys().next().value);
            try{await sock.sendMessage(jid,{text:"👋 Olá! Sou o BOT Paneleiro.\n\n⚠️ Meus comandos funcionam apenas em grupos. Entre no nosso grupo oficial para utilizar o bot:\n\nhttps://chat.whatsapp.com/KGvIx3xCT3WE3wfMuLIOLd\n\n💜 Esperamos você!"},{quoted:m});}catch(e){privateNotices.delete(jid);console.error('Aviso privado:',e.message);}
          }
        }
        continue;
      }
      const restricted=Boolean(comando)&&(await commercialOnly(sock,m.key)||await isRemoteBlocked(sock,m.key,donoPrincipal))
      const troca = /^\.(andrade|moreira|ambos)$/i.exec(comando)
      if(restricted&&troca)continue
      if(troca){
        if(!aoVivo || historico || recentes.has(jid+'/'+m.key.id))continue
        recentes.add(jid+'/'+m.key.id)
        if(recentes.size>4096)recentes.delete(recentes.values().next().value)
        const ids=m.key.fromMe?[sock.user.id,sock.user.lid]:jid?.endsWith('@g.us')?[m.key.participant,m.key.participantAlt]:[jid,m.key.remoteJidAlt]
        const sender=ids.filter(Boolean).map(Baileys.jidNormalizedUser).find(x=>x.endsWith('@s.whatsapp.net'))||ids.filter(Boolean).map(Baileys.jidNormalizedUser)[0]||''
        if(!m.key.fromMe && !(await temPermissaoDono(sender,donoPrincipal,sock,m.key)))continue
        const nome=troca[1].toLowerCase()
        if(!jid?.endsWith('@g.us')){
          if(papel==='moreira')await sock.sendMessage(jid,{text:'Use .andrade, .moreira ou .ambos dentro do grupo que deseja configurar.'},{quoted:m})
          continue
        }
        selecionar(jid,nome)
        console.log('Sessao selecionada:',nome,'| grupo:',jid,'| local:',papel)
        if(responde(jid)){
          reactCommand(m)
          await sock.sendMessage(jid,{text:nome==='ambos'?'✅ Modo ambos ativado. Sessão '+papel.toUpperCase()+' respondendo neste grupo.':'✅ Sessão '+nome.toUpperCase()+' selecionada neste grupo.'},{quoted:m})
          for(const [chave,pedido] of Object.entries(registro.pedidos))if(pedido&&pedido.jid===jid)enfileirar(chave)
        }
        continue
      }
      if(!responde(jid))continue
      if (aoVivo && jid?.endsWith('@g.us') && !panelDenied(jid)) {
        const removida = await moderacao.inspect(sock,m,comando,groupBrand(jid)).catch(e=>{console.error('Moderacao:',e.message);return false})
        if (removida) continue
        await Promise.resolve(rankinggrupo.count(m)).catch(e=>console.error('Ranking compartilhado:',e.message))
      }
      // Auto Sticker: only new ordinary group media, bounded queue and no bot loops.
      if(aoVivo&&!historico&&!m.key.fromMe&&jid?.endsWith('@g.us')&&ativo===sock&&!panelDenied(jid)&&!comando.startsWith(prefixo(jid))&&autoSticker.enabled(jid)){
        const item=conteudo?.imageMessage||conteudo?.videoMessage;
        const key=jid+'/'+m.key.id;
        if(item&&!item.viewOnce&&!m.message.viewOnceMessage&&!m.message.viewOnceMessageV2&&!m.message.viewOnceMessageV2Extension&&(!conteudo.videoMessage||(Number(item.seconds)>0&&Number(item.seconds)<=10))&&Number(item.fileLength||0)<=8*1024*1024&&!autoSeen.has(key)&&autoPending<3&&Date.now()-(autoCooldown.get(jid)||0)>=4000){
          autoSeen.add(key);if(autoSeen.size>4096)autoSeen.delete(autoSeen.values().next().value);
          autoCooldown.set(jid,Date.now());if(autoCooldown.size>4096)autoCooldown.delete(autoCooldown.keys().next().value);
          autoPending++;
          fila=fila.catch(()=>{}).then(async()=>{
            if(ativo!==sock||!responde(jid)||!autoSticker.enabled(jid)||panelDenied(jid)||await isRemoteBlocked(sock,m.key,donoPrincipal)||!(await podeUsar(sock,m.key))||!(await groupCommandAllowed(sock,m,'autosticker'))||!(await groupCommandAllowed(sock,m,'sticker')))return;
            const access=await memberCheck(sock,m,'autosticker');if(!access.allowed)return;
            await convertMedia('sticker',{info:{...m,message:conteudo},columbina:sock,from:jid,q:'inteira',autoSticker:true,reply:async()=>{}});
          }).catch(e=>console.error('Auto Sticker:',e.message)).finally(()=>{autoPending--});
        }
      }
      if (!comando) continue
      const emGrupo = jid?.endsWith('@g.us')
      if (!emGrupo && !jid?.endsWith('@s.whatsapp.net') && !jid?.endsWith('@lid')) continue
      const chave = jid + '/' + m.key.id
      if(aoVivo&&!historico&&isLinkCommand(comando)){
        if(recentes.has(chave))continue;
        recentes.add(chave);if(recentes.size>4096)recentes.delete(recentes.values().next().value);
        if(restricted){if(emGrupo)await sock.sendMessage(jid,{delete:m.key}).catch(()=>{});continue;}
        reactCommand(m);await linkPlayer(sock,m,comando,donoPrincipal);continue;
      }
      if(restricted)continue

      const prefix = prefixo(jid)
      const isCommand=comando.startsWith(prefix);
      if(emGrupo&&isCommand&&panelDenied(jid)){if(aoVivo&&Date.now()-(panelNotice.get(jid)||0)>600000){panelNotice.set(jid,Date.now());await responderTexto(sock,jid,'O acesso deste grupo está pausado ou o teste gratuito terminou. Fale com o responsável pelo Paneleiro.',m).catch(()=>{});}continue;}
      const commandName=isCommand?comando.slice(prefix.length).trim().split(/\s+/)[0].toLowerCase():'';
      if(emGrupo&&isCommand){const disabled=panelPolicies.get(jid)?.disabledCommands;const canonical=({jogodavelha:'velha',sticker:'fig',s:'fig'})[commandName]||commandName;if(Array.isArray(disabled)&&disabled.includes(canonical)){if(aoVivo)await responderTexto(sock,jid,groupBrand(jid)?.customization?.disabledReply||'Este comando está desativado pelo responsável do grupo.',m).catch(()=>{});continue;}}
      const fig = comando.startsWith(prefix) && /^\s*fig[aá]udio(?:\s|$)/iu.test(comando.slice(prefix.length))
      if (!fig) {
        const ehComando = comando.startsWith(prefix)
        if (aoVivo && ehComando && !recentes.has(chave)) {
          recentes.add(chave)
          if (recentes.size > 4096) recentes.delete(recentes.values().next().value)
          if(!historico&&commandName)reactCommand(m)
          const started=Date.now();let failed=false;try{await comandoBase(sock,m,comando,limparPedidos);if(emGrupo&&!m.key.fromMe&&/^(?:truco|detetive|blackjack|velha|quiz|termo|stop|memoria|cacapalavras|bandeira|adivinhe|charada|enigma)$/.test(commandName)){const ids=await idsFor(sock,m.key);recordXP([...ids].find(i=>i.endsWith('@s.whatsapp.net'))||[...ids][0]);}}catch(e){failed=true;console.log('Falha no comando:',e.message)}finally{recordOperation(commandName,Date.now()-started,failed);if(emGrupo)panelSend({type:'panel-command',jid,ms:Date.now()-started,heavy:panelHeavy(commandName)});}
        }
        continue
      }
      if (!(await podeUsar(sock, m.key))) continue
      if(emGrupo&&!(await groupCommandAllowed(sock,m,'figaudio'))){if(aoVivo)await responderTexto(sock,jid,groupBrand(jid)?.customization?.disabledReply||'Comando desativado ou restrito neste grupo.',m).catch(()=>{});continue;}
      if (registro.limpoEm && !(horario > registro.limpoEm)) continue
      if (Object.hasOwn(registro.pedidos, chave)) continue
      if(emGrupo){const access=await memberCheck(sock,m,'figaudio');if(!access.allowed){if(aoVivo&&!access.duplicate)await responderTexto(sock,jid,access.reason,m).catch(()=>{});continue;}}
      if(aoVivo&&!historico)reactCommand(m)
      console.log('Comando '+prefix+'figaudio recebido.')
      if(emGrupo&&aoVivo)panelSend({type:'panel-command',jid,ms:0,heavy:true});

      let video = m
      if (!conteudo.videoMessage) {
        const contexto = conteudo.extendedTextMessage?.contextInfo
        const citado = Baileys.normalizeMessageContent(contexto?.quotedMessage)
        if (!citado?.videoMessage || !contexto.stanzaId) {
          video = undefined
        } else {
          const fromMe = souEu(sock, contexto.participant || jid)
          const key = { remoteJid: jid, fromMe, id: contexto.stanzaId }
          if (emGrupo) key.participant = contexto.participant
          video = { key, message: citado }
        }
      }
      registro.pedidos[chave] = {
        jid,
        offline: !conectadoEm || horario < conectadoEm,
        solicitacao: Buffer.from(Baileys.proto.WebMessageInfo.encode(m).finish()).toString('base64'),
        video: video && Buffer.from(Baileys.proto.WebMessageInfo.encode(video).finish()).toString('base64')
      }
      salvar()
      if (ativo === sock) enfileirar(chave)
    }
  }
  sock.ev.on('messages.upsert', ({ messages, type }) => receber(messages, false, type === 'notify').catch(e => console.log(e.message)))
  sock.ev.on('messaging-history.set', ({ messages, contacts }) => { rememberContacts(contacts); receber(messages, true, false).catch(e => console.log(e.message)) })
  sock.ev.on('group-participants.update', evento => responde(evento.id) && !panelDenied(evento.id) && boasVindas(sock, evento).catch(e => console.log(e.message)))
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
