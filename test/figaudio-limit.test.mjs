import test from 'node:test'
import assert from 'node:assert/strict'
import {reserveAudio} from '../figaudio-limit.mjs'
test('limite por pessoa, aliases, reinício, aviso único e expiração',()=>{
 const state={}
 assert.ok(reserveAudio(state,['a','b'],0).allowed)
 const saved=JSON.parse(JSON.stringify(state))
 assert.deepEqual(reserveAudio(saved,['b','a'],1),{allowed:false,seconds:120})
 assert.ok(reserveAudio(saved,['c'],2).allowed)
 assert.deepEqual(reserveAudio(saved,['a'],119999),{allowed:false,seconds:0})
 assert.ok(reserveAudio(saved,['a'],120000).allowed)
})
