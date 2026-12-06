import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseClipStart, parseFigAudioArgs, clipDuration, clipInputArgs } from '../figaudio-cut.mjs'

const url='https://vm.tiktok.com/Ab12/'
test('explicit TikTok link and start, in either order',()=>{
 for(const time of ['25','25s','00:25','0:00:25']){
  assert.deepEqual(parseFigAudioArgs(url+' '+time),{link:url,start:25})
  assert.deepEqual(parseFigAudioArgs(time+' '+url),{link:url,start:25})
 }
 assert.deepEqual(parseFigAudioArgs(url),{link:url,start:0})
 assert.equal(parseClipStart('1:02.5'),62.5)
 assert.equal(parseClipStart('1,5'),1.5)
 assert.equal(parseClipStart('1:02:03'),3723)
})
test('reply to a video or a quoted link; old behavior preserved',()=>{
 assert.deepEqual(parseFigAudioArgs('17',{hasVideo:true}),{link:undefined,start:17})
 assert.deepEqual(parseFigAudioArgs('',{hasVideo:true}),{link:undefined,start:0})
 assert.deepEqual(parseFigAudioArgs('17',{quotedLink:url}),{link:url,start:17})
 assert.deepEqual(parseFigAudioArgs('',{quotedLink:url}),{link:url,start:0})
})
test('invalid inputs do not accidentally download or seek',()=>{
 for(const raw of ['-1','NaN','Infinity','1:60','abc','25 30',url+' '+url,'25 garbage','1e4'])assert.equal(parseFigAudioArgs(raw),null)
 assert.equal(parseFigAudioArgs(url,{hasVideo:true}),null)
 assert.throws(()=>clipInputArgs('in',-1),/inválido/)
})
test('duration is capped at ten seconds of remaining media',()=>{
 assert.equal(clipDuration(40,25),10)
 assert.equal(clipDuration(30,25),5)
 assert.equal(clipDuration(25,25),0)
 assert.equal(clipDuration(20,25),0)
 assert.equal(clipDuration(0,0),10)
 assert.equal(clipDuration(0,25),0)
 assert.equal(clipDuration(1.2,1),0.19999999999999996)
 assert.deepEqual(clipInputArgs('in',25),['-ss','25','-i','in'])
 assert.deepEqual(clipInputArgs('in'),['-i','in'])
})
const ffmpeg=(args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{maxBuffer:8*1024*1024,timeout:30000})
let available=true
try{ffmpeg(['-version'])}catch{available=false}
test('real FFmpeg seek starts both video and audio at the same position', {skip:!available},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fig-cut-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const file=path.join(dir,'source.mkv')
 // The first segment is red/440Hz; second segment is blue/880Hz.
 ffmpeg(['-f','lavfi','-i','color=c=red:s=32x32:r=15:d=2','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-f','lavfi','-i','color=c=blue:s=32x32:r=15:d=2','-f','lavfi','-i','sine=frequency=880:sample_rate=48000:duration=2','-filter_complex','[0:v][1:a][2:v][3:a]concat=n=2:v=1:a=1[v][a]','-map','[v]','-map','[a]','-c:v','ffv1','-c:a','pcm_s16le',file])
 const start=2.5,seconds=clipDuration(4,start)
 const audio=path.join(dir,'out.ogg')
 ffmpeg([...clipInputArgs(file,start),'-t',String(seconds),'-vn','-c:a','libopus','-b:a','32k','-ar','48000','-ac','1',audio])
 const pcm=ffmpeg(['-i',audio,'-t','0.5','-f','s16le','-ac','1','-ar','48000','-'])
 let crossings=0
 for(let i=2;i<pcm.length;i+=2){if(pcm.readInt16LE(i-2)<0&&pcm.readInt16LE(i)>=0)crossings++}
 assert.ok(crossings>400&&crossings<480,'expected 880Hz, got '+crossings*2+'Hz')
 const image=ffmpeg([...clipInputArgs(file,start),'-t',String(seconds),'-frames:v','1','-vf','format=rgb24','-f','rawvideo','-threads','1','-'])
 assert.ok(image[2]>200&&image[0]<30,'expected blue frame')
 const webp=path.join(dir,'out.webp')
 ffmpeg([...clipInputArgs(file,start),'-t',String(seconds),'-vf','fps=15,scale=64:64','-c:v','libwebp','-q:v','60','-loop','0','-an',webp])
 assert.ok(fs.statSync(webp).size>0)
})

test('intervalo explícito usa a mesma duração para imagem e áudio',()=>{
 const link='https://www.tiktok.com/@central.da.resenha3/video/7710020794163809556?is_from_webapp=1&sender_device=pc'
 assert.deepEqual(parseFigAudioArgs(link+' 18 | 20'),{link,start:18,end:20})
 assert.deepEqual(parseFigAudioArgs('00:18|00:20',{quotedLink:link}),{link,start:18,end:20})
 assert.deepEqual(parseFigAudioArgs('18|20',{hasVideo:true}),{link:undefined,start:18,end:20})
 assert.equal(clipDuration(40,18,10,20),2)
 assert.equal(clipDuration(19,18,10,20),1)
 for(const raw of ['18|18','20|18','18|','|20','18|20|21','18|29','18|abc'])assert.equal(parseFigAudioArgs(raw),null)
})
