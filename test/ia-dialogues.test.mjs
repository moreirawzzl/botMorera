// The updater runs the suite without AI_ENABLED; the bot default is off.
process.env.AI_ENABLED='true';
delete process.env.OLLAMA_MODEL;
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {localDialogue,dialogueReference} from '../ia-dialogues.mjs';
import {createAI} from '../ia-chat.mjs';
test('snapshot covers all four attributed sources and has short, distinct examples',()=>{
 const rows=JSON.parse(fs.readFileSync(new URL('../ia-corpus/dialogues.json',import.meta.url),'utf8'));
 assert.deepEqual([...new Set(rows.map(r=>r.source))].sort(),['aira-v3','chatterbot','oasst1','oasst2']);
 assert.equal(new Set(rows.map(r=>r.user)).size,rows.length);
 assert.ok(rows.every(r=>r.ref&&r.assistant.length<300));
 assert.ok(rows.some(r=>r.prior?.length===2));
});
test('local small talk recognizes informal spelling, but never intercepts a substantive command',()=>{
 assert.match(localDialogue('Fala mano!'),/Fala/);
 assert.match(localDialogue('vlw mano'),/Tamo junto/);
 assert.equal(localDialogue('valeu, mas qual a temperatura hoje?'),null);
 assert.equal(localDialogue('.ban'),null);
 assert.equal(localDialogue('opa, preciso de ajuda com música'),null);
});
test('style examples stay bounded, relevant, and separate from instructions',()=>{
 const prompt=dialogueReference('Eu tô tão desanimado');
 assert.match(prompt,/Acolha/);
 assert.doesNotMatch(prompt,/"pessoa"|"resposta"|Exemplo fictício/);
 assert.ok(prompt.length<660);
 assert.equal(dialogueReference('Qual a capital do Japão?'),'');
 assert.doesNotMatch(dialogueReference('agora explica'),/"contexto"/);
 assert.match(dialogueReference('e como mantenho o foco?',[{role:'user',content:'Tenho muitos projetos'},{role:'assistant',content:'Organiza por prioridade.'}]),/Continue o assunto real/);
});
test('real path includes style reference for dialogue, not tool requests; greetings work without model',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-dialogues-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let time=Date.now(),calls=[],replies=[];
 const ai=createAI({file:path.join(dir,'state.json'),now:()=>time,request:async(url,o)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3:1.7b'}]});
  const body=JSON.parse(o.body);calls.push(body);
  return Response.json({message:{content:body.format?'{"action":"responder","text":"Resposta."}':'Resposta.'}});
 }});
 const ctx=q=>({from:'123@g.us',sender:'u',prefix:'.',q,isDono:true,iaActions:[],runAction:async()=>{},reply:async text=>{replies.push(text);return {key:{id:String(replies.length)}}}});
 await ai.execute(ctx('on'));
 await ai.execute(ctx('fala mano'));
 assert.equal(calls.length,0);
 assert.match(replies.at(-1),/Fala/);
 time+=4000;
 await ai.execute(ctx('Tô desanimado hoje'));
 assert.match(calls[0].messages[0].content,/Acolha/);
 assert.doesNotMatch(calls[0].messages[0].content,/"pessoa"|"resposta"|Exemplo fictício/);
 assert.equal(calls[0].messages.at(-1).content,'Tô desanimado hoje');
 time+=4000;
 await ai.execute({...ctx('toca essa música'),iaActions:[{name:'play',description:'música'}]});
 assert.ok(calls[1].format);
 assert.doesNotMatch(calls[1].messages[0].content,/Exemplo fictício|"pessoa"|"resposta"/);
});
