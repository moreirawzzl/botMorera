import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),cmd=require('../hiyuki/plugins/dono/sair.js');
test('botsair alias preserves old command and exits only current group for owner',async()=>{
 assert.ok(cmd.aliases.includes('botsair'));assert.ok(cmd.aliases.includes('leave'));
 const calls=[], replies=[];
 const c={columbina:{groupLeave:async jid=>calls.push(jid)},from:'123@g.us',reply:async t=>replies.push(t),isGroup:true,isDono:false};
 await cmd.execute(c);assert.equal(calls.length,0);
 await cmd.execute({...c,isDono:true,isGroup:false,from:'123@s.whatsapp.net'});assert.equal(calls.length,0);
 await cmd.execute({...c,isDono:true});assert.deepEqual(calls,['123@g.us']);
});
test('botsair reports leave failure',async()=>{
 const replies=[];
 await cmd.execute({columbina:{groupLeave:async()=>{throw Error('test failure')}},from:'123@g.us',reply:async t=>replies.push(t),isGroup:true,isDono:true});
 assert.match(replies.at(-1),/Não foi possível sair/);
});
