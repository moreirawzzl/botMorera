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

test('CEP usa a BrasilAPI quando o ViaCEP falha',async t=>{
 const urls=[]
 t.mock.method(globalThis,'fetch',async url=>{
  urls.push(String(url))
  return urls.length===1?new Response(null,{status:503}):Response.json({city:'Diadema',state:'SP',cep:'09910000'})
 })
 const cep=require('../hiyuki/plugins/cmds-aleatorios/cep.js')
 const reply=await cep.execute({q:'09910-000',reply:x=>x})
 assert.match(reply,/Diadema - SP/)
 assert.equal(urls[1],'https://brasilapi.com.br/api/cep/v2/09910000')
})

test('tradução mantém o caminho do servidor sem duplicar /translate',async t=>{
 const original=process.env.LIBRETRANSLATE_URL
 t.after(()=>{if(original===undefined)delete process.env.LIBRETRANSLATE_URL;else process.env.LIBRETRANSLATE_URL=original})
 const {translate}=require('../hiyuki/arquivos/js/traducao')
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  assert.equal(url.href,'https://example.org/api/translate')
  assert.equal(JSON.parse(options.body).source,'pt')
  return Response.json({translatedText:'hello'})
 })
 for(const path of ['/api','/api/','/api/translate','/api/translate/']){
  process.env.LIBRETRANSLATE_URL='https://example.org'+path
  assert.equal(await translate('oi','pt','en'),'hello')
 }
})

test('FIPE procura a moto e entrega os anos disponíveis após falha parcial',async t=>{
 t.mock.method(globalThis,'fetch',async u=>{
  if(u.hostname==='brasilapi.com.br')return new Response(null,{status:500})
  assert.equal(u.hostname,'fipe.api.br')
  const path='/api/v2/motorcycles/811139-1/years'
  if(u.pathname===path)return Response.json([{code:'2024-1'},{code:'2025-1'}])
  if(u.pathname===path+'/2024-1')throw Error('timeout')
  assert.equal(u.pathname,path+'/2025-1')
  return Response.json({brand:'HONDA',model:'CG 160 START',modelYear:2025,price:'R$ 17.840,00'})
 })
 const reply=await api.plugin('fipe').execute({q:'811139-1',reply:x=>x})
 assert.match(reply,/CG 160 START · 2025/)
 assert.match(reply,/Alguns anos/)
})
