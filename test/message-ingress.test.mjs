import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isFreshNotify} from '../message-ingress.mjs';
test('somente notify com timestamp recente é aceito',()=>{
 assert.equal(isFreshNotify('notify',940,1000,60),true);
 assert.equal(isFreshNotify('notify',939,1000,60),false);
 assert.equal(isFreshNotify('notify',1006,1000,60),false);
 assert.equal(isFreshNotify('append',1000,1000,60),false);
 assert.equal(isFreshNotify('history',1000,1000,60),false);
 assert.equal(isFreshNotify('notify',undefined,1000,60),false);
});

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
