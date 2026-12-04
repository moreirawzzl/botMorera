const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process')
const {planScan,scanCount,reserveScan,scanAudio,summarizeMatches,scanReply,clipArgs}=require('../hiyuki/plugins/cmds-aleatorios/shazam')
const a={title:'Song A',artist:'Artist A'},b={title:'Song B',artist:'Artist B'}
test('full scan covers every second without gaps or tiny final samples',()=>{
 for(const duration of [3,12,12.01,25,35,36,60,181.2]){
  const plan=planScan(duration)
  assert.equal(plan.length,Math.ceil(duration/12))
  assert.equal(plan[0].offset,0)
  for(let i=0;i<plan.length;i++){
   const p=plan[i];assert.ok(p.length>=3&&p.length<=12+1e-9)
   if(i)assert.ok(Math.abs(plan[i-1].offset+plan[i-1].length-p.offset)<1e-9)
  }
  const last=plan.at(-1);assert.ok(Math.abs(last.offset+last.length-duration)<1e-9)
 }
 assert.deepEqual(planScan(35,20),[{offset:20,length:12}])
 assert.deepEqual(planScan(25,20),[{offset:20,length:5}])
 assert.throws(()=>scanCount(2),{code:'SHORT_AUDIO'})
})
test('budget is reserved atomically and unused requests released after a failure',()=>{
 const budget={used:0,reserved:0}
 const r=reserveScan(budget,5,7)
 assert.ok(r);assert.equal(reserveScan(budget,3,7),null)
 r.attempt();r.attempt()
 assert.deepEqual(budget,{used:2,reserved:3})
 r.release();r.release()
 assert.deepEqual(budget,{used:2,reserved:0})
 assert.ok(reserveScan(budget,5,7));assert.equal(reserveScan(budget,1,7),null)
})
test('later matches are analyzed even after a match is found at the start',async()=>{
 const plan=planScan(36),offsets=[],answers=[a,b,a]
 let attempts=0
 const results=await scanAudio(plan,async p=>{offsets.push(p.offset);return p},async()=>answers.shift(),()=>attempts++)
 assert.deepEqual(offsets,[0,12,24]);assert.equal(attempts,3)
 assert.equal(summarizeMatches(results)[0].offsets.length,2)
 const reply=scanReply(results,36,null,'.');assert.match(reply,/Song A/);assert.match(reply,/Song B/);assert.match(reply,/0:24/);assert.match(reply,/2\/3/)
})
test('one match among many chunks is marked uncertain; no fabricated result on silence',()=>{
 const plan=planScan(36),results=plan.map((p,i)=>({...p,match:i===1?a:null}))
 assert.match(scanReply(results,36,null,'.'),/POSSÍVEL MÚSICA/)
 assert.match(scanReply(results.map(p=>({...p,match:null})),36,null,'.'),/Não encontrei/)
 assert.match(scanReply(plan.map(p=>({...p,match:a})),36,null,'.'),/3\/3/)
})
test('provider errors stop the scan without issuing extra requests',async()=>{
 let attempted=0,prepared=0
 await assert.rejects(scanAudio(planScan(60),async p=>{prepared++;return p},async()=>{throw Object.assign(Error('refused'),{code:'AUDD_900'})},()=>attempted++),{code:'AUDD_900'})
 assert.equal(prepared,1);assert.equal(attempted,1)
})
test('real FFmpeg extracts all 25 seconds into usable distinct clips',t=>{
 if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('ffmpeg unavailable')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shazam-full-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const input=path.join(dir,'audio.wav')
 assert.equal(spawnSync('ffmpeg',['-y','-v','error','-f','lavfi','-i','sine=frequency=440:duration=25',input]).status,0)
 let total=0
 for(const [i,p] of planScan(25).entries()){
  const output=path.join(dir,'clip'+i+'.mp3'),r=spawnSync('ffmpeg',['-y','-v','error',...clipArgs(input,output,p.offset,p.length)])
  assert.equal(r.status,0,String(r.stderr))
  const probe=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',output],{encoding:'utf8'})
  const duration=Number(probe.stdout.trim());assert.ok(Math.abs(duration-p.length)<0.15);total+=duration
 }
 assert.ok(Math.abs(total-25)<0.45)
})
