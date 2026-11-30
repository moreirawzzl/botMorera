import {test} from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
process.env.BOT_SHARED_DB='1';
const {codec,cloudAuth}=await import('../cloud-auth.mjs');
const key=randomBytes(32).toString('hex'),json={replacer:(_,v)=>v,reviver:(_,v)=>v};
test('authenticated encryption isolates entry and role',()=>{const a=codec(key,'moreira',json),b=codec(key,'andrade',json),ct=a.seal('creds',{secret:'example'});assert.ok(!ct.includes('example'));assert.deepEqual(a.open('creds',ct),{secret:'example'});assert.throws(()=>a.open('key:session:1',ct));assert.throws(()=>b.open('creds',ct));assert.throws(()=>codec(randomBytes(32).toString('hex'),'moreira',json).open('creds',ct));});
test('persist and recover auth, delete signal keys',async()=>{const db={};const B={BufferJSON:json,initAuthCreds:()=>({registered:false}),proto:{Message:{AppStateSyncKeyData:{fromObject:v=>v}}}};const opts={role:'moreira',key,request:async()=>[{instance:'moreira'}],fatal:()=>{},rpc:async(name,args)=>{if(name==='paneleiro_wa_get')return Object.fromEntries(args.p_entries.filter(k=>Object.hasOwn(db,k)).map(k=>[k,db[k]]));if(name==='paneleiro_wa_set')for(const [k,v] of Object.entries(args.p_entries)){if(v===null)delete db[k];else db[k]=v}return true}};
 const first=await cloudAuth(B,opts);first.state.creds.registered=true;await first.saveCreds();await first.state.keys.set({session:{abc:{data:'secret'}}});first.close();
 const second=await cloudAuth(B,opts);assert.equal(second.state.creds.registered,true);assert.deepEqual(await second.state.keys.get('session',['abc']),{abc:{data:'secret'}});await second.state.keys.set({session:{abc:null}});assert.deepEqual(await second.state.keys.get('session',['abc']),{});second.close();
});
