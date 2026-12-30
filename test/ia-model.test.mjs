// The updater runs the suite without AI_ENABLED; the bot default is off.
process.env.AI_ENABLED='true';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createModelManager,resolveModel,DEFAULT_MODEL,thinkingOptions} from '../ia-model.mjs';
import {createAI} from '../ia-chat.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('migrate retired model even if old env is explicitly populated',()=>{
 assert.equal(resolveModel('qwen2.5:0.5b'),DEFAULT_MODEL);
 assert.equal(resolveModel('qwen2.5:0.5b-instruct'),DEFAULT_MODEL);
 assert.equal(resolveModel(''),DEFAULT_MODEL);
 assert.equal(resolveModel('qwen3:4b'),'qwen3:4b');
 assert.deepEqual(thinkingOptions(DEFAULT_MODEL),{think:false});
 assert.deepEqual(thinkingOptions('gemma3:1b'),{});
});
test('old installed model never satisfies readiness; download is deduplicated',async()=>{
 let resolvePull,installed=false,pulls=0;
 const manager=createModelManager({autoPull:true,model:()=>resolveModel('qwen2.5:0.5b'),request:async(url,opts)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen2.5:0.5b'},...(installed?[{name:DEFAULT_MODEL}]:[])]});
  assert.ok(url.endsWith('/pull'));pulls++;
  assert.deepEqual(JSON.parse(opts.body),{model:DEFAULT_MODEL,stream:false});
  return new Promise(resolve=>{resolvePull=()=>{installed=true;resolve(Response.json({status:'success'}));};});
 }});
 assert.deepEqual(await Promise.all([manager.prepare(),manager.prepare(),manager.prepare()]),['installing','installing','installing']);
 assert.equal(await manager.prepare(),'installing');
 assert.equal(pulls,1);
 resolvePull();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(await manager.prepare(),'ready');
 assert.equal(pulls,1);
});
test('failed pull is throttled, then retries; installed model never downloads',async()=>{
 let time=1000,pulls=0,installed=false;
 const manager=createModelManager({autoPull:true,now:()=>time,model:()=>DEFAULT_MODEL,request:async url=>{
  if(url.endsWith('/tags'))return Response.json({models:installed?[{name:DEFAULT_MODEL}]:[]});
  pulls++;return Response.json({error:'failed'},{status:500});
 }});
 assert.equal(await manager.prepare(),'installing');await new Promise(r=>setImmediate(r));
 assert.equal(await manager.prepare(),'failed');assert.equal(pulls,1);
 time+=301000;assert.equal(await manager.prepare(),'installing');await new Promise(r=>setImmediate(r));assert.equal(pulls,2);
 installed=true;assert.equal(await manager.prepare(),'ready');assert.equal(pulls,2);
});
test('existing enabled group uses new model and does not chat while initial download runs',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-model-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'state.json'),sent=[],chat=[];let installed=false,finish;
 fs.writeFileSync(file,JSON.stringify({groups:['123@g.us'],day:'',used:0}));
 const ai=createAI({file,autoPull:true,model:()=>resolveModel('qwen2.5:0.5b'),request:async(url,opts)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen2.5:0.5b'},...(installed?[{name:DEFAULT_MODEL}]:[])]});
  if(url.endsWith('/pull'))return new Promise(resolve=>{finish=()=>{installed=true;resolve(Response.json({status:'success'}));};});
  chat.push(JSON.parse(opts.body));return Response.json({message:{content:'Dá para tentar!'}});
 }});
 const c={from:'123@g.us',prefix:'.',q:'Qual é a capital da França?',sender:'test',isDono:true,reply:async value=>{sent.push(value);return {key:{id:String(sent.length)}};}};
 await ai.execute(c);assert.match(sent.at(-1),/baixando/);assert.equal(chat.length,0);
 finish();await new Promise(r=>setImmediate(r));
 await ai.execute(c);assert.equal(chat.length,1);assert.equal(chat[0].model,DEFAULT_MODEL);assert.equal(chat[0].think,false);
});
