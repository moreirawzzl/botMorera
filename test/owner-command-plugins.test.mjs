import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const health=require('../hiyuki/plugins/dono/saude.js')
const push=require('../hiyuki/plugins/dono/push.js')
const updater=require('../hiyuki/plugins/dono/atualizar.js')
const {registerExtras}=await import('../extras.mjs')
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


test('push is a distinct owner-only command; atualizar keeps only pull as alias',async()=>{
 assert.equal(push.name,'push')
 assert.deepEqual(updater.aliases,['pull'])
 const replies=[]
 await push.execute({isDono:false,reply:async text=>replies.push(text)})
 assert.deepEqual(replies,['Comando exclusivo do dono do bot.'])
})

test('enviarmensagem rejects non-admins and sends one validated private message for admins',async()=>{
 const manager={commands:new Map()}
 registerExtras(manager)
 const command=manager.commands.get('enviarmensagem')
 const sent=[],replies=[]
 const columbina={
  onWhatsApp:async number=>[{exists:true,jid:number+'@s.whatsapp.net'}],
  sendMessage:async(...args)=>sent.push(args)
 }
 const base={isGroup:true,prefix:'.',q:'5511999999999 Aviso de teste',sender:'admin-command-test@s.whatsapp.net',columbina,reply:async text=>replies.push(text)}
 await command.execute({...base,isAdm:false})
 assert.equal(sent.length,0)
 assert.match(replies[0],/Somente administradores/)
 await command.execute({...base,isAdm:true})
 assert.equal(sent.length,1)
 assert.equal(sent[0][0],'5511999999999@s.whatsapp.net')
 assert.equal(sent[0][1].text,'Aviso de teste')
 assert.match(replies[1],/Mensagem enviada/)
})

test('entrar delegates to the validated invite helper and confirms WhatsApp entry',async()=>{
 const manager={commands:new Map()}
 registerExtras(manager)
 const command=manager.commands.get('entrar')
 const replies=[]
 let accepted=''
 await command.execute({
  q:'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv?mode=invite',
  prefix:'.',
  columbina:{
   groupAcceptInvite:async code=>(accepted=code,'120363012345678901@g.us'),
   groupMetadata:async()=>({subject:'Grupo Bot'})
  },
  reply:async text=>replies.push(text)
 })
 assert.equal(accepted,'AbCdEfGhIjKlMnOpQrStUv')
 assert.match(replies[0],/entrou no grupo/)
})
