import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createGroupParticipantsHandler} from '../group-membership-events.mjs'

function fixture(overrides={}){
 const calls=[]
 const socket={user:{id:'bot@s.whatsapp.net'}}
 const handler=createGroupParticipantsHandler({
  moderation:{invalidate:id=>calls.push(['invalidate',id])},
  isActive:()=>true,responds:()=>true,panelDenied:()=>false,
  getOwnIds:s=>[s.user.id],normalizeJid:id=>id,
  reportPresence:(...args)=>calls.push(['presence',...args.slice(1)]),
  requestExitFeedback:async(_s,e)=>calls.push(['feedback',e.action]),
  boasVindas:async(_s,e)=>calls.push(['welcome',e.action]),
  log:(...args)=>calls.push(['log',...args]),...overrides
 })
 return {socket,handler,calls}
}

test('group participant events invalidate moderation and report bot presence',async()=>{
 const {socket,handler,calls}=fixture()
 handler(socket,{id:'group@g.us',action:'add',participants:[{id:'bot@s.whatsapp.net'}]})
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(calls,[['invalidate','group@g.us'],['presence','group@g.us',true],['feedback','add'],['welcome','add']])
})

test('inactive or panel-blocked groups do not run welcome or exit feedback',()=>{
 const inactive=fixture({isActive:()=>false})
 inactive.handler(inactive.socket,{id:'group@g.us',action:'remove',participants:[]})
 assert.deepEqual(inactive.calls,[['invalidate','group@g.us']])
 const blocked=fixture({panelDenied:()=>true})
 blocked.handler(blocked.socket,{id:'group@g.us',action:'add',participants:[]})
 assert.deepEqual(blocked.calls,[['invalidate','group@g.us']])
})

test('bot wires the handler to the existing group-response predicate',()=>{
 const source=fs.readFileSync(new URL('../bot.mjs',import.meta.url),'utf8')
 assert.match(source,/createGroupParticipantsHandler\(\{[\s\S]*?responds\s*:\s*responde\b/)
})
