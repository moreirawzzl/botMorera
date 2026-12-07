import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,copyFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
test('bridge sends real membership deltas and policy revision without fetching whole WhatsApp inventory',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'panel-live-'));
 const originalFetch=globalThis.fetch,oldUrl=process.env.BOT_PANEL_URL,oldSecret=process.env.BOT_BRIDGE_SECRET;
 let stop;
 try{
  await copyFile(new URL('../panel-agent.mjs',import.meta.url),join(dir,'panel-agent.mjs'));
  process.env.BOT_PANEL_URL='https://example.test';process.env.BOT_BRIDGE_SECRET='a'.repeat(64);
  const payloads=[];
  globalThis.fetch=async(url,options)=>{assert.equal(url.href,'https://example.test/api/bridge/poll');payloads.push(JSON.parse(options.body));return {ok:true,json:async()=>({control:{running:true,revision:0},blocked:[],policies:[],leaveJobs:[]})}};
  const panel=await import(pathToFileURL(join(dir,'panel-agent.mjs')));
  panel.receive({type:'panel-inventory',groups:[{jid:'123@g.us',name:'Grupo'},{jid:'456@g.us',name:'Saiu'}]});
  panel.receive({type:'panel-presence',jid:'456@g.us',present:false});
  panel.receive({type:'panel-policy-applied',revisions:[{jid:'123@g.us',revision:9}]});
  stop=panel.startPanel({getChild:()=>({connected:true,send(){}}),apply(){}});
  await sleep(100);
  assert.deepEqual(payloads[0].membership,['123@g.us']);
  assert.equal(payloads[0].membershipUpdates[0].present,false);
  assert.deepEqual(payloads[0].policyAcks,[{jid:'123@g.us',revision:9}]);
  panel.receive({type:'panel-presence',jid:'789@g.us',present:true,name:'Novo'});
  await sleep(2100);
  assert.equal(payloads[1].inventory,false);
  assert.deepEqual(payloads[1].membershipUpdates,[{jid:'789@g.us',present:true,name:'Novo'}]);
  assert.deepEqual(payloads[1].policyAcks,[]);
 }finally{
  stop?.();globalThis.fetch=originalFetch;
  if(oldUrl===undefined)delete process.env.BOT_PANEL_URL;else process.env.BOT_PANEL_URL=oldUrl;
  if(oldSecret===undefined)delete process.env.BOT_BRIDGE_SECRET;else process.env.BOT_BRIDGE_SECRET=oldSecret;
  await rm(dir,{recursive:true,force:true});
 }
});
