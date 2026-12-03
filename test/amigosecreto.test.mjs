import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {createPlugin}=createRequire(import.meta.url)('../hiyuki/plugins/admin/amigosecreto.js')
const person=n=>({id:n+'@s.whatsapp.net',lid:n+'01@lid'})
function setup(){
 let time=1000,saved={draws:{},nextAt:0},id=0
 const timers=new Map(),attempts=[],replies=[],failures=new Set()
 const storage={load:()=>structuredClone(saved),save:s=>{saved=structuredClone(s)}}
 const options={storage,now:()=>time,schedule:(fn,delay)=>{timers.set(++id,{fn,due:time+delay});return id},cancel:id=>timers.delete(id)}
 let plugin=createPlugin(options)
 const names=['111','222','333','444'],members=[...names.map(person),person('999')]
 const sock={user:person('999'),sendMessage:async(jid,payload)=>{attempts.push({jid,payload,time});if(failures.delete(jid))throw Error('private message unavailable')}}
 const run=(q='',n='111',adm=true,group='1@g.us')=>plugin.execute({from:group,isGroup:true,isAdm:adm,groupMembers:members,botNumber:'999@s.whatsapp.net',sender:n+'@s.whatsapp.net',q,prefix:'.',columbina:sock,reply:async text=>{replies.push(text);return text}})
 async function advance(ms){
  const end=time+ms
  while(true){const next=[...timers.entries()].sort((a,b)=>a[1].due-b[1].due)[0];if(!next||next[1].due>end)break;timers.delete(next[0]);time=next[1].due;await next[1].fn()}
  time=end
 }
 const draw=async(group='1@g.us',participants=names.slice(0,3))=>{await run('abrir','111',true,group);for(const n of participants)await run('entrar',n,false,group);await run('sortear','111',true,group)}
 const restart=()=>{timers.clear();plugin=createPlugin(options)}
 return {run,advance,draw,restart,attempts,replies,failures,state:()=>structuredClone(saved)}
}
test('only opted-in participants receive a unique secret with a full minute between messages',async()=>{
 const x=setup();await x.draw()
 assert.equal(x.attempts.length,0)
 await x.advance(59999);assert.equal(x.attempts.length,0)
 await x.advance(1);assert.equal(x.attempts.length,1)
 await x.advance(59999);assert.equal(x.attempts.length,1)
 await x.advance(60001);assert.equal(x.attempts.length,3)
 const ids=x.attempts.map(a=>a.jid),targets=x.attempts.map(a=>a.payload.mentions[0])
 assert.deepEqual(new Set(ids),new Set(['111','222','333'].map(n=>n+'@s.whatsapp.net')))
 assert.equal(new Set(targets).size,3)
 assert.ok(ids.every((id,i)=>id!==targets[i]))
 assert.deepEqual(x.attempts.map(a=>a.time),[61000,121000,181000])
 assert.ok(x.replies.every(r=>!r.includes('@s.whatsapp.net')))
})
test('two groups share one global rate limit',async()=>{
 const x=setup();await x.draw('1@g.us',['111','222']);await x.draw('2@g.us',['333','444'])
 await x.advance(240000);assert.equal(x.attempts.length,4)
 assert.ok(x.attempts.slice(1).every((a,i)=>a.time-x.attempts[i].time>=60000))
})
test('failure pauses all deliveries without alternate JID or automatic retry',async()=>{
 const x=setup();await x.draw();x.failures.add('111@s.whatsapp.net')
 await x.advance(600000);assert.equal(x.attempts.length,1)
 assert.equal(x.state().draws['1@g.us'].jobs[0].status,'uncertain')
 const target=x.attempts[0].payload.mentions[0]
 await x.run('receber','111',false);await x.run('retomar');await x.advance(60000)
 assert.equal(x.attempts.length,2);assert.equal(x.attempts[1].jid,'111@s.whatsapp.net');assert.equal(x.attempts[1].payload.mentions[0],target)
})
test('restart requires explicit resume and does not repeat completed results',async()=>{
 const x=setup();await x.draw();await x.advance(60000);x.restart();await x.advance(600000)
 assert.equal(x.attempts.length,1);await x.run('retomar');await x.advance(120000)
 assert.equal(x.attempts.length,3);assert.equal(new Set(x.attempts.map(a=>a.jid)).size,3)
})
test('only admins manage draw; voluntary opt-out cancels pending delivery',async()=>{
 const x=setup();assert.match(await x.run('abrir','222',false),/Somente administradores/)
 await x.draw();await x.run('sair','222',false);await x.advance(180000)
 assert.equal(x.attempts.length,2);assert.ok(x.attempts.every(a=>a.jid!=='222@s.whatsapp.net'))
})
test('minimum of two consenting members is required',async()=>{
 const x=setup();await x.draw('1@g.us',['111']);await x.advance(120000)
 assert.equal(x.attempts.length,0);assert.match(x.replies.at(-1),/pelo menos 2 participantes/)
})
