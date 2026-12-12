import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOutbox} from '../outbox.mjs';

test('outbox serializa envios e aplica delay com jitter entre mensagens',async()=>{
 let active=0,maxActive=0,time=0;const delays=[];
 const out=createOutbox({sendMessage:async(jid,content)=>{active++;maxActive=Math.max(maxActive,active);await Promise.resolve();active--;return {key:{id:content.id},message:content};},relayMessage:async()=>({}),now:()=>time++,random:()=>1,sleep:async ms=>{delays.push(ms);}});
 await Promise.all([out.sendMessage('g',{id:'1'}),out.sendMessage('g',{id:'2'}),out.sendMessage('g',{id:'3'})]);
 assert.equal(maxActive,1);assert.deepEqual(delays,[650,650]);assert.equal(out.stats.sent,3);
});
test('outbox limita por conversa por hora e por dia',async()=>{
 let now=1000;const out=createOutbox({sendMessage:async(_,m)=>({key:{id:m.id},message:m}),relayMessage:async()=>({}),now:()=>now++,sleep:async()=>{},limits:{minDelayMs:0,maxDelayMs:0,perChatHour:1,perChatDay:2}});
 await out.sendMessage('g',{id:'1'});await assert.rejects(out.sendMessage('g',{id:'2'}),/limite horário/);
 const day=createOutbox({sendMessage:async(_,m)=>({key:{id:m.id},message:m}),relayMessage:async()=>({}),now:()=>now++,sleep:async()=>{},limits:{minDelayMs:0,maxDelayMs:0,perChatHour:5,perChatDay:1}});
 await day.sendMessage('h',{id:'1'});await assert.rejects(day.sendMessage('h',{id:'2'}),/limite diário/);
});
test('reações passam pela fila e pelo delay sem consumir limites da conversa',async()=>{
 let now=1000;const delays=[],sent=[];
 const out=createOutbox({sendMessage:async(jid,content)=>{sent.push(content);return {key:{id:String(sent.length)},message:content};},relayMessage:async()=>({}),now:()=>now++,sleep:async ms=>{delays.push(ms);},random:()=>0,limits:{minDelayMs:25,maxDelayMs:25,perChatHour:1,perChatDay:1}});
 await Promise.all([
  out.sendMessage('g',{react:{text:'❤️',key:{id:'a'}}}),
  out.sendMessage('g',{react:{text:'🔥',key:{id:'b'}}})
 ]);
 assert.equal(sent.length,2);
 assert.deepEqual(delays,[25,25]);
 await out.sendMessage('g',{text:'mensagem normal'});
 await assert.rejects(out.sendMessage('g',{text:'segunda mensagem'}),/limite horário/);
 assert.equal(out.stats.sent,3);
});
test('rate-overlimit pausa a fila seguinte',async()=>{
 let now=1000;const waits=[],pauses=[];let calls=0;
 const out=createOutbox({sendMessage:async()=>{calls++;if(calls===1){const e=Error('rate-overlimit');e.statusCode=429;throw e;}return {key:{id:'ok'},message:{text:'ok'}};},relayMessage:async()=>({}),now:()=>now,sleep:async ms=>{waits.push(ms);now+=ms;},random:()=>0,onPause:p=>pauses.push(p),limits:{minDelayMs:0,maxDelayMs:0,pauseOn429Ms:90000}});
 await assert.rejects(out.sendMessage('g',{text:'x'}),/rate-overlimit/);await out.sendMessage('g',{text:'y'});
 assert.equal(pauses.length,1);assert.equal(waits[0],90000);assert.equal(calls,2);
});
test('cache de saída mantém 500 mensagens por 10 minutos para getMessage',async()=>{
 let now=0;const out=createOutbox({sendMessage:async(_,m)=>({key:{id:m.id},message:m}),relayMessage:async(jid,m,o)=>({key:{id:o.messageId},message:m}),now:()=>now,sleep:async()=>{},limits:{minDelayMs:0,maxDelayMs:0,perChatHour:1000,perChatDay:1000}});
 for(let i=0;i<501;i++)await out.sendMessage('g',{id:String(i),text:'msg'});
 assert.equal(out.getMessage({remoteJid:'g',id:'0'}),undefined);
 assert.deepEqual(out.getMessage({remoteJid:'g',id:'500'}),{id:'500',text:'msg'});
 now=600001;assert.equal(out.getMessage({remoteJid:'g',id:'500'}),undefined);
 await out.relayMessage('g',{conversation:'relayed'},{messageId:'relay-1'});
 assert.deepEqual(out.getMessage({remoteJid:'g',id:'relay-1'}),{conversation:'relayed'});
});
test('outbox bloqueia conversa sem permissão de sessão e transforma stickers',async()=>{
 const sent=[];const out=createOutbox({sendMessage:async(_,c)=>{sent.push(c);return {key:{id:'1'},message:c};},relayMessage:async()=>({}),canSend:jid=>jid==='allowed',transformContent:c=>({...c,sticker:'branded'}),sleep:async()=>{},limits:{minDelayMs:0,maxDelayMs:0}});
 await assert.rejects(out.sendMessage('blocked',{text:'no'}),/silencio/);
 await out.sendMessage('allowed',{sticker:Buffer.from('x')});
 assert.equal(sent[0].sticker,'branded');
});
