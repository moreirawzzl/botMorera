import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const health=require('../hiyuki/plugins/dono/saude.js')
const removeAura=require('../hiyuki/plugins/dono/tiraraura.js')

test('health command is owner-only, private, and has discoverable aliases',async()=>{
 const replies=[]
 await health.execute({isDono:false,reply:async text=>replies.push(text)})
 await health.execute({isDono:true,from:'123@g.us',reply:async text=>replies.push(text)})
 assert.deepEqual(replies,['Comando exclusivo do dono do bot.','Por segurança, consulte a saúde do bot em uma conversa privada.'])
 assert.deepEqual(health.aliases,['statusbot','health'])
})

test('aura removal is available through its direct command and aliases',()=>{
 assert.equal(removeAura.name,'tiraraura')
 assert.deepEqual(removeAura.aliases,['removeraura','retiraraura'])
})
