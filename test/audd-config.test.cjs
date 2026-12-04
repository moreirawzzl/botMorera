const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {resolveAuddSettings,recognize}=require('../hiyuki/plugins/cmds-aleatorios/shazam')
function file(t,contents){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audd-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const p=path.join(dir,'.env');if(contents!==undefined)fs.writeFileSync(p,contents);return p}
test('explicit local .env wins over a stale inherited token',t=>{
 const p=file(t,'AUDD_API_TOKEN="new-test-key"\nAUDD_DAILY_LIMIT=15\n')
 const c=resolveAuddSettings({file:p,env:{AUDD_API_TOKEN:'old-test-key',AUDD_DAILY_LIMIT:'1'}})
 assert.deepEqual(c,{token:'new-test-key',limit:15,source:'.env',conflict:true,fileStatus:'lido'})
})
test('environment variables work when no local file exists',t=>{
 const p=file(t);const c=resolveAuddSettings({file:p,env:{AUDD_API_TOKEN:'injected',AUDD_DAILY_LIMIT:'20'}})
 assert.equal(c.token,'injected');assert.equal(c.source,'variável do processo');assert.equal(c.limit,20);assert.equal(c.conflict,false)
})
test('local empty value explicitly disables integration instead of using old key',t=>{
 const p=file(t,'AUDD_API_TOKEN=\n')
 const c=resolveAuddSettings({file:p,env:{AUDD_API_TOKEN:'old'}})
 assert.equal(c.token,'');assert.equal(c.conflict,true)
})
test('reads updated local token without restart and sends the exact selected value as api_token',async t=>{
 const p=file(t,'AUDD_API_TOKEN=old\n')
 fs.writeFileSync(p,'AUDD_API_TOKEN=new\n')
 const c=resolveAuddSettings({file:p,env:{AUDD_API_TOKEN:'old'}})
 await recognize(Buffer.from('test'),c.token,async(_,opts)=>{assert.equal(opts.body.get('api_token'),'new');return Response.json({status:'success',result:null})})
})
