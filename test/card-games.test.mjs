import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const {score}=require('../hiyuki/arquivos/js/blackjack.js');const {strength,handWinner}=require('../hiyuki/arquivos/js/trucoPaulista.js');
const cards=(...r)=>r.map(r=>({r,s:'♣'}));
test('Blackjack adjusts aces and counts face cards',()=>{assert.equal(score(cards('A','K')),21);assert.equal(score(cards('A','A','9')),21);assert.equal(score(cards('A','A','K','9')),21);assert.equal(score(cards('K','Q','2')),22);});
test('Truco Paulista manilha and tie resolution',()=>{const vira={r:'5',s:'♦'};assert.ok(strength({r:'6',s:'♣'},vira)>strength({r:'6',s:'♥'},vira));assert.ok(strength({r:'6',s:'♦'},vira)>strength({r:'3',s:'♣'},vira));assert.equal(handWinner([0,-1],0),0);assert.equal(handWinner([0,1,-1],0),0);assert.equal(handWinner([1,1],0),1);});
