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
