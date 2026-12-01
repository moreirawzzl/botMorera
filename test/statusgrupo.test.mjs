import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {proto} from '@whiskeysockets/baileys';
const require=createRequire(import.meta.url),{extract,wrapStatus}=require('../hiyuki/plugins/admin/statusgrupo.js');
const message=(m)=>({key:{remoteJid:'123@g.us'},message:m});
test('group status text and quoted images, reject view-once and foreign group',()=>{
 assert.equal(extract(message({conversation:'.statusgrupo oi'}),'oi').text,'oi');
 assert.equal(extract(message({extendedTextMessage:{contextInfo:{quotedMessage:{imageMessage:{caption:'foto'}}}}}),'').type,'image');
 assert.throws(()=>extract(message({extendedTextMessage:{contextInfo:{quotedMessage:{viewOnceMessageV2:{message:{imageMessage:{}}}}}}}),''));
 assert.throws(()=>extract(message({extendedTextMessage:{contextInfo:{remoteJid:'456@g.us',quotedMessage:{imageMessage:{}}}}}),''));
});
test('installed protobuf preserves group wrapper, not personal broadcast',()=>{
 const wrapped=wrapStatus({extendedTextMessage:{text:'Teste'}},'text','123@s.whatsapp.net');
 const encoded=proto.Message.encode(proto.Message.fromObject(wrapped)).finish();
 const decoded=proto.Message.decode(encoded);
 assert.equal(decoded.groupStatusMessageV2.message.extendedTextMessage.text,'Teste');
});
