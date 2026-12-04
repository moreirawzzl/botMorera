import test from 'node:test';import assert from 'node:assert/strict';
import {selfTarget,selfSlot} from '../self-target.mjs';
const sender='5511999999999@s.whatsapp.net'
const ctx=(raw,context)=>({sender,isGroup:true,args:raw.split(/\s+/),q:raw,rawArgs:raw,info:{key:{id:'test',remoteJid:'123@g.us'},message:context?{extendedTextMessage:{text:'.cmd '+raw,contextInfo:context}}:{conversation:'.cmd '+raw}}})
test('chamada preserves nickname and adapts mentions without changing original event',()=>{
 const c=ctx('membro eu Morera da Silva'),r=selfTarget('chamadaadd',c).ctx
 assert.equal(r.rawArgs,'membro @5511999999999 Morera da Silva')
 assert.deepEqual(r.info.message.extendedTextMessage.contextInfo.mentionedJid,[sender])
 assert.equal(c.info.message.conversation,'.cmd membro eu Morera da Silva')
 assert.equal(r.info.key,c.info.key)
});
test('numeric arguments remain numeric and self resolves in supported target slots',()=>{
 for(const [cmd,raw,index] of [['addaura','eu 500',0],['tiraraura','eu 500',0],['addpontocorno','10 eu',1],['tirarpontocorno','10 eu',1],['tirarpontocorno','eu 10',0],['addpontos','eu 5',0],['perfil','EU',0],['limites','eu comandos 20',0],['premium','add eu',1],['chamadadel','membro eu',1]]){assert.equal(selfSlot(cmd,raw.split(' ')),index);assert.equal(selfTarget(cmd,ctx(raw)).ctx.args[index],'@5511999999999')}
});
test('text inputs and non-target positions never change',()=>{
 for(const [cmd,raw] of [['pesquisar','eu sou'],['frase','eu'],['regras','eu'],['statusgrupo','eu'],['lembrete','eu 10'],['chamadaadd','membro @123 eu'],['limites','@123 bloquear eu'],['premium','list eu']]){const c=ctx(raw);assert.equal(selfTarget(cmd,c).ctx,c)}
});
test('explicit self cannot accidentally act on another mentioned or quoted user',()=>{
 const conflict=selfTarget('ban',ctx('eu',{mentionedJid:['123@lid']}));assert.match(conflict.error,/não os dois/)
 const r=selfTarget('perfil',ctx('eu',{participant:'123@lid',quotedMessage:{conversation:'hi'}})).ctx
 assert.equal(r.info.message.extendedTextMessage.contextInfo.participant,undefined)
 assert.deepEqual(r.info.message.extendedTextMessage.contextInfo.mentionedJid,[sender])
});
test('self challenges are rejected and no JID is fabricated',()=>{
 for(const cmd of ['corno','roubar','velha','batalha','duelojjk'])assert.match(selfTarget(cmd,ctx('eu')).error,/outro jogador/)
 assert.ok(selfTarget('perfil',{...ctx('eu'),sender:'invalid'}).error)
});

