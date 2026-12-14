import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isFreshNotify,createGroupMetadataCache,connectionDecision,reconnectDelay,createHealthStore,acquireInstanceLock} from '../runtime-hardening.mjs';

test('somente notify recente é aceito',()=>{
 assert.equal(isFreshNotify('notify',940,1000,60),true);
 assert.equal(isFreshNotify('notify',939,1000,60),false);
 assert.equal(isFreshNotify('notify',1005,1000,60),true);
 assert.equal(isFreshNotify('notify',1006,1000,60),false);
 assert.equal(isFreshNotify('append',1000,1000,60),false);
 assert.equal(isFreshNotify('notify',undefined,1000,60),false);
});
test('cache de metadados usa TTL e invalidação',async()=>{
 let now=0,calls=0;
 const cache=createGroupMetadataCache({ttlMs:100,maxEntries:2,now:()=>now});
 const load=async()=>({participants:[++calls]});
 assert.equal((await cache.get('g',load)).participants[0],1);
 assert.equal((await cache.get('g',load)).participants[0],1);
 now=101;assert.equal((await cache.get('g',load)).participants[0],2);
 cache.invalidate('g');assert.equal((await cache.get('g',load)).participants[0],3);
});
test('decisão de desconexão distingue paragem, restart e retry',()=>{
 const reasons={loggedOut:401,connectionReplaced:440,badSession:500,multideviceMismatch:411,restartRequired:515};
 assert.equal(connectionDecision(401,reasons),'stop-logged-out');
 assert.equal(connectionDecision(440,reasons),'stop-replaced');
 assert.equal(connectionDecision(500,reasons),'stop-bad-session');
 assert.equal(connectionDecision(500,reasons,'Stream Errored (ack)'),'retry');
 assert.equal(connectionDecision(500,reasons,'Stream Errored (conflict)'),'stop-bad-session');
 assert.equal(connectionDecision(411,reasons),'stop-md-mismatch');
 assert.equal(connectionDecision(515,reasons),'restart');
 assert.equal(connectionDecision(408,reasons),'retry');
 assert.equal(connectionDecision(undefined,{badSession:undefined}),'retry');
});
test('backoff exponencial tem jitter limitado',()=>{
 assert.equal(reconnectDelay(1,{baseMs:5000,maxMs:300000,random:()=>0}),4000);
 assert.equal(reconnectDelay(2,{baseMs:5000,maxMs:300000,random:()=>1}),12000);
 assert.equal(reconnectDelay(20,{baseMs:5000,maxMs:10000,random:()=>0.5}),10000);
});
test('health mantém somente as últimas dez desconexões e grava JSON',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-health-'));
 try{
  let n=0;const file=path.join(dir,'health.json'),health=createHealthStore(file,{now:()=>String(++n)});
  for(let i=0;i<12;i++)health.recordDisconnect({code:i,reason:'reason-'+i});
  const saved=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(saved.disconnects.length,10);assert.equal(saved.disconnects[0].code,2);assert.equal(saved.disconnects.at(-1).code,11);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('lock impede segunda instância e libera apenas o próprio PID',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-lock-')),file=path.join(dir,'instance.lock');
 try{
  const first=acquireInstanceLock(file,{pid:12345,kill:()=>{}});
  assert.throws(()=>acquireInstanceLock(file,{pid:12346,kill:()=>{}}),/Outra instância/);
  first.release();assert.doesNotThrow(()=>acquireInstanceLock(file,{pid:12346,kill:()=>{}}).release());
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('lock inclui hostname e heartbeat e atualiza sem perder propriedade',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-heartbeat-')),file=path.join(dir,'instance.lock');
 let now=1000, tick;
 try {
  const lock=acquireInstanceLock(file,{pid:222,hostname:'container-a',now:()=>now,getProcessStartToken:()=> 'start-a',setIntervalFn:fn=>(tick=fn,{unref(){}}),clearIntervalFn:()=>{}});
  let saved=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(saved.hostname,'container-a');assert.equal(saved.processStartToken,'start-a');assert.equal(saved.heartbeatAt,1000);
  now=16000;tick();saved=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(saved.heartbeatAt,16000);
  lock.release();assert.equal(fs.existsSync(file),false);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('lock recupera heartbeat morto, container reiniciado e PID reaproveitado',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-stale-lock-')),file=path.join(dir,'instance.lock');
 const noopInterval=()=>({unref(){}}),noopClear=()=>{};
 try {
  const first=acquireInstanceLock(file,{pid:333,hostname:'container-a',now:()=>1000,getProcessStartToken:()=> 'start-a',setIntervalFn:noopInterval,clearIntervalFn:noopClear});
  first.release();
  fs.writeFileSync(file,JSON.stringify({pid:333,hostname:'container-a',startedAt:new Date(0).toISOString(),heartbeatAt:1000,processStartToken:'start-a',lockId:'dead'}));
  assert.doesNotThrow(()=>acquireInstanceLock(file,{pid:444,hostname:'container-a',now:()=>62001,kill:()=>{},getProcessStartToken:()=> 'start-b',setIntervalFn:noopInterval,clearIntervalFn:noopClear}).release());
  fs.writeFileSync(file,JSON.stringify({pid:333,hostname:'container-a',startedAt:new Date(0).toISOString(),heartbeatAt:70000,processStartToken:'old',lockId:'reused'}));
  assert.doesNotThrow(()=>acquireInstanceLock(file,{pid:444,hostname:'container-a',now:()=>70001,kill:()=>{},getProcessStartToken:pid=>pid===333?'new':'self',setIntervalFn:noopInterval,clearIntervalFn:noopClear}).release());
  fs.writeFileSync(file,JSON.stringify({pid:333,hostname:'container-old',startedAt:new Date(0).toISOString(),heartbeatAt:70000,processStartToken:'old',lockId:'container'}));
  assert.doesNotThrow(()=>acquireInstanceLock(file,{pid:444,hostname:'container-new',now:()=>70001,kill:()=>{},getProcessStartToken:()=> 'old',setIntervalFn:noopInterval,clearIntervalFn:noopClear}).release());
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});


test('health conta e registra mensagens antigas descartadas',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-old-messages-'));
 try {
  const file=path.join(dir,'health.json'),health=createHealthStore(file,{now:()=> '2026-12-12T00:00:00.000Z'});
  health.recordOldMessageDiscard({timestamp:900,nowSeconds:1000,maxAgeSeconds:60});
  health.recordOldMessageDiscard({timestamp:800,nowSeconds:1000,maxAgeSeconds:60});
  const saved=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(saved.discardedOldMessages,2);
  assert.equal(saved.lastOldMessageDiscard.timestamp,800);
  assert.equal(saved.lastOldMessageDiscard.ageSeconds,200);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
