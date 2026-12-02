import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {termoFeedback,termoBoard}=require('../hiyuki/arquivos/js/entretenimento');
test('Termo marks exact matches first and consumes each remaining letter once',()=>{
 assert.deepEqual(termoFeedback('melao','remar'),['⬛','🟩','🟨','🟩','⬛']);
 assert.deepEqual(termoFeedback('carta','aaaaa'),['⬛','🟩','⬛','⬛','🟩']);
 assert.deepEqual(termoFeedback('carta','carta'),Array(5).fill('🟩'));
});
test('Termo shows individual letters, history, empty rows and remaining attempts',()=>{
 const s={tries:2,termoHistory:['remar','pedal'].map(guess=>({guess,result:termoFeedback('melao',guess)}))};
 const board=termoBoard(s,'!');
 assert.match(board,/⬛R  🟩E  🟨M  🟩A  ⬛R/);
 assert.match(board,/Restam \*4\*/);
 assert.match(board,/!termo palavra/);
 assert.equal(board.split('\n').filter(l=>/^\d\d │/.test(l)).length,6);
 assert.doesNotMatch(board,/MELAO/);
 assert.doesNotMatch(termoBoard(s,'!',true),/Restam/);
 assert.match(termoBoard({tries:2},'.'),/tentativa anterior não registrada/);
});
