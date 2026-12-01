import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const api=require('../hiyuki/arquivos/js/api-integrations')
test('all 28 integrations exist and owner commands are protected',async()=>{
 assert.equal(Object.keys(api.specs).length,28)
 let result;await api.plugin('ci').execute({isDono:false,reply:t=>{result=t}})
 assert.match(result,/exclusivo/)
 assert.throws(()=>api.project('untrusted/repo'))
})
test('cache, fixed host, and validation; no live provider or secret required',async()=>{
 const original=global.fetch;let hits=0
 global.fetch=async url=>{hits++;assert.equal(url.origin,'https://brasilapi.com.br');return new Response(JSON.stringify({valor:12}),{status:200})}
 try{let text;const c={q:'',reply:t=>{text=t}};await api.plugin('selic').execute(c);await api.plugin('selic').execute(c);assert.equal(hits,1);assert.match(text,/12%/);await api.plugin('cnpj').execute({...c,q:'123'});assert.equal(hits,1);assert.match(text,/14 dígitos/);await assert.rejects(api.call('brasil','//evil.example/x'));assert.equal(hits,1)}finally{global.fetch=original}
})
test('markup and provider error handling',()=>{assert.equal(api.safeText('<b>Oi</b> *teste*'),'Oi teste');assert.match(api.render({},'Teste','ok'),/BOT PANELEIRO/)})
