import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {createResenhaMode}=require('../hiyuki/arquivos/js/resenha-mode.js')
const plugin=require('../hiyuki/plugins/dono/resenha.js')
const gid='123@g.us',other='456@g.us'
const policy=(value,jid=gid)=>({jid,brand:{resenha:value}})
function setup(){
 let db={}
 const make=()=>createResenhaMode({load:()=>structuredClone(db),write:next=>{db=structuredClone(next)}})
 return {make}
}
test('WhatsApp activation immediately overrides an unchanged disabled panel, survives refresh and restart',async()=>{
 const {make}=setup();let mode=make();mode.applyPolicies([policy(false),policy(false,other)])
 const replies=[]
 const ctx={from:gid,isDono:true,isGroup:true,prefix:'.',args:['on'],commandManager:{isResenhaAtiva:id=>mode.get(id),setResenhaAtiva:(id,v)=>mode.set(id,v)},reply:async text=>replies.push(text)}
 await plugin.execute(ctx)
 assert.match(replies.at(-1),/ATIVADO/)
 assert.equal(mode.get(gid),true);assert.equal(mode.get(other),false)
 mode.applyPolicies([policy(false)]);assert.equal(mode.get(gid),true)
 mode=make();mode.applyPolicies([policy(false)]);assert.equal(mode.get(gid),true)
 ctx.args=[];await plugin.execute(ctx);assert.match(replies.at(-1),/ATIVADO/)
 ctx.args=['off'];await plugin.execute(ctx);assert.equal(mode.get(gid),false)
 mode=make();mode.applyPolicies([policy(false)]);assert.equal(mode.get(gid),false)
})
test('explicit later panel changes take precedence and dashboard-only groups work',()=>{
 const {make}=setup();let mode=make()
 mode.applyPolicies([policy(true),policy(true,other)]);assert.equal(mode.get(gid),true);assert.equal(mode.get(other),true)
 mode.set(gid,false)
 mode.applyPolicies([policy(true)]);assert.equal(mode.get(gid),false)
 mode.applyPolicies([policy(false)]);assert.equal(mode.get(gid),false)
 mode.applyPolicies([policy(true)]);assert.equal(mode.get(gid),true)
 mode=make();mode.applyPolicies([policy(true)]);assert.equal(mode.get(gid),true)
 mode.applyPolicies([policy(false)]);assert.equal(mode.get(gid),false)
})
test('first snapshot does not undo local choice and unknown groups default off',()=>{
 const {make}=setup();const mode=make()
 assert.equal(mode.get(gid),false);mode.set(gid,true)
 mode.applyPolicies([policy(false)]);assert.equal(mode.get(gid),true)
 mode.applyPolicies([policy(true)]);mode.applyPolicies([policy(false)]);assert.equal(mode.get(gid),false)
})
test('unauthorized users cannot change mode and failed save cannot confirm activation',async()=>{
 let writes=0;const mode=createResenhaMode({load:()=>({}),write:()=>{writes++;throw Error('disk full')}})
 const replies=[]
 const ctx={from:gid,isDono:false,isGroup:true,args:['on'],commandManager:{setResenhaAtiva:mode.set},reply:async t=>replies.push(t)}
 await plugin.execute(ctx);assert.equal(writes,0)
 await assert.rejects(plugin.execute({...ctx,isDono:true}),/disk full/)
 assert.equal(mode.get(gid),false);assert.equal(replies.length,1)
})
