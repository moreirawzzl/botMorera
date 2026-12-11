import test from 'node:test'
import assert from 'node:assert/strict'
import {parseGroupInviteCode,enterGroupByInvite,groupInviteError} from '../group-invite.mjs'

const code='AbCdEfGhIjKlMnOpQrStUv'

test('reads official invite links with trailing slash and harmless parameters',()=>{
 assert.equal(parseGroupInviteCode('https://chat.whatsapp.com/'+code+'/?mode=invite'),code)
 assert.equal(parseGroupInviteCode('chat.whatsapp.com/'+code),code)
 assert.equal(parseGroupInviteCode('https://chat.whatsapp.com/invite/'+code),code)
})

test('rejects other domains, insecure schemes and extra path segments',()=>{
 for(const value of [
  'http://chat.whatsapp.com/'+code,
  'https://chat.whatsapp.com.evil.test/'+code,
  'https://evil.test/'+code,
  'https://chat.whatsapp.com/'+code+'/extra',
  'https://chat.whatsapp.com/short'
 ]) assert.throws(()=>parseGroupInviteCode(value))
})

test('accepts the group only when WhatsApp returns a valid group JID',async()=>{
 let accepted=''
 const result=await enterGroupByInvite({
  groupAcceptInvite:async value=>(accepted=value,'120363012345678901@g.us'),
  groupMetadata:async()=>({subject:'Grupo de teste'})
 },'https://chat.whatsapp.com/'+code+'?mode=invite')
 assert.equal(accepted,code)
 assert.deepEqual(result,{ok:true,jid:'120363012345678901@g.us',subject:'Grupo de teste'})
})

test('maps already-member and invalid-invite errors to clear replies',()=>{
 assert.match(groupInviteError({output:{statusCode:409}}),/já está nesse grupo/)
 assert.match(groupInviteError({message:'Invite code expired'}),/inválido, expirado/)
})
