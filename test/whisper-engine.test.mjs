import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {createEngine,candidates}=require('../hiyuki/arquivos/js/whisper-engine.js')
test('Linux does not use Windows launcher',()=>assert.deepEqual(candidates('linux',{}),[['python3',[]],['python',[]]]))
test('Windows Python launcher and override',()=>assert.deepEqual(candidates('win32',{WHISPER_PYTHON:'custom'})[0],['custom',[]]))
test('first execution provisions venv, installs once and runs worker',async()=>{
 let ready=false;const calls=[]
 const e=createEngine({platform:'linux',env:{},dir:'/fake',mkdir:()=>{},run:async(exe,args)=>{calls.push([exe,args]);if(args[0]==='-c'&&!ready)throw Error('missing');if(args[1]==='pip')ready=true}})
 await e.transcribe('audio.ogg','out.txt','auto');await e.transcribe('audio2.ogg','out2.txt','pt')
 assert.equal(calls.filter(([,a])=>a[1]==='pip').length,1)
 assert.equal(calls.filter(([,a])=>a[1]==='venv').length,1)
 assert.equal(calls.at(-1)[1][3],'pt')
})
test('failed installation can retry and has actionable stage',async()=>{
 let allow=false;const e=createEngine({platform:'linux',env:{},dir:'/fake',mkdir:()=>{},run:async(exe,args)=>{if(!allow)throw Error('missing')}})
 await assert.rejects(e.prepare(),{stage:'python'});allow=true;assert.equal(await e.prepare(),'/fake/bin/python')
})
test('existing installation reused without pip',async()=>{
 const calls=[];const e=createEngine({platform:'linux',env:{},dir:'/fake',mkdir:()=>{},run:async(exe,args)=>calls.push(args)})
 await e.transcribe('audio.ogg','out.txt','pt');assert.equal(calls.length,2)
})
