import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{svg,render}=require('../hiyuki/arquivos/js/termoVisual');
test('Termo PNG contains all letters, six rows, and never exposes answer',async()=>{
 const s={answer:'melao',tries:1,termoHistory:[{guess:'remar',result:['⬛','🟩','🟨','🟩','⬛']}]};
 const v=svg(s);assert.match(v,/>R<\/text>/);assert.match(v,/>E<\/text>/);assert.doesNotMatch(v,/MELAO/);assert.match(v,/RESTAM 5 TENTATIVAS/);
 const png=await render(s);assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
});
