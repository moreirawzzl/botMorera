import {test} from 'node:test'
import assert from 'node:assert/strict'
import {reactionFor,startCommandReaction,sendCommandReaction} from '../command-reactions.mjs'
const m={key:{remoteJid:'123@g.us',id:'abc',participant:'123@s.whatsapp.net'}}
function mock(){const calls=[];return {calls,sendMessage:async(jid,content)=>calls.push({jid,...content})}}
test('every accepted name receives a thematic or fallback reaction',()=>{
 assert.equal(reactionFor('yt-test-new'),'🤖')
 assert.equal(reactionFor('shazam'),'🎵')
 assert.equal(reactionFor('figaudio'),'🎨')
 assert.equal(reactionFor('atendimento'),'💬')
 assert.equal(reactionFor('suporte'),'💬')
 assert.equal(reactionFor('adotarpet'),'🐾')
 assert.equal(reactionFor('hidetag'),'🛡️')
 assert.equal(reactionFor('rastreio'),'📦')
 assert.equal(reactionFor('saude'),'🔧')
 assert.equal(reactionFor('statusbot'),'🔧')
 assert.equal(reactionFor('removeraura'),'💰')
 assert.equal(reactionFor('hack'),'🛒')
 for(const name of ['tirarpontocorno','tirarcorno','tirarpontoscorno','removercorno'])assert.equal(reactionFor(name),'🐂')
})
test('completion leaves the reaction in place, with no empty text',async()=>{
 const sock=mock();const finish=startCommandReaction(sock,m,'play');await finish();await finish()
 assert.deepEqual(sock.calls,[{jid:m.key.remoteJid,react:{text:'🎵',key:m.key}}])
})
test('exception changes acknowledgement to error only once',async()=>{
 const sock=mock();const finish=startCommandReaction(sock,m,'foo');await finish(true);await finish(true)
 assert.deepEqual(sock.calls.map(c=>c.react.text),['🤖','❌'])
})
test('plugin-specific reaction supersedes default and remains on completion',async()=>{
 const sock=mock();const finish=startCommandReaction(sock,m,'grupo')
 await sendCommandReaction(sock,m.key,'🌓')
 await finish();assert.deepEqual(sock.calls.map(c=>c.react.text),['🛡️','🌓'])
 await sendCommandReaction(sock,m.key,'');assert.equal(sock.calls.length,2)
})
test('reaction errors never reject and prevent command work',async()=>{
 const sock={sendMessage:()=>{throw Error('offline')}}
 await startCommandReaction(sock,m,'play')()
 await sendCommandReaction(sock,m.key,'🎉')
})
test('nothing sent for empty or unusable command key',async()=>{
 const sock=mock()
 await startCommandReaction(sock,m,'')()
 await startCommandReaction(sock,{key:{}},'play')()
 assert.equal(sock.calls.length,0)
})

