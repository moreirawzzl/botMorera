import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{applyDuel}=require('../hiyuki/arquivos/js/rankingCorno');
const a='1@lid',b='2@lid',g='123@g.us',now=1_000_000;
test('success adds exactly one to target and preserves existing scores',()=>{
 const d={[g]:{[a]:4,[b]:7}},r=applyDuel(d,g,a,b,now,0);
 assert.equal(r.success,true);assert.equal(r.recipient,b);assert.equal(r.attacker,4);assert.equal(r.target,8);
 assert.equal(d[g][a],4);assert.equal(d[g][b],8)
});
test('failure adds exactly one to attacker, no subtraction',()=>{
 const d={[g]:{[a]:4,[b]:7}},r=applyDuel(d,g,a,b,now,1);
 assert.equal(r.success,false);assert.equal(r.recipient,a);assert.equal(r.attacker,5);assert.equal(r.target,7)
});
test('cooldown per caller and group, self blocked',()=>{
 const d={};assert.ok(applyDuel(d,g,a,a,now,0).error);
 applyDuel(d,g,a,b,now,0);assert.equal(applyDuel(d,g,a,b,now+1,1).error,'cooldown');
 assert.equal(applyDuel(d,g,b,a,now+1,0).success,true);
 assert.equal(applyDuel(d,'999@g.us',a,b,now+1,0).success,true);
 assert.equal(applyDuel(d,g,a,b,now+300000,1).success,false)
});
