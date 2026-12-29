import {stickerLink,downloadStickerVideo} from './sticker-links.mjs'
import {selfTarget} from './self-target.mjs'
import {sendCommandReaction} from './command-reactions.mjs'
import {unknownReply} from './command-suggestions.mjs'
import {ia} from './ia-chat.mjs'
import {welcomeStore,welcomeMessage,deliverWelcome} from './welcome-service.mjs'
import {permanentOwners} from './owner-policy.mjs'
import {isGameShortcut,resolveGameShortcut} from './game-shortcuts.mjs'
import sharedDB from './hiyuki/arquivos/js/shared-store.js'
import { registerExtras, muted, temPermissaoDono, temPermissaoIntegral, quotedAuthor, resolveName, commercialOnly } from './extras.mjs'
import { isGroupDelegate as hasGroupDelegate } from './group-delegates.mjs'
import { permissionRequiresAdmin } from './group-permissions.mjs'
import fs from 'node:fs'
import { donosJid, donoJid } from './owner-config.mjs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { downloadContentFromMessage, jidNormalizedUser, normalizeMessageContent } from '@whiskeysockets/baileys'
import Manager from './hiyuki/comandos.js'
import MenuSystem from './hiyuki/arquivos/js/menuSystem.js'
import { ffmpeg, gerarFigurinha } from './lib.mjs'
import { cropStickerText } from './sticker-text.mjs'
import { handleHackSequence } from './hack-sequence.mjs'

const configFile = new URL('./hiyuki/database/config.json', import.meta.url)
const jsonDir = new URL('./hiyuki/arquivos/json/', import.meta.url)
const unknownCommandAudioPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hiyuki', 'arquivos', 'media', 'esse-comando-n-existe.m4a')
const unknownCommandAudioGroup = process.env.UNKNOWN_COMMAND_AUDIO_GROUP_ID?.trim()
const adminOnlyFile = new URL('./hiyuki/database/soadm.json', import.meta.url)
let adminOnlyGroups = new Set()
try {
  const saved = JSON.parse(fs.readFileSync(adminOnlyFile, 'utf8'))
  if (Array.isArray(saved)) adminOnlyGroups = new Set(saved.filter(jid => typeof jid === 'string' && jid.endsWith('@g.us')))
} catch {}
function saveAdminOnlyGroups() {
  fs.mkdirSync(new URL('./hiyuki/database/', import.meta.url), { recursive: true })
  const temp = new URL('./hiyuki/database/soadm.json.tmp', import.meta.url)
  fs.writeFileSync(temp, JSON.stringify([...adminOnlyGroups].sort(), null, 2))
  fs.renameSync(temp, adminOnlyFile)
}

export async function groupAdminOnlyAllowed(sock, key) {
  const group = key?.remoteJid
  if (!group?.endsWith('@g.us') || !adminOnlyGroups.has(group)) return true
  const sender = await remetente(sock, key)
  if (await temPermissaoDono(sender, donosJid, sock, key)) return true
  const ids = [sender, key.participant, key.participantAlt].filter(Boolean).map(jidNormalizedUser)
  try {
    const metadata = await sock.groupMetadata(group)
    return Array.isArray(metadata?.participants) && metadata.participants.some(member =>
      member.admin && [member.id, member.lid, member.phoneNumber].filter(Boolean).map(jidNormalizedUser).some(id => ids.includes(id)))
  } catch (error) {
    console.error('[SOADM] Não foi possível verificar administrador:', error.message)
    return false
  }
}
fs.mkdirSync(jsonDir, { recursive: true })
const config = () => JSON.parse(fs.readFileSync(configFile, 'utf8').replace(/^\uFEFF/, ''))
const { NomeDoBot } = config()
export const nomeBot = NomeDoBot

const manager = new Manager()
manager.carregarPlugins()
registerExtras(manager)
manager.commands.set('ia',{name:'ia',category:'inteligencia-ia',description:'Conversa com IA. Use ia on/off ou ia sua pergunta.',execute:ia.execute})
manager.commands.set('figaudio', { name: 'figaudio', description: 'Cria figurinha com som. Use figaudio <link> [segundo inicial] ou responda a um vídeo com figaudio 00:25.', category: 'cmds-aleatorios' })
const canonicalName=name=>manager.ObterComando(name)?.originalName||manager.ObterComando(name)?.name||name;
const commandDisabled=(disabled,name)=>disabled.some(k=>canonicalName(k)===canonicalName(name));

let groupPolicies=new Map();
export function applyGroupPolicies(policies){groupPolicies=new Map((Array.isArray(policies)?policies:[]).map(g=>[g.jid,g]));manager.applyResenhaPolicies(policies);}
export function groupBrand(jid){const b=groupPolicies.get(jid)?.brand;return b&&Object.keys(b).length?b:null;}
globalThis.paneleiroCurrency=jid=>groupBrand(jid)?.currency;
globalThis.paneleiroCustomization=jid=>groupBrand(jid)?.customization;
const extra=jid=>groupBrand(jid)?.customization||{};
export async function groupCommandAllowed(sock,info,name,delegated=false){const from=info.key.remoteJid;if(!from?.endsWith('@g.us'))return true;const policy=groupPolicies.get(from);const c=extra(from);const canonical=canonicalName(name);if(commandDisabled(policy?.disabledCommands||[],name))return false;if(!permissionRequiresAdmin(name,c.permissions,canonicalName)||delegated)return true;const sender=await remetente(sock,info.key);if(await temPermissaoDono(sender,donosJid,sock,info.key))return true;const ids=[sender,info.key.participant,info.key.participantAlt].filter(Boolean).map(jidNormalizedUser);const meta=await sock.groupMetadata(from);return Array.isArray(meta?.participants)&&meta.participants.some(x=>x.admin&&[x.id,x.lid,x.phoneNumber].filter(Boolean).map(jidNormalizedUser).some(id=>ids.includes(id)));}
export function prefixo(jid) {
  const custom=groupBrand(jid)?.prefix;if(custom)return custom;
  return manager.ObterPrefixoGrupo(jid) || config().prefix || '.'
}
async function remetente(sock, key) {
  const grupo = key.remoteJid.endsWith('@g.us')
  const ids = key.fromMe ? [sock.user.id, sock.user.lid] : grupo
    ? [key.participant, key.participantAlt] : [key.remoteJid, key.remoteJidAlt]
  const jids = ids.filter(Boolean).map(jidNormalizedUser)
  const phone = jids.find(id => id.endsWith('@s.whatsapp.net'))
  if (phone) return phone
  if (jids[0]?.endsWith('@lid')) return await sock.signalRepository?.lidMapping?.getPNForLID?.(jids[0]) || jids[0]
  return jids[0] || ''
}
export async function podeUsar(sock, key) {
  if(await commercialOnly(sock,key))return false;
  const sender = await remetente(sock, key)
  return (await temPermissaoDono(sender, donosJid, sock, key)) || (global.botLigado !== false && !(await muted(sock,key,sender)))
}
export async function media(cmd, ctx) {
  const { info, reply, columbina, from } = ctx
  const msg = info.message.extendedTextMessage?.contextInfo?.quotedMessage || info.message
  const link=cmd==='sticker' && !ctx.autoSticker && stickerLink(ctx.q,info.message.extendedTextMessage?.contextInfo?.quotedMessage)
  const tipo = link ? 'video' : cmd === 'togif' || cmd === 'toimg' ? 'sticker' : msg.imageMessage ? 'image' : 'video'
  const item = msg[tipo + 'Message']
  let bytes
  if (link) {
    try { bytes = await downloadStickerVideo(link) } catch (error) { return reply(error.message) }
  } else {
    if (!item || item.viewOnce) return reply(tipo === 'sticker' ? 'Responda a uma figurinha.' : 'Envie ou marque uma foto ou vídeo comum. Para criar uma figurinha por link, use '+ctx.prefix+'fig <link do vídeo>.')
    if (cmd === 'sticker' && Number(item.seconds) > 13) return reply('Use um vídeo de até 13 segundos.')
    const partes = []
    let totalBytes=0
    for await (const parte of await downloadContentFromMessage(item, tipo)) {
      totalBytes+=parte.length
      if(ctx.autoSticker&&totalBytes>8*1024*1024)throw Error('Auto Sticker: mídia acima de 8 MB')
      partes.push(parte)
    }
    bytes = Buffer.concat(partes)
  }
  // Static images: crop detected text unless the user requests the full image.
  if (cmd === 'sticker' && tipo === 'image') {
    const sharp = (await import('sharp')).default
    const source = /^(inteira|original)$/i.test(ctx.q?.trim()||'') ? bytes : await cropStickerText(bytes)
    const image = await sharp(source,{limitInputPixels:20000000}).rotate().resize(512,512,{
      fit:'contain',background:{r:0,g:0,b:0,alpha:0}
    }).png().toBuffer()
    for (const quality of [85,70,55,40,25]) {
      const sticker=await sharp(image).webp({quality}).toBuffer()
      if(sticker.length<=500*1024)return columbina.sendMessage(from,{sticker},{quoted:info})
    }
    return reply('Não consegui reduzir a imagem para figurinha.')
  }
  if (cmd === 'gerarlink') {
    const form = new FormData()
    form.set('reqtype', 'fileupload')
    form.set('fileToUpload', new Blob([bytes], { type: item.mimetype }), tipo === 'video' ? 'video.mp4' : 'foto.jpg')
    const resp = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: form })
    const link = (await resp.text()).trim()
    if (!resp.ok || !link.startsWith('https://files.catbox.moe/')) throw Error('Upload indisponível.')
    return reply(link)
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-paneleiro-'))
  try {
    const input = path.join(dir, 'entrada')
    fs.writeFileSync(input, bytes)
    let payload
    if (cmd === 'sticker') {
      payload = { sticker: await gerarFigurinha(input, path.join(dir, 'fig.webp'), ctx.autoSticker?10:13, 900 * 1024) }
    } else {
      const gif = cmd === 'togif'
      const output = path.join(dir, gif ? 'saida.mp4' : 'saida.png')
      await ffmpeg(['-i', input, ...(gif ? ['-pix_fmt','yuv420p','-an'] : ['-frames:v','1']), output])
      payload = gif ? { video: fs.readFileSync(output), gifPlayback: true } : { image: fs.readFileSync(output) }
    }
    await columbina.sendMessage(from, payload, { quoted: info })
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

// Commands available to the conversational agent. Other commands keep their explicit invocation.
const agentActions = new Set('clima cep ddd fipe cotacao selic feriados livro dicionario pesquisar wiki serie episodio jogoshoje placar brasileirao artilheiros jogosgratis banco cnpj isbn onibus play spotify abracar beijar cutucar'.split(' '))

export async function comandoBase(sock, info, texto, limparPedidos, shortcutScope=false, iaContinuation=false) {
  if(await commercialOnly(sock,info.key))return;
  const from = info.key.remoteJid
  const prefix = prefixo(from)
  if (!texto.startsWith(prefix)) return
  const [token, ...args] = texto.slice(prefix.length).trim().split(/\s+/)
  if (!token) return
  const reply = text => sock.sendMessage(from, { text }, { quoted: info })
  const custom=extra(from),original=token.toLowerCase();
  const isGroupMessage = from.endsWith('@g.us')
  if(original==='confirmar'){
    if(isGroupMessage)return reply('O comando .confirmar funciona somente no privado do bot.')
    if(!sock.kzShopBot)return reply('O recebimento de comprovantes está indisponível. Use o suporte da página do pedido.')
    return sock.kzShopBot.handleConfirm(info,texto)
  }
  if(original==='hack'||original==='ordemhack'){
    const sender=await remetente(sock,info.key)
    return handleHackSequence({
      sock,info,from,args:{command:original,values:args},reply,
      authorized:()=>temPermissaoDono(sender,donosJid,sock,info.key)
    })
  }
  const senderForPolicy = await remetente(sock, info.key)
  const ownerForPolicy = await temPermissaoDono(senderForPolicy, donosJid, sock, info.key)
  const isGroupAdmin = async () => {
    if (ownerForPolicy) return true
    if (!isGroupMessage) return false
    const ids = [senderForPolicy, info.key.participant, info.key.participantAlt].filter(Boolean).map(jidNormalizedUser)
    try {
      const metadata = await sock.groupMetadata(from)
      return Array.isArray(metadata?.participants) && metadata.participants.some(member =>
        member.admin && [member.id, member.lid, member.phoneNumber].filter(Boolean).map(jidNormalizedUser).some(id => ids.includes(id)))
    } catch (error) {
      console.error('[SOADM] Não foi possível verificar administrador:', error.message)
      return false
    }
  }
  if (original === 'soadm') {
    if (!isGroupMessage) return reply('Use .soadm on/off dentro do grupo.')
    if (!(await isGroupAdmin())) return reply('Somente administradores do grupo ou o dono do bot podem alterar essa configuração.')
    const action = String(args[0] || '').toLowerCase()
    if (!['on', 'off'].includes(action)) return reply('Use .soadm on para liberar comandos apenas aos administradores, ou .soadm off para liberar a todos.')
    if (action === 'on') adminOnlyGroups.add(from)
    else adminOnlyGroups.delete(from)
    try { saveAdminOnlyGroups() }
    catch (error) {
      if (action === 'on') adminOnlyGroups.delete(from)
      else adminOnlyGroups.add(from)
      console.error('[SOADM] Falha ao salvar configuração:', error.message)
      return reply('Não consegui salvar a configuração. Confira o armazenamento do bot.')
    }
    return reply(action === 'on'
      ? '🔒 Modo somente administradores ativado! Agora apenas admins do grupo e o dono do bot podem usar comandos. A configuração fica salva mesmo após reiniciar.'
      : '🔓 Modo somente administradores desativado! Todos podem usar os comandos novamente.')
  }
  if (isGroupMessage && adminOnlyGroups.has(from) && !(await isGroupAdmin())) {
    return reply('🔒 Este grupo está no modo somente administradores. Apenas admins podem usar comandos.')
  }
  if(!shortcutScope&&isGameShortcut(original)&&!manager.ObterComando(original)&&!custom.aliases?.some(x=>x.name===original)&&!custom.custom?.some(x=>x.name===original)){
    if(!(await podeUsar(sock,info.key)))return;
    const sender=await remetente(sock,info.key);
    const c={columbina:sock,from,info,prefix,reply,sender,isGroup:from.endsWith('@g.us')};
    return sharedDB.command(c,'game-shortcut',{category:'resenha',execute:async scoped=>{
      const result=await resolveGameShortcut(scoped,original,args);
      if(result.usage)return scoped.reply('Use '+prefix+original+(['investigar','pista','interrogar','acusar','jogar'].includes(original)?' 1':'')+'.');
      if(!result.matches.length)return scoped.reply('Nenhuma partida compatível ativa para este comando nesta conversa.');
      if(result.matches.length>1)return scoped.reply('Você tem mais de um jogo compatível. Escolha: '+result.matches.map(m=>prefix+m.text).join(' ou ')+'.');
      return comandoBase(scoped.columbina,info,prefix+result.matches[0].text,limparPedidos,true);
    }});
  }
  const existing=manager.ObterComando(original);
  const alias=!existing&&custom.aliases?.find(x=>x.name===original);
  const resolved=alias?.target||original;
  const plugin=manager.ObterComando(resolved);
  if(!plugin){const own=custom.custom?.find(x=>x.name===original);if(own&&from.endsWith('@g.us')&&await podeUsar(sock,info.key))return reply(own.reply);if(!(await podeUsar(sock,info.key)))return;
    if(custom.unknownReply)return reply(custom.unknownReply);
    const sender=await remetente(sock,info.key),owner=await temPermissaoDono(sender,donosJid,sock,info.key),isGroup=from.endsWith('@g.us');
    const ids=[sender,info.key.participant,info.key.participantAlt].filter(Boolean).map(jidNormalizedUser);
    let admin=owner;if(isGroup&&!admin){try{admin=(await sock.groupMetadata(from)).participants.some(m=>m.admin&&[m.id,m.lid,m.phoneNumber].filter(Boolean).map(jidNormalizedUser).some(id=>ids.includes(id)))}catch{}}
    const disabled=groupPolicies.get(from)?.disabledCommands||[],brand=groupBrand(from);
    const candidates=manager.ObterTodosComandos().filter(c=>{
      const canonical=canonicalName(c.name),target=manager.ObterComando(canonical)||c;
      if(commandDisabled(disabled,canonical)||target.category==='dono'&&!owner||target.category==='admin'&&(!isGroup||!admin)||target.category==='premium'&&!owner&&!manager.isPremium(sender,donoJid)||target.category==='resenha'&&(!isGroup||!manager.isResenhaAtiva(from)))return false;
      return !Object.entries(custom.permissions||{}).some(([k,v])=>canonicalName(k)===canonical&&v==='admins'&&!admin);
    });
    for(const item of custom.custom||[])if(isGroup&&/^[a-z0-9_-]{2,40}$/i.test(item.name)&&!commandDisabled(disabled,item.name)&&!(custom.permissions?.[item.name]==='admins'&&!admin))candidates.push({name:item.name});
    const result=await reply(unknownReply({token:original,prefix,brand:brand?.name,commands:candidates}));
    if(unknownCommandAudioGroup&&from===unknownCommandAudioGroup&&fs.existsSync(unknownCommandAudioPath)){try{await sock.sendMessage(from,{audio:fs.readFileSync(unknownCommandAudioPath),mimetype:'audio/mp4',ptt:false},{quoted:info})}catch(e){console.error('Áudio de comando inexistente:',e.message)}}
    return result;}
  if(alias&&['dono','admin','premium'].includes(plugin.category))return reply('Atalho indisponível.');
  if (plugin.category === 'admin' && !from.endsWith('@g.us')) return reply('Use este comando dentro do grupo que deseja administrar.')
  if (plugin.name === 'figaudio') return
  const sender = await remetente(sock, info.key)
  const canonical=plugin.isAlias?(manager.ObterTodosComandos().find(c=>!c.isAlias&&c.aliases?.includes(resolved))?.name||resolved):plugin.name;
  const ownerOnly=plugin.category==='dono'||canonical==='ping';
  const isFullOwner = (await Promise.all(donosJid.map(id=>temPermissaoIntegral(sender,id,sock,info.key)))).some(Boolean);
  let isDono = isFullOwner || await temPermissaoDono(sender, donosJid, sock, info.key)
  if (!isDono && ownerOnly && from.endsWith('@g.us')) {
    const normalizeOwnerId = value => {
      const raw = String(value || '')
      if (raw.includes('@')) return jidNormalizedUser(raw)
      let number = raw.replace(/\D/g, '')
      if (number.length === 10 || number.length === 11) number = '55' + number
      return number ? number + '@s.whatsapp.net' : ''
    }
    let matchedGroupMember = false
    try {
      const aliases = new Set([sender, info.key.participant, info.key.participantAlt].filter(Boolean).map(normalizeOwnerId))
      const metadata = await sock.groupMetadata(from)
      const member = metadata.participants.find(person => [person.id, person.lid, person.phoneNumber].filter(Boolean).some(id => aliases.has(normalizeOwnerId(id))))
      if (member) {
        matchedGroupMember = true
        const memberIds = [member.id, member.lid, member.phoneNumber].filter(Boolean).map(normalizeOwnerId)
        isDono = donosJid.some(ownerId => memberIds.includes(ownerId))
      }
    } catch {}
    if (!isDono && process.env.BOT_DEBUG_MESSAGES === '1') console.log('[Recepção] dono não reconhecido; remetente identificado como', sender.endsWith('@lid') ? 'LID' : 'JID telefônico', '| participante encontrado no grupo:', matchedGroupMember)
  }
  let isGroupDelegate = false
  if (!isDono && ownerOnly) {
    try { isGroupDelegate = await hasGroupDelegate(sock, from, info.key, sender, canonical) }
    catch (error) { console.error('Delegação por grupo:', error.message) }
  }
  if (!isDono && !(await podeUsar(sock,info.key))) {if(process.env.BOT_DEBUG_MESSAGES==='1')console.log('[Recepção] acesso negado: bot desligado ou usuário bloqueado');return;}
  if (ownerOnly && !isDono && !isGroupDelegate) return reply('Comando exclusivo do dono do bot paneleiro.')
  if (plugin.category === 'premium' && !isDono && !manager.isPremium(sender, donoJid)) return reply('Comando premium.')
  const brand=groupBrand(from);
  const disabled=groupPolicies.get(from)?.disabledCommands||[];
  if(!await groupCommandAllowed(sock,info,resolved,isGroupDelegate))return reply(custom.disabledReply||'Este comando está desativado ou restrito aos administradores do grupo.');
  if(canonical==='regras'&&!args.length&&custom.rules)return reply(custom.rules);
  if (plugin.category === 'resenha' && !manager.isResenhaAtiva(from)) return reply('O modo resenha está desligado.')
  const isGroup = from.endsWith('@g.us')
  const groupMembers = isGroup && ((canonical==='ia'||['admin','dono','menu'].includes(plugin.category)) || ['menu','quote','frase','figfrase','device','regras','perfil'].includes(plugin.name)) ? (await sock.groupMetadata(from)).participants : []
  const admins = groupMembers.filter(m => m.admin).flatMap(m => [m.id,m.phoneNumber,m.lid]).filter(Boolean).map(jidNormalizedUser)
  const isAdm = isDono || [sender,info.key.participant,info.key.participantAlt].filter(Boolean).some(j => admins.includes(jidNormalizedUser(j)))
  const isBotAdm = [sock.user.id,sock.user.lid].filter(Boolean).some(j => admins.includes(jidNormalizedUser(j)))
  const menu = categoria => {
    if (categoria === 'dono' && !isDono) return reply('Menu exclusivo do dono.')
    if (categoria === 'admin' && !isAdm) return reply('Menu exclusivo dos administradores.')
    const menus = new MenuSystem(manager)
    const categorias = categoria ? [categoria] : manager.categories.filter(c => c !== 'menu' && (c !== 'admin' || isAdm) && (c !== 'dono' || isDono))
    const titulos = {'cmds-aleatorios':'🎮 ENTRETENIMENTO & MÍDIA',admin:'🛡️ ADMINISTRAÇÃO',dono:'👑 PROPRIETÁRIO',resenha:'😂 RESENHA',premium:'💎 PREMIUM',downloads:'📥 DOWNLOADS',efeitos:'✨ EFEITOS',midias:'🎨 MÍDIAS','inteligencia-ia':'🤖 IA',rpg:'🎲 RPG'}
    const secoes = categorias.map(cat => {
      const cmds = menus.getCommandsByFolder(cat).filter(c=>!commandDisabled(disabled,c.name)&&(!Object.entries(custom.permissions||{}).some(([k,v])=>canonicalName(k)===canonicalName(c.name)&&v==='admins')||isAdm)).sort((a,b)=>a.name.localeCompare(b.name))
      if (!cmds.length) return ''
      return '╭─ *'+(titulos[cat]||cat.toUpperCase())+'*\n'+cmds.map(c=>'│ '+prefix+c.name+' — '+(c.description||'Comando')).join('\n')+'\n╰─────────────'
    }).filter(Boolean)
    const text = ['╔═══ ♛ *'+(custom.menuTitle||brand?.name||'BOT PANELEIRO')+'* ═══╗\n🟢 '+(brand?.description||'Online')+' • Prefixo: '+prefix+'\n╚══════════════════╝', ...secoes, custom.menuFooter||'',custom.signature||'', '_Base Hiyuki por MisheruModz_'].join('\n\n')
    if (brand?.image && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(brand.image) && brand.image.length <= 240000) {
      const image = Buffer.from(brand.image.split(',')[1], 'base64')
      if (image.length <= 175000) return sock.sendMessage(from,{image},{quoted:info}).catch(()=>{}).then(()=>reply(text))
    }
    return reply(text)
  }
  const ctx = { columbina:sock, from, info, prefix, reply, sender, groupMembers, isGroup, isDono, isAdm, isBotAdm,
    botNumber:jidNormalizedUser(sock.user.id), donoJid, donosJid, args, q:args.join(' '), commandManager:manager, menu, brand, disabledCommands:disabled,
    reagir:text => sendCommandReaction(sock,info.key,text), isGroupDelegate, canPing:isDono||(canonical==='menu'&&await hasGroupDelegate(sock,from,info.key,sender,'ping').catch(()=>false)) }
  if (canonical === 'ia') {
    const adminOnly = new Set(Object.entries(custom.permissions || {}).filter(([,role]) => role === 'admins').map(([name]) => canonicalName(name)));
    ctx.iaCommands = manager.ObterTodosComandos().filter(cmd =>
      !cmd.isAlias && !commandDisabled(disabled,cmd.name) &&
      (isAdm || (cmd.category !== 'admin' && !adminOnly.has(cmd.name))) &&
      (isDono || cmd.category !== 'dono') &&
      (cmd.category !== 'premium' || isDono || manager.isPremium(sender,donoJid)) &&
      (cmd.category !== 'resenha' || manager.isResenhaAtiva(from))
    );
    const actions = ctx.iaCommands.filter(cmd=>agentActions.has(cmd.name))
    ctx.iaActions = actions.map(({name,description})=>({name,description}))
    ctx.runAction = async (name,query,onReply)=>{
      const action=actions.find(cmd=>cmd.name===name)
      if(!action || !(await groupCommandAllowed(sock,info,name)))return onReply('Esta ação está indisponível neste grupo.')
      const actionCtx={...ctx,q:query,rawArgs:query,args:query.split(/\s+/).filter(Boolean),reply:onReply}
      return sharedDB.command(actionCtx,name,action)
    }
  }
  ctx.iaContinuation = iaContinuation;
  ctx.rawArgs = texto.slice(prefix.length).trim().replace(/^\S+\s*/, '');
  const self=selfTarget(canonical,ctx,normalizeMessageContent);
  if(self.error)return reply(self.error);
  Object.assign(ctx,self.ctx);
  ctx.welcomeSettings=welcomeStore;
  ctx.welcomePreview=(member,template,includeCommands=true)=>welcomeMessage(sock,from,member,template,{includeCommands,prefix});
  ctx.quotedAuthor = () => quotedAuthor(ctx)
  ctx.resolveName = id => resolveName(ctx,id)
  ctx.limparPedidos = limparPedidos
  ctx.media = cmd => media(cmd,ctx)
  if(shortcutScope)await plugin.execute(ctx)
  else await sharedDB.command(ctx,canonical,plugin)
}

export async function boasVindas(sock,event){return deliverWelcome(sock,event,welcomeStore,prefixo(event?.id||''),{brand:groupBrand(event?.id||'')});}



