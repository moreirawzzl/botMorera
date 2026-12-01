import {test} from 'node:test';
import assert from 'node:assert/strict';
import {additionalOwner,permanentOwners,isPermanentOwner} from '../owner-policy.mjs';
const primary='5500000000000@s.whatsapp.net';
test('both configured owners have full access',()=>{for(const id of permanentOwners(primary))assert.equal(isPermanentOwner(new Set([id]),primary),true);});
test('unknown and delegated numbers do not inherit full owner access',()=>assert.equal(isPermanentOwner(new Set(['5599999999999@s.whatsapp.net']),primary),false));
test('second owner matches only exact WhatsApp ID',()=>{assert.equal(isPermanentOwner(new Set([additionalOwner]),primary),true);assert.equal(isPermanentOwner(new Set([additionalOwner.replace('@s.whatsapp.net','@lid')]),primary),false);});
