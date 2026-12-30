const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process')
const shazam=require('../hiyuki/plugins/cmds-aleatorios/shazam')
const yt=require('../hiyuki/plugins/cmds-aleatorios/youtube')
test('youtube alias uses the existing play implementation',()=>{assert.equal(yt.name,'play');assert.ok(yt.aliases.includes('youtube'))})
test('AudD distinguishes no match from auth error, preserving error code without token',async()=>{
 assert.equal(await shazam.recognize(Buffer.from('fixture'),'private',async()=>Response.json({status:'success',result:null})),null)
 await assert.rejects(shazam.recognize(Buffer.from('fixture'),'private',async()=>Response.json({status:'error',error:{error_code:900,error_message:'private'}})),{code:'AUDD_900'})
 assert.match(shazam.errorReply({code:'AUDD_900'},'consultar AudD','.'),/AUDD_API_TOKEN/)
 assert.match(shazam.resultText({title:'Track',artist:'Artist',song_link:'https://lis.tn/Test'}),/lis\.tn/)
})
test('can select another timestamp and validates remaining audio',()=>{
 assert.equal(shazam.parseOffset('1:20'),80)
 assert.equal(shazam.parseOffset(''),null)
 assert.ok(Number.isNaN(shazam.parseOffset('huh')))
 assert.equal(shazam.selectOffset(40,null),14)
 assert.equal(shazam.selectOffset(30,0),0)
 assert.throws(()=>shazam.selectOffset(5,4),{code:'BAD_OFFSET'})
})
test('accepts an MP3 document and rejects hidden view-once wrappers',()=>{
 const normalize=x=>x,doc={documentMessage:{mimetype:'audio/mpeg'}}
 assert.equal(shazam.extract({extendedTextMessage:{contextInfo:{quotedMessage:doc}}},normalize).type,'document')
 assert.equal(shazam.extract({documentMessage:{mimetype:'application/pdf'}},normalize),null)
 assert.equal(shazam.extract({ephemeralMessage:{message:{viewOnceMessageV2:{message:{videoMessage:{}}}}}},normalize),null)
})
test('real FFmpeg creates a nonempty 12-second MP3 sample starting at an offset',t=>{
 if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('ffmpeg unavailable')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'music-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const src=path.join(dir,'audio.wav'),out=path.join(dir,'clip.mp3')
 const synth=spawnSync('ffmpeg',['-y','-v','error','-f','lavfi','-i','sine=frequency=440:duration=30',src]);assert.equal(synth.status,0,String(synth.stderr))
 const convert=spawnSync('ffmpeg',['-y','-v','error',...shazam.clipArgs(src,out,12)])
 assert.equal(convert.status,0,String(convert.stderr));assert.ok(fs.statSync(out).size>1000)
 const probe=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',out],{encoding:'utf8'})
 assert.ok(Math.abs(Number(probe.stdout.trim())-12)<0.2)
})
// Hosting panels often mount /tmp with noexec, so the fake yt-dlp cannot run there.
function canExecuteIn(dir){
 const probe=path.join(dir,'probe')
 fs.writeFileSync(probe,'#!/bin/sh\nexit 0\n',{mode:0o700})
 return spawnSync(probe).status===0
}
test('local mocked YouTube auth refusal produces official link and no retry',async t=>{
 if(process.platform==='win32')return t.skip('POSIX fixture')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yt-refused-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 if(!canExecuteIn(dir))return t.skip('temporary directory is noexec')
 const exe=path.join(dir,'yt-dlp'),log=path.join(dir,'calls'),cookie=path.join(dir,'cookies.txt')
 fs.writeFileSync(cookie,'# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tVISITOR_INFO1_LIVE\tfake\n')
 fs.writeFileSync(exe,'#!/bin/sh\nprintf "%s\\n" "$@" >> "$TEST_YT_LOG"\necho "ERROR: Sign in to confirm you’re not a bot" >&2\nexit 1\n',{mode:0o700})
 const keys=['YTDLP_PATH','YTDLP_COOKIES_FILE','YTDLP_COOKIES_BASE64','TEST_YT_LOG'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));t.after(()=>{for(const k of keys)if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]})
 process.env.YTDLP_PATH=exe;process.env.YTDLP_COOKIES_FILE=cookie;delete process.env.YTDLP_COOKIES_BASE64;process.env.TEST_YT_LOG=log
 const replies=[];await yt.execute({q:'https://www.youtube.com/watch?v=abcdefghijk',from:'x',sender:'y',prefix:'.',reply:async x=>replies.push(x)})
 const calls=fs.readFileSync(log,'utf8')
 assert.equal((calls.match(/--js-runtimes/g)||[]).length,1)
 assert.match(calls,/--cookies/);assert.match(replies.at(-1),/https:\/\/www.youtube.com\/watch\?v=abcdefghijk/)
})

test('loads YouTube cookies from a Base64 hosting secret without logging their contents',async t=>{
 if(process.platform==='win32')return t.skip('POSIX fixture')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yt-base64-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 if(!canExecuteIn(dir))return t.skip('temporary directory is noexec')
 const exe=path.join(dir,'yt-dlp'),log=path.join(dir,'calls')
 fs.writeFileSync(exe,'#!/bin/sh\nprintf "%s\\n" "$@" >> "$TEST_YT_LOG"\necho "ERROR: Sign in to confirm you’re not a bot" >&2\nexit 1\n',{mode:0o700})
 const cookie=Buffer.from('# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tLOGIN_INFO\tsession-value\n.youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tsecret-value\n').toString('base64')
 const keys=['YTDLP_PATH','YTDLP_COOKIES_FILE','YTDLP_COOKIES_BASE64','TEST_YT_LOG'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));t.after(()=>{for(const k of keys)if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]})
 process.env.YTDLP_PATH=exe;delete process.env.YTDLP_COOKIES_FILE;process.env.YTDLP_COOKIES_BASE64=cookie;process.env.TEST_YT_LOG=log
 const replies=[];await yt.execute({q:'https://www.youtube.com/watch?v=abcdefghijk',from:'x',sender:'y',prefix:'.',reply:async x=>replies.push(x)})
 const calls=fs.readFileSync(log,'utf8')
 assert.match(calls,/--cookies/)
 assert.doesNotMatch(calls,/session-value|secret-value/)
 assert.match(replies.at(-1),/sessão configurada foi recusada/)
})
