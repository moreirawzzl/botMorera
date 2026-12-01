import test from 'node:test';import assert from 'node:assert/strict';
import {suggestions,unknownReply} from '../command-suggestions.mjs';
test('suggestions are ranked, deduplicated and use current prefix and brand',()=>{
 const candidates=[{name:'chamada'},{name:'chamadaadd'},{name:'chamadadel'},{name:'charada'},{name:'chamadas',originalName:'chamada'}];
 assert.equal(suggestions('addchamada',candidates)[0].name,'chamadaadd');
 assert.match(unknownReply({token:'addchamada',prefix:'.',brand:'BOT PANELEIRO',commands:candidates}),/\.chamadaadd/);
 assert.equal(suggestions('https://example.com',candidates).length,0);
 assert.equal(suggestions('zzzzzzzzzz',candidates).length,0);
});
