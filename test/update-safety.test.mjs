import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createUpdateSafety,failedTests,normalizeGitOutput,testEnvironment} from '../update-safety.mjs'

const before='a'.repeat(40),after='b'.repeat(40)
function setup({dirty='',testError=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bot-update-safety-'))
 const configFile=path.join(dir,'config.json'),stateFile=path.join(dir,'auth','update-pending.json')
 fs.writeFileSync(configFile,'local config\n')
 let head=before,status=dirty,fetches=0,resets=0,installs=0,stashSha='',savedSource=''
 const git=async(...args)=>{
  if(args[0]==='branch')return 'main'
  if(args[0]==='status')return status
  if(args[0]==='fetch'){fetches++;return ''}
  if(args[0]==='rev-parse'&&args[1]==='HEAD')return head
  if(args[0]==='rev-parse'&&args[1]==='FETCH_HEAD')return after
  if(args[0]==='rev-list')return head===after?'0 0':'0 1'
  if(args[0]==='stash'&&args[1]==='list')return stashSha
  if(args[0]==='stash'&&args[1]==='push'){
   savedSource=status.split(/\r?\n/).filter(line=>['bot.mjs','paneleiro.mjs'].includes(line.slice(3))).join('\n')
   status=status.split(/\r?\n/).filter(line=>!['bot.mjs','paneleiro.mjs'].includes(line.slice(3))).filter(Boolean).join('\n')
   stashSha='c'.repeat(40);return ''
  }
  if(args[0]==='stash'&&args[1]==='apply'){status=[savedSource,status].filter(Boolean).join('\n');return ''}
  if(args[0]==='merge'){head=after;return ''}
  if(args[0]==='reset'){head=args[2];resets++;return ''}
  throw Error('git inesperado: '+args.join(' '))
 }
 const install=async()=>{installs++},runTests=async()=>{if(testError)throw Object.assign(Error('teste falhou'),{stdout:'✔ certo (1ms)\n✖ quebrado (2.5ms)\n✖ failing tests:\n✖ quebrado (2.5ms)\n'})}
 const makeSafety=()=>createUpdateSafety({git,configFile,stateFile,install,runTests})
 const safety=makeSafety()
 return {dir,configFile,stateFile,safety,makeSafety,git,get head(){return head},set head(v){head=v},get fetches(){return fetches},get resets(){return resets},get installs(){return installs},get status(){return status},set status(v){status=v}}
}

test('git status normalization preserves porcelain columns and the first path character',async t=>{
 assert.equal(normalizeGitOutput(' M hiyuki/database/config.json\r\n'),' M hiyuki/database/config.json')
 const x=setup({dirty:normalizeGitOutput(' M hiyuki/database/config.json\r\n')});t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 const result=await x.safety.prepare()
 assert.equal(result.updated,true)
 assert.equal(x.head,after)
})

test('update backs up host-specific source edits and applies main without deleting them',async t=>{
 const x=setup({dirty:' M bot.mjs\n M paneleiro.mjs'});t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 const result=await x.safety.prepare()
 assert.equal(result.updated,true)
 assert.equal(x.head,after)
 assert.equal(x.safety.pending.stashSha,'c'.repeat(40))
 assert.equal(x.status,'')
 assert.equal(x.safety.confirm(after.slice(0,8)),true)
 assert.equal(x.head,after)
})

test('successful update records the candidate until connection confirmation',async t=>{
 const x=setup();t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 const result=await x.safety.prepare()
 assert.equal(result.updated,true)
 assert.equal(x.safety.matches(after.slice(0,8)),true)
 assert.equal(fs.existsSync(x.stateFile),true)
 assert.equal(x.safety.confirm(after.slice(0,8)),true)
 assert.equal(fs.existsSync(x.stateFile),false)
})

test('failed preflight restores the prior revision and local config',async t=>{
 const x=setup({dirty:' M hiyuki/database/config.json',testError:true});t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 await assert.rejects(x.safety.prepare(),/voltei à versão anterior/)
 assert.equal(x.head,before)
 assert.equal(x.resets,1)
 assert.equal(x.installs,2)
 assert.equal(fs.readFileSync(x.configFile,'utf8'),'local config\n')
 assert.equal(fs.existsSync(x.stateFile),false)
})

test('failed preflight names the stage and the broken tests',async t=>{
 const x=setup({testError:true});t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 await assert.rejects(x.safety.prepare(),error=>{
  assert.equal(error.reason,'Falha ao rodar os testes. Testes que falharam: quebrado. Voltei à versão anterior.')
  assert.match(error.stdout,/quebrado/)
  return true
 })
 assert.deepEqual(failedTests('ok 1 - a\nnot ok 2 - b\n'),['b'])
})

test('update tests never receive bot settings or credentials',()=>{
 assert.deepEqual(testEnvironment({Path:'x',HOME:'/h',LC_ALL:'C',BOT_SUPABASE_KEY:'s',BOT_OFFICIAL_GROUP_ID:'1@g.us',OLLAMA_MODEL:'m',AI_ENABLED:'true'}),{Path:'x',HOME:'/h',LC_ALL:'C'})
})

test('rollback refuses to overwrite tracked edits made after update',async t=>{
 const x=setup();t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 await x.safety.prepare()
 x.status=' M bot.mjs'
 await assert.rejects(x.safety.rollback(),/alterações rastreadas feitas após a atualização/)
 assert.equal(x.head,after)
 assert.equal(x.resets,0)
})

test('an interrupted preflight is rerun before startup confirms the update',async t=>{
 const x=setup();t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 x.head=after
 fs.mkdirSync(path.dirname(x.stateFile),{recursive:true})
 fs.writeFileSync(x.stateFile,JSON.stringify({before,after,configBackup:fs.readFileSync(x.configFile).toString('base64'),tested:false}))
 const resumed=x.makeSafety()
 const result=await resumed.resumePreflight()
 assert.deepEqual(result,{tested:true,rolledBack:false})
 assert.equal(resumed.pending.tested,true)
 assert.equal(x.installs,1)
})

test('rollback restores stashed host-specific source edits and local config',async t=>{
 const x=setup({dirty:' M bot.mjs\n M paneleiro.mjs\n M hiyuki/database/config.json'});t.after(()=>fs.rmSync(x.dir,{recursive:true,force:true}))
 await x.safety.prepare()
 assert.equal(x.status,' M hiyuki/database/config.json')
 const result=await x.safety.rollback()
 assert.equal(result.rolledBack,true)
 assert.equal(x.head,before)
 assert.match(x.status,/ M bot.mjs/)
 assert.match(x.status,/ M paneleiro.mjs/)
 assert.match(x.status,/hiyuki\/database\/config\.json/)
 assert.equal(fs.readFileSync(x.configFile,'utf8'),'local config\n')
})
