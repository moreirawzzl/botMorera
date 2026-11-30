import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveGameShortcut} from '../game-shortcuts.mjs';
const providers=(...active)=>Object.fromEntries(['velha','truco','blackjack','detetive'].map(g=>[g,{shortcutActive:async()=>active.includes(g)}]));
test('investigar maps to pista',async()=>assert.deepEqual((await resolveGameShortcut({},'investigar',['1'],providers('detetive'))).matches,[{game:'detetive',text:'detetive pista 1'}]));
test('accept resolves only compatible game',async()=>assert.equal((await resolveGameShortcut({},'aceitar',[],providers('truco'))).matches[0].text,'truco aceitar'));
test('ambiguity is retained for explicit choice',async()=>assert.equal((await resolveGameShortcut({},'aceitar',[],providers('velha','truco'))).matches.length,2));
test('no active game does not initiate anything',async()=>assert.equal((await resolveGameShortcut({},'dobrar',[],providers())).matches.length,0));
test('invalid arguments rejected',async()=>assert.equal((await resolveGameShortcut({},'jogar',[],providers('velha'))).usage,true));
