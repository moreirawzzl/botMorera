import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('transporte nativo só é entregue à outbox e getMessage usa o cache',()=>{
 const bot=fs.readFileSync(new URL('../bot.mjs',import.meta.url),'utf8');
 const outbox=fs.readFileSync(new URL('../outbox.mjs',import.meta.url),'utf8');
 assert.match(bot,/outbox=createOutbox\(/);
 assert.match(bot,/sendMessage:sendOriginal,relayMessage:relayOriginal/);
 assert.match(bot,/sock\.sendMessage=\(jid,content,options\)=>outbox\.sendMessage/);
 assert.match(bot,/sock\.relayMessage=\(jid,message,options\)=>outbox\.relayMessage/);
 assert.match(bot,/getMessage:async key=>outbox\?\.getMessage\(key\)/);
 assert.doesNotMatch(bot,/sendOriginal\s*\(/);
 assert.doesNotMatch(bot,/relayOriginal\s*\(/);
 assert.match(outbox,/sendMessage\(jid,content,options\)/);
 assert.match(outbox,/relayMessage:\(jid,message,options\)=>enqueue/);
 assert.match(outbox,/perChatHour/);
 assert.match(outbox,/perChatDay/);
 assert.match(outbox,/perChatHour:600/);
 assert.match(outbox,/perChatDay:3000/);
 assert.match(outbox,/function isReaction\(payload\)/);
 assert.match(outbox,/countsTowardLimit=!isReaction\(payload\)/);
 assert.match(outbox,/pauseUntil/);
 assert.match(outbox,/cacheMax/);
 assert.match(outbox,/cacheTtlMs/);
});
