import test from 'node:test'
import assert from 'node:assert/strict'
import {createInventoryGate} from '../panel-inventory.mjs'
test('initial delay and shared backoff across socket replacement',async()=>{
 let time=0,calls=0;const gate=createInventoryGate({now:()=>time})
 const bad={groupFetchAllParticipating:async()=>{calls++;throw Error('rate-overlimit')}}
 const good={groupFetchAllParticipating:async()=>{calls++;return {}}}
 await assert.rejects(gate.fetch(bad),{code:'INVENTORY_COOLDOWN'});assert.equal(calls,0)
 time=90000;await assert.rejects(gate.fetch(bad),/rate-overlimit/);assert.equal(calls,1)
 time+=60000;await assert.rejects(gate.fetch(good,{manual:true}),{code:'INVENTORY_COOLDOWN'});assert.equal(calls,1)
 time+=840000;await gate.fetch(good);assert.equal(calls,2)
 await assert.rejects(gate.fetch(good),{code:'INVENTORY_COOLDOWN'})
 time+=600000;await gate.fetch(good);assert.equal(calls,3)
})
test('concurrent requests do not pile up',async()=>{
 let resolve,calls=0;const gate=createInventoryGate({initialDelay:0})
 const sock={groupFetchAllParticipating:()=>{calls++;return new Promise(r=>resolve=r)}}
 const first=gate.fetch(sock);await assert.rejects(gate.fetch(sock,{manual:true}),{code:'INVENTORY_COOLDOWN'});assert.equal(calls,1)
 resolve({});await first
})
