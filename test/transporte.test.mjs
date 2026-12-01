import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),t=require('../hiyuki/arquivos/js/transporte');
test('parse city, code, direction and known shortcut',()=>{
 assert.equal(t.parse('25DP').key,'diadema/sp');assert.equal(t.parse('São Paulo/SP | 5108 | 2').choice,2);
 assert.equal(t.parse('Curitiba/PR | 203').key,'curitiba/pr');assert.equal(t.parse('5108'),null);assert.equal(t.parse('Diadema/SP | 25DP | 0'),null);
});
test('Diadema has verified public itinerary links and no invented GPS',async()=>{
 const s=await t.query('25DP',{call:()=>{throw Error('network not needed')}});assert.match(s,/Suzantur/);assert.match(s,/Terminal Diadema → Terminal Piraporinha/);assert.match(s,/não disponíveis diretamente/);
 const d=await t.query('Diadema/SP | 25DP | 2',{call:()=>{throw Error('network not needed')}});assert.match(d,/cittamobi/);assert.doesNotMatch(d,/moovitapp/);
});
test('nationwide city validation and fallback without pretending line exists',async()=>{
 const s=await t.query('Curitiba/PR | 203',{call:async(p,path)=>{assert.equal(p,'ibge');assert.match(path,/41\/municipios/);return [{nome:'Curitiba'}]}});assert.match(s,/Curitiba\/PR/);assert.match(s,/sem confirmação/);
 const x=await t.query('Inexistente/PR | 203',{call:async()=>[]});assert.match(x,/não encontrado/);
});
test('SPTrans offers both directions and selects correct internal line',async()=>{
 const matches=[{cl:11,lt:'5108',tl:10,sl:1,tp:'A',ts:'B'},{cl:12,lt:'5108',tl:10,sl:2,tp:'A',ts:'B'},{cl:13,lt:'5109',tl:10,sl:1,tp:'C',ts:'D'}];
 const calls=[];const call=async(p,path)=>{calls.push(path);if(path.includes('Autenticar'))return {data:true,cookie:['sid=abc; Secure']};if(path.includes('Buscar'))return matches;if(path.includes('Posicao'))return {hr:'12:00',vs:[{p:42,py:-23,px:-46}]};throw Error('unexpected')};
 const r=await t.query('São Paulo/SP | 5108',{call,token:'test'});assert.match(r,/2 — 5108-10 · B → A/);assert.doesNotMatch(r,/5109/);assert.equal(calls.some(x=>x.includes('Posicao')),false);
 const d=await t.query('São Paulo/SP | 5108 | 2',{call,token:'test'});assert.match(d,/B → A/);assert.match(d,/maps.google.com/);assert.ok(calls.some(x=>x.endsWith('codigoLinha=12')));
 const f=await t.query('São Paulo/SP | 5108',{call,token:''});assert.match(f,/token SPTrans/);
});
