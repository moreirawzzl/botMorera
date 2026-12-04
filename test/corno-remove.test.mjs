import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const shared=require('../hiyuki/arquivos/js/shared-store')
const scores=require('../hiyuki/arquivos/js/rankingCorno')
const members=require('../hiyuki/arquivos/js/resenhaMembros')
const a='1@lid',b='2@lid',g='123@g.us',other='456@g.us'

test('subtracts from the correct member only, leaving groups and cooldown untouched',()=>{
 const d={[g]:{[a]:9,[b]:12,__cornoCooldowns:{[a]:123}},[other]:{[a]:50}}
 const r=scores.applyRemove(d,g,a,4)
 assert.deepEqual(r,{id:a,amount:4,score:5})
 assert.deepEqual(d,{[g]:{[a]:5,[b]:12,__cornoCooldowns:{[a]:123}},[other]:{[a]:50}})
})
test('clamps at zero and never creates negative points or missing records',()=>{
 const d={[g]:{[a]:2}}
 assert.deepEqual(scores.applyRemove(d,g,a,10),{id:a,amount:2,score:0})
 assert.deepEqual(scores.applyRemove(d,g,b,5),{id:b,amount:0,score:0})
 assert.equal(Object.hasOwn(d[g],b),false)
 for(const n of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.ok(scores.applyRemove(d,g,a,n).error)
 assert.ok(scores.applyRemove(d,g,'__cornoCooldowns',1).error)
 assert.ok(scores.applyRemove(d,'__proto__',a,1).error)
})
test('shared-store recognizes canonical removal command so synchronized points are used',()=>{
 assert.equal(shared.sharedCommand('tirarpontocorno','admin'),true)
})
test('admin command supports mention, self and owner; denies regular members and invalid amounts',async t=>{
 let marked=[],d={[g]:{[a]:10,[b]:5}},writes=0,sent=[]
 t.mock.method(members,'quotedMentions',async()=>marked)
 t.mock.method(members,'members',async()=>[{id:a,aliases:[a]},{id:b,aliases:[b]}])
 t.mock.method(shared,'read',()=>structuredClone(d))
 t.mock.method(shared,'save',(_file,newData)=>{d=structuredClone(newData);writes++})
 const plugin=require('../hiyuki/plugins/admin/tirarpontocorno')
 const ctx=(args,opts={})=>({isGroup:true,isAdm:true,isDono:false,from:g,prefix:'.',sender:a,args,info:{key:{id:'test'}},reply:async text=>sent.push({text}),columbina:{sendMessage:async(_,content)=>sent.push(content)},...opts})
 marked=[b]
 await plugin.execute(ctx(['@2','3']));assert.equal(d[g][b],2);assert.equal(sent.at(-1).mentions[0],b)
 await plugin.execute(ctx(['@2','10']));assert.equal(d[g][b],0);assert.match(sent.at(-1).text,/perdeu \*2\*/)
 marked=[]
 await plugin.execute(ctx(['2']));assert.equal(d[g][a],8)
 await plugin.execute(ctx(['eu','3'],{isAdm:false,isDono:true}));assert.equal(d[g][a],5)
 await plugin.execute(ctx(['1'],{isAdm:false}));assert.match(sent.at(-1).text,/Somente administradores/)
 await plugin.execute(ctx(['-1']));assert.equal(d[g][a],5)
 await plugin.execute(ctx(['1'],{isGroup:false}));assert.match(sent.at(-1).text,/dentro do grupo/)
 marked=[a,b];await plugin.execute(ctx(['@1','@2','1']));assert.match(sent.at(-1).text,/apenas uma/)
 marked=['99@lid'];await plugin.execute(ctx(['@99','1']));assert.match(sent.at(-1).text,/participante atual/)
 assert.equal(writes,4)
})
