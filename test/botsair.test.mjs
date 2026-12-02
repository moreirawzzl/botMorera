import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),cmd=require('../hiyuki/plugins/dono/sair.js');
const jid='123@g.us',pause=async()=>{};
test('only owner can request exit and only from current group',async()=>{
 const calls=[], c={columbina:{groupLeave:async j=>calls.push(j),groupFetchAllParticipating:async()=>({'456@g.us':{}})},from:jid,reply:async()=>{},isGroup:true,isDono:false};
 await cmd.execute(c);await cmd.execute({...c,isDono:true,isGroup:false});assert.deepEqual(calls,[]);
 await cmd.execute({...c,isDono:true});assert.deepEqual(calls,[jid]);assert.ok(cmd.aliases.includes('botsair'))
});
test('failed farewell does not prevent departure',async()=>{
 let calls=0;await cmd.execute({columbina:{groupLeave:async()=>{calls++},groupFetchAllParticipating:async()=>({})},from:jid,reply:async()=>{throw Error('send')},isGroup:true,isDono:true});assert.equal(calls,1)
});
test('retry once when membership persists, then confirm',async()=>{
 let calls=0;const result=await cmd.leaveVerified({groupLeave:async()=>{calls++},groupFetchAllParticipating:async()=>calls===1?{[jid]:{}}:{}},jid,pause);
 assert.equal(result.ok,true);assert.equal(calls,2)
});
test('does not claim success when still a member',async()=>{
 let calls=0;const result=await cmd.leaveVerified({groupLeave:async()=>{calls++},groupFetchAllParticipating:async()=>({[jid]:{}})},jid,pause);
 assert.equal(result.ok,false);assert.equal(calls,2)
});
test('inventory errors never imply success and do not trigger blind retries',async()=>{
 let calls=0;const result=await cmd.leaveVerified({groupLeave:async()=>{calls++},groupFetchAllParticipating:async()=>{throw Error('offline')}},jid,pause);
 assert.equal(result.ok,false);assert.equal(calls,1)
});

test('rate limit stops exit verification retries',async()=>{
 let leaves=0,checks=0;const result=await cmd.leaveVerified({groupLeave:async()=>{leaves++},paneleiroInventory:async()=>{checks++;throw Object.assign(Error('rate-overlimit'),{code:'INVENTORY_COOLDOWN'})}},jid,pause);
 assert.equal(result.ok,false);assert.equal(leaves,1);assert.equal(checks,1)
});
