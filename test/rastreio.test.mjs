import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),r=require('../hiyuki/plugins/cmds-aleatorios/rastreio.js');
test('valid codes, privacy and attribution',async()=>{
 assert.equal(r.codeFrom(' ab123456789br '),'AB123456789BR');
 assert.equal(r.codeFrom('../secret'),'');
 const s=r.summarize({tracking_code:'AB123456789BR',courier:'correios',status:'delivered',status_updated_at:'2026-01-01T12:00:00Z',events:[{description:'Rastreio fornecido por PacoteVicio.dev'},{description:'Endereço particular'}]});
 assert.match(s,/Entregue/);assert.match(s,/Rastreio fornecido por PacoteVicio.dev/);assert.match(s,/https:\/\/pacotevicio.dev/);assert.doesNotMatch(s,/Endereço particular/);
 let answer;await r.execute({isGroup:true,prefix:'.',reply:t=>answer=t});assert.match(answer,/privado/)
});
