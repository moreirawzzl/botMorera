import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import * as B from '@whiskeysockets/baileys'
import {aplicarPatchEncode,audioDaFigurinha,ffmpeg,gerarAudio,montarCampo134,verificarFfmpeg} from '../lib.mjs'
const require=createRequire(import.meta.url),sharp=require('sharp')
const available=await verificarFfmpeg()
aplicarPatchEncode()

async function meanVolume(expression){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sound-test-'))
 try{
  const input=path.join(dir,'in.wav'),output=path.join(dir,'out.ogg')
  await ffmpeg(['-f','lavfi','-i','aevalsrc='+expression+':d=2:s=48000',input])
  await gerarAudio(input,output,2)
  const probe=spawnSync('ffprobe',['-v','error','-show_entries','stream=channels','-of','csv=p=0',output],{encoding:'utf8'})
  const {stderr}=spawnSync('ffmpeg',['-hide_banner','-i',output,'-af','volumedetect','-f','null','-'],{encoding:'utf8'})
  if(!probe.error)assert.equal(probe.stdout.trim(),'1')
  return Number(stderr.match(/mean_volume: (-?[\d.]+) dB/)[1])
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
const tone='0.3*sin(2764*t)'
test('opposite stereo channels stay audible after mono conversion',{skip:!available},async()=>{
 assert.ok(await meanVolume(tone+'|-'+tone)>-25)
})
test('ordinary, one-sided and quiet audio keep their level',{skip:!available},async()=>{
 const normal=await meanVolume(tone+'|'+tone)
 assert.ok(normal>-17&&normal<-10,String(normal))
 assert.ok(await meanVolume('0|'+tone)>-25)
 const quiet=await meanVolume('0.003*sin(2764*t)|0.003*sin(2764*t)')
 assert.ok(quiet<-45,String(quiet))
})

async function takeContext(){
 const store=new Map(),relayed=[],replies=[];let n=0
 const upload=async file=>{const directPath='/media/'+(++n);store.set(directPath,fs.readFileSync(file));return {mediaUrl:'https://mmg.whatsapp.net'+directPath,directPath}}
 const webp=await sharp({create:{width:32,height:32,channels:3,background:'red'}}).webp().toBuffer(),ogg=Buffer.from('audio original da figurinha')
 const {stickerMessage}=await B.prepareWAMessageMedia({sticker:webp},{upload})
 const {audioMessage}=await B.prepareWAMessageMedia({audio:ogg,mimetype:'audio/ogg; codecs=opus',seconds:3},{upload})
 const quotedMessage=B.proto.Message.decode(B.proto.Message.encode({__raw134:montarCampo134(stickerMessage,audioMessage)}).finish())
 const c={q:'Pacote | Autor',prefix:'.',from:'1@g.us',reply:async t=>{replies.push(t)},
  info:{key:{id:'cmd',remoteJid:'1@g.us',participant:'2@s.whatsapp.net'},message:{extendedTextMessage:{text:'.take',contextInfo:{stanzaId:'orig',quotedMessage}}}},
  columbina:{user:{id:'9@s.whatsapp.net'},waUploadToServer:upload,relayMessage:async(...a)=>{relayed.push(a)},sendMessage:async()=>assert.fail('sent without sound')}}
 return {c,store,relayed,replies,ogg,audioMessage}
}
async function runTake(ctx){
 const original=globalThis.fetch
 globalThis.fetch=async url=>{const data=ctx.store.get(new URL(url).pathname);return data?new Response(data):new Response('gone',{status:410})}
 try{await require('../hiyuki/plugins/midias/roubar.js').execute(ctx.c)}finally{globalThis.fetch=original}
}
test('take uploads the sound again and relays it as sticker media',async()=>{
 const ctx=await takeContext();await runTake(ctx)
 assert.deepEqual(ctx.replies,[]);assert.equal(ctx.relayed.length,1)
 const message=ctx.relayed[0][1]
 assert.ok(message.stickerMessage,'without stickerMessage Baileys labels the stanza as text')
 const sound=audioDaFigurinha(B.proto.Message.decode(B.proto.Message.encode(message).finish()))
 assert.notEqual(sound.audio.directPath,ctx.audioMessage.directPath)
 assert.equal(sound.audio.seconds,3)
 const original=globalThis.fetch;globalThis.fetch=async url=>new Response(ctx.store.get(new URL(url).pathname))
 try{const parts=[];for await(const p of await B.downloadContentFromMessage(sound.audio,'audio'))parts.push(p);assert.deepEqual(Buffer.concat(parts),ctx.ogg)}finally{globalThis.fetch=original}
})
test('take explains an expired sound instead of sending a mute sticker',async()=>{
 const ctx=await takeContext();ctx.store.delete(ctx.audioMessage.directPath);await runTake(ctx)
 assert.equal(ctx.relayed.length,0);assert.match(ctx.replies[0],/áudio.*expirou/i)
})
