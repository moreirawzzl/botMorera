import test from 'node:test'
import assert from 'node:assert/strict'
import {createQuotedMediaCache,readMarkedMedia} from '../call-sticker-media.mjs'
import {createCallGuard} from '../call-guard.mjs'
const group='123@g.us',key=Buffer.alloc(32),sticker={mediaKey:key,directPath:'/sticker',fileLength:7},audio={mediaKey:key,directPath:'/audio',fileLength:5,seconds:2}
const soundOf=m=>m?.__soundSticker||null,normalize=m=>m
const context=(quoted,cache,from=group)=>({from,columbina:{paneleiroQuotedMedia:cache},info:{message:{extendedTextMessage:{contextInfo:{stanzaId:'id1',quotedMessage:quoted}}}}})
const deps={normalize,soundOf,download:async function*(item,type){yield Buffer.from(type)},convertImage:async b=>Buffer.concat([b,Buffer.from('-webp')]),convertVideo:async b=>Buffer.concat([b,Buffer.from('-webp')])}
test('ordinary sticker with complete quoted metadata is downloaded',async()=>{
 const r=await readMarkedMedia(context({stickerMessage:sticker}),deps);assert.equal(r.bytes.toString(),'sticker');assert.equal(r.audio,null)
})
test('partial quote resolves original group media stored in bounded cache',async()=>{
 const cache=createQuotedMediaCache({normalize,soundOf})
 cache.remember({key:{remoteJid:group,id:'id1'},message:{stickerMessage:sticker}})
 const r=await readMarkedMedia(context({},cache),deps);assert.equal(r.bytes.toString(),'sticker')
 await assert.rejects(readMarkedMedia(context({},cache,'456@g.us'),deps),/Não identifiquei/)
})
test('sound sticker restores both media and audio from original raw field',async()=>{
 const cache=createQuotedMediaCache({normalize,soundOf})
 cache.remember({key:{remoteJid:group,id:'id1'},message:{__soundSticker:{sticker,audio}}})
 const r=await readMarkedMedia(context({},cache),deps);assert.equal(r.bytes.toString(),'sticker');assert.equal(r.audio.data.toString(),'audio');assert.equal(r.audio.seconds,2)
})
test('marked image and video are converted, not rejected as missing sticker',async()=>{
 const image=await readMarkedMedia(context({imageMessage:sticker}),deps)
 const video=await readMarkedMedia(context({videoMessage:sticker}),deps)
 assert.equal(image.bytes.toString(),'image-webp');assert.equal(video.bytes.toString(),'video-webp')
})
test('view-once and incomplete media are rejected, no repeated downloads',async()=>{
 await assert.rejects(readMarkedMedia(context({viewOnceMessage:{message:{imageMessage:sticker}}}),deps),/Não identifiquei/)
 await assert.rejects(readMarkedMedia(context({stickerMessage:{}}),deps),/Mídia sem dados/)
 const cache=createQuotedMediaCache({normalize,soundOf});cache.remember({key:{remoteJid:group,id:'id1'},message:{stickerMessage:sticker}})
 let requests=0;await assert.rejects(readMarkedMedia(context({stickerMessage:sticker},cache),{...deps,download:async function*(){requests++;throw Error('failed')}}),/failed/)
 assert.equal(requests,1)
})
test('call guard forwards the saved sound sticker once',async()=>{
 const selected={sticker:Buffer.from('webp'),audio:{data:Buffer.from('audio'),seconds:2}},sent=[]
 const handle=createCallGuard({getSticker:()=>selected,sendSticker:async(sock,id,media)=>sent.push([id,media])})
 const sock={rejectCall:async()=>{}}
 const call={id:'c1',from:'111@s.whatsapp.net',status:'offer'}
 await handle(sock,[call,call]);assert.equal(sent.length,1);assert.deepEqual(sent[0],[call.from,selected])
})
