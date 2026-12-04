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
 let requests=0;await assert.rejects(readMarkedMedia(context({stickerMessage:sticker},cache),{...deps,download:async function*(){requests++;throw Error('failed')}}),/Download de figurinha/)
 assert.equal(requests,1)
})
test('call guard forwards the saved sound sticker once',async()=>{
 const selected={sticker:Buffer.from('webp'),audio:{data:Buffer.from('audio'),seconds:2}},sent=[]
 const handle=createCallGuard({getSticker:()=>selected,sendSticker:async(sock,id,media)=>sent.push([id,media])})
 const sock={rejectCall:async()=>{}}
 const call={id:'c1',from:'111@s.whatsapp.net',status:'offer'}
 await handle(sock,[call,call]);assert.equal(sent.length,1);assert.deepEqual(sent[0],[call.from,selected])
})

test('Baileys Boom 410 explicitly requests media reupload once and downloads the refreshed path',async()=>{
 const ctx=context({stickerMessage:sticker});ctx.info.message.extendedTextMessage.contextInfo.participant='111@lid'
 const paths=[],keys=[]
 const r=await readMarkedMedia(ctx,{...deps,download:async function*(item){paths.push(item.directPath);if(item.directPath==='/sticker')throw Object.assign(Error('expired'),{output:{statusCode:410}});yield Buffer.from('recovered')},
 refresh:async(key,item,type)=>{keys.push([key,type]);return {...item,directPath:'/fresh'}}})
 assert.equal(r.bytes.toString(),'recovered');assert.deepEqual(paths,['/sticker','/fresh']);assert.equal(keys[0][0].participant,'111@lid');assert.equal(keys.length,1)
})
test('download errors report the actual stage and safe HTTP code, never expose media URLs',async()=>{
 const ctx=context({stickerMessage:sticker})
 await assert.rejects(readMarkedMedia(ctx,{...deps,download:async function*(){throw Object.assign(Error('https://example.test/secret'),{output:{statusCode:429}})},refresh:async()=>{throw Error('must never refresh rate limits')}}),e=>e.message==='Download de figurinha (HTTP 429)')
})
test('failed sound download still keeps the visual sticker and reports missing audio explicitly',async()=>{
 const r=await readMarkedMedia(context({__soundSticker:{sticker,audio}}),{...deps,download:async function*(item,type){if(type==='audio')throw Object.assign(Error('audio unavailable'),{output:{statusCode:410}});yield Buffer.from('sticker')}})
 assert.equal(r.bytes.toString(),'sticker');assert.equal(r.audio,null);assert.match(r.audioWarning,/Download de áudio \(HTTP 410\)/)
})
test('video conversion can return freshly generated sticker with original sound',async()=>{
 const r=await readMarkedMedia(context({videoMessage:sticker}),{...deps,convertVideo:async()=>({bytes:Buffer.from('webp'),audio:{data:Buffer.from('ogg'),seconds:3}})})
 assert.equal(r.bytes.toString(),'webp');assert.equal(r.audio.data.toString(),'ogg')
})
