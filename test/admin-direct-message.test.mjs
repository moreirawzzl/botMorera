import test from 'node:test'
import assert from 'node:assert/strict'
import {parseAdminDirectMessage,sendAdminDirectMessage} from '../admin-direct-message.mjs'

test('parses Brazilian and international numbers and message text',()=>{
 assert.deepEqual(parseAdminDirectMessage('11987654321 Olá, tudo bem?'),{
  jid:'5511987654321@s.whatsapp.net',number:'5511987654321',message:'Olá, tudo bem?'
 })
 assert.equal(parseAdminDirectMessage('+351912345678 Oi').number,'351912345678')
})

test('rejects malformed numbers and oversized messages',()=>{
 assert.ok(parseAdminDirectMessage('123 Oi').error)
 assert.ok(parseAdminDirectMessage('5511999999999').error)
 assert.ok(parseAdminDirectMessage('5511999999999 '+'x'.repeat(1001)).error)
})

test('sends one private message only after WhatsApp confirms the number',async()=>{
 const sent=[]
 const sock={
  onWhatsApp:async number=>[{exists:true,jid:number+'@s.whatsapp.net'}],
  sendMessage:async(...args)=>sent.push(args)
 }
 const result=await sendAdminDirectMessage({sock,raw:'5511999999999 Olá!',sender:'owner@s.whatsapp.net',now:100000})
 assert.deepEqual(result,{ok:true,number:'5511999999999'})
 assert.equal(sent.length,1)
 assert.equal(sent[0][0],'5511999999999@s.whatsapp.net')
 assert.equal(sent[0][1].text,'Olá!')
})

test('does not send to a number that WhatsApp does not recognize',async()=>{
 let sends=0
 const result=await sendAdminDirectMessage({sock:{onWhatsApp:async()=>[{exists:false}],sendMessage:async()=>sends++},raw:'5511999999999 Oi',sender:'other@s.whatsapp.net',now:200000})
 assert.equal(result.ok,false)
 assert.equal(sends,0)
})

test('rate-limits repeated messages from the same administrator',async()=>{
 const sock={onWhatsApp:async n=>[{exists:true,jid:n+'@s.whatsapp.net'}],sendMessage:async()=>{}}
 await sendAdminDirectMessage({sock,raw:'5511999999999 Primeiro',sender:'limit-test@s.whatsapp.net',now:300000})
 const result=await sendAdminDirectMessage({sock,raw:'5511999999999 Segundo',sender:'limit-test@s.whatsapp.net',now:300001})
 assert.equal(result.ok,false)
 assert.match(result.message,/Aguarde/)
})
