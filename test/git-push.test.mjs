import test from 'node:test'
import assert from 'node:assert/strict'
import {createGitPublisher} from '../git-push.mjs'

function fakeGit({status=' M bot.mjs\n M hiyuki/database/config.json',behind=0,ahead=0,branch='main',stashBackup=false}={}){
 const calls=[]
 let staged=[]
 let committed=false
 let pushed=false,stashApplied=false,stashDropped=false
 const git=async(...args)=>{
  calls.push(args)
  if(args[0]==='branch')return branch
  if(args[0]==='fetch')return ''
  if(args[0]==='rev-list')return ahead+' '+behind
  if(args[0]==='status')return status
  if(args[0]==='stash'&&args[1]==='list')return stashBackup?'stash@{0}\t'+'c'.repeat(40)+'\tOn main: bot-paneleiro-auto-update-local-backup':''
  if(args[0]==='stash'&&args[1]==='apply'){stashApplied=true;status=' M bot.mjs\n M hiyuki/database/config.json';return ''}
  if(args[0]==='stash'&&args[1]==='drop'){stashDropped=true;return ''}
  if(args[0]==='diff'&&args[1]==='--cached')return staged.join('\n')
  if(args[0]==='add'){staged=args.slice(2);return ''}
  if(args.includes('commit')){committed=true;return ''}
  if(args[0]==='push'){pushed=true;return ''}
  if(args[0]==='rev-parse')return 'abcdef12'
  throw Error('Comando git inesperado: '+args.join(' '))
 }
 return {git,calls,get staged(){return staged},get committed(){return committed},get pushed(){return pushed},get stashApplied(){return stashApplied},get stashDropped(){return stashDropped}}
}

test('push commits only source files and never stages the server config',async()=>{
 const x=fakeGit()
 const publish=createGitPublisher({git:x.git})
 const result=await publish({message:'Corrige comandos'})
 assert.equal(result.ok,true)
 assert.equal(result.pushed,true)
 assert.equal(result.skippedConfig,true)
 assert.deepEqual(x.staged,['bot.mjs'])
 assert.equal(x.committed,true)
 assert.equal(x.pushed,true)
 assert.ok(!x.calls.some(args=>args[0]==='add'&&args.includes('hiyuki/database/config.json')))
 assert.ok(x.calls.some(args=>args[0]==='push'&&args[1]==='origin'&&args[2]==='HEAD:refs/heads/main'))
})

test('refuses to push from another branch or when main is behind',async()=>{
 const wrongBranch=fakeGit({branch:'feature/test'})
 assert.deepEqual(await createGitPublisher({git:wrongBranch.git})(),{ok:false,reason:'branch'})
 const behind=fakeGit({behind:2})
 assert.deepEqual(await createGitPublisher({git:behind.git})(),{ok:false,reason:'behind',ahead:0,behind:2})
 assert.equal(behind.pushed,false)
})

test('refuses unknown files or unsafe staged changes',async()=>{
 const unknown=fakeGit({status:' M .env'})
 await assert.rejects(createGitPublisher({git:unknown.git})(),/lista segura/)
 const staged=fakeGit({status:' M bot.mjs'})
 staged.git=async(...args)=>{
  staged.calls.push(args)
  if(args[0]==='branch')return 'main'
  if(args[0]==='fetch')return ''
  if(args[0]==='rev-list')return '0 0'
  if(args[0]==='status')return ' M bot.mjs'
  if(args[0]==='diff')return 'hiyuki/database/config.json'
  throw Error('Unexpected git')
 }
 assert.deepEqual(await createGitPublisher({git:staged.git})(),{ok:false,reason:'staged'})
})


test('push restores the named backup created by atualizar and publishes only source files',async()=>{
 const x=fakeGit({status:' M hiyuki/database/config.json',stashBackup:true})
 const result=await createGitPublisher({git:x.git})({message:'Publica backup local'})
 assert.equal(result.ok,true)
 assert.equal(result.pushed,true)
 assert.equal(result.skippedConfig,true)
 assert.equal(x.stashApplied,true)
 assert.equal(x.stashDropped,true)
 assert.deepEqual(x.staged,['bot.mjs'])
 assert.equal(x.pushed,true)
})
