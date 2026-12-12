import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isFreshNotify,createGroupMetadataCache,connectionDecision,reconnectDelay,createHealthStore,acquireInstanceLock} from '../runtime-hardening.mjs';

test('somente notify recente é aceito',()=>{
 assert.equal(isFreshNotify('notify',940,1000,60),true);
 assert.equal(isFreshNotify('notify',939,1000,60),false);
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
