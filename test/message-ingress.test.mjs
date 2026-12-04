import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isLiveMessage} from '../message-ingress.mjs';
test('notify messages retain live handling',()=>assert.equal(isLiveMessage('notify',100,200,300),true));
test('recent append after connection accepted',()=>assert.equal(isLiveMessage('append',201,200,205),true));
test('old append from before connection rejected',()=>assert.equal(isLiveMessage('append',199,200,205),false));
test('same-second append conservatively ignored',()=>assert.equal(isLiveMessage('append',200,200,205),false));
test('history and stale append rejected',()=>{assert.equal(isLiveMessage('history',201,200,205),false);assert.equal(isLiveMessage('append',201,200,300),false);});
test('future or missing timestamps rejected',()=>{assert.equal(isLiveMessage('append',1000,200,205),false);assert.equal(isLiveMessage('append',undefined,200,205),false);});

import {namedRequest} from '../message-ingress.mjs'
test('pedidos ao Paneleiro preservam menções e argumentos',()=>{
 assert.deepEqual(namedRequest('Ei, Paneleiro, abraça a @123'),{command:'abracar',args:'@123'})
 assert.deepEqual(namedRequest('Bot Paneleiro pode tocar a música Nada Pra Fazer'),{command:'play',args:'Nada Pra Fazer'})
 assert.deepEqual(namedRequest('Paneleiro, como tá o tempo em São Paulo?'),{command:'clima',args:'São Paulo'})
 assert.deepEqual(namedRequest('Paneleiro, você gosta de jogos?'),{command:'ia',args:'você gosta de jogos?'})
 assert.equal(namedRequest('Eu pedi pro Paneleiro tocar música'),null)
})

test('Panela reconhece clima com erro de digitação inclusive ao responder à IA',()=>{
 const args='São Bernardo do campo'
 const expected={command:'clima',args}
 assert.deepEqual(namedRequest('panela, qual cima em '+args+'?',true),expected)
 assert.deepEqual(namedRequest('Panela, qual o clima em '+args+'?'),expected)
 assert.deepEqual(namedRequest('qual a temperatura em '+args+'?',true),expected)
 assert.equal(namedRequest('qual cima em '+args+'?'),null)
 assert.equal(namedRequest('O prédio fica lá em cima',true),null)
})
