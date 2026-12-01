import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {aliasFrom,category}=require('../hiyuki/arquivos/js/chamada.js');
test('preserves nickname with multiple words and real mention',()=>{
 assert.equal(aliasFrom('@123456789 Dai Uai',[]),'Dai Uai');
 assert.equal(aliasFrom('@~Ⓑⓡⓤⓝⓞ Ⓛⓘⓡⓐ Copy',['Ⓑⓡⓤⓝⓞ Ⓛⓘⓡⓐ']),'Copy');
 assert.equal(aliasFrom('@~Daiane🌙  Dai Uai',[]),'Dai Uai');
 assert.equal(aliasFrom('@~Unknown name | Meu Apelido',[]),'Meu Apelido');
 assert.equal(aliasFrom('Dai Uai',[],true),'Dai Uai');
 assert.equal(aliasFrom('@~Unknown name Apelido',[]),'');
 assert.equal(category('membros'),'membro');
});

const {nicknameFor,findNickname}=require('../hiyuki/arquivos/js/chamada.js');
test('registered names resolve by PN or LID, exact normalized nickname only',()=>{
 const r={'1@lid':{alias:'Dai Uai'},'2@lid':{alias:'Cópia'}},rows=[{id:'1@lid',aliases:['1@lid','123@s.whatsapp.net']},{id:'2@lid',aliases:['2@lid']}];
 assert.equal(nicknameFor(r,['123@s.whatsapp.net','1@lid']),'Dai Uai');
 assert.equal(nicknameFor(r,['999@lid']),'');
 assert.equal(findNickname(r,rows,'DAI   UAI').row.id,'1@lid');
 assert.equal(findNickname(r,rows,'copia').row.id,'2@lid');
 assert.equal(findNickname(r,rows,'dai').row,null);
 r['2@lid'].alias='Dai Uai';assert.equal(findNickname(r,rows,'dai uai').ambiguous,true);
});
