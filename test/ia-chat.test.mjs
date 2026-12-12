process.env.AI_ENABLED='true';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createAI} from '../ia-chat.mjs';
const group='123@g.us',other='456@g.us';
function setup(t,{limit=100,available=true,request}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ia-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let time=Date.now(),seq=0;const sent=[],calls=[];
 const ai=createAI({file:path.join(dir,'state.json'),now:()=>time,model:()=> 'qwen3:1.7b',limit:()=>String(limit),request:request|| (async(url,opts)=>{assert.ok(url.startsWith('http://127.0.0.1:11434/'));if(url.endsWith('/api/tags'))return {ok:available,json:async()=>({models:[{name:'qwen3:1.7b'}]})};calls.push(JSON.parse(opts.body));return {ok:true,json:async()=>({message:{content:'Resposta '+calls.length}})};})});
 const context=(text='',quoted=null,opts={})=>({from:group,prefix:'.',q:text,sender:'test',isDono:true,info:{message:{extendedTextMessage:{contextInfo:{stanzaId:quoted}}}},reply:async text=>{const id='r'+(++seq);sent.push({id,text});return {key:{id}};},...opts});
 return {ai,sent,calls,context,file:path.join(dir,'state.json'),advance:()=>time+=4000};
}
test('off by default, owner enables and reply id is isolated to group',async t=>{const x=setup(t);assert.equal(x.ai.enabled(group),false);await x.ai.execute(x.context('on'));assert.equal(x.ai.matches(group,x.sent[0].id),true);assert.equal(x.ai.matches(other,x.sent[0].id),false);assert.equal(x.calls.length,0);});
test('reply keeps prior turns and only known ids match',async t=>{const x=setup(t);await x.ai.execute(x.context('on'));await x.ai.execute(x.context('Meu nome é João',x.sent[0].id,{iaContinuation:true}));x.advance();await x.ai.execute(x.context('Qual meu nome?',x.sent[1].id,{iaContinuation:true}));assert.deepEqual(x.calls[1].messages.map(x=>x.role),['system','user','assistant','user']);assert.equal(x.calls[1].messages[1].content,'Meu nome é João');assert.equal(x.calls[1].stream,false);assert.equal(x.ai.matches(group,'unknown'),false);});
test('off invalidates old replies and prevents further model calls',async t=>{const x=setup(t);await x.ai.execute(x.context('on'));await x.ai.execute(x.context('off'));assert.equal(x.ai.matches(group,x.sent[0].id),false);await x.ai.execute(x.context('hello',x.sent[0].id,{iaContinuation:true}));assert.equal(x.calls.length,0);});
test('admin only controls enable',async t=>{const x=setup(t);await x.ai.execute(x.context('on',null,{isDono:false,isAdm:false}));assert.equal(x.ai.enabled(group),false);});
test('unavailable Ollama prevents enabling',async t=>{const x=setup(t,{available:false});await x.ai.execute(x.context('on'));assert.equal(x.ai.enabled(group),false);});
test('daily request limit applied before provider call',async t=>{const x=setup(t,{limit:1});await x.ai.execute(x.context('on'));await x.ai.execute(x.context('primeira'));x.advance();await x.ai.execute(x.context('segunda'));assert.equal(x.calls.length,1);assert.match(x.sent.at(-1).text,/limite diário/);});
test('ordinary reply text off does not change settings',async t=>{const x=setup(t);await x.ai.execute(x.context('on'));await x.ai.execute(x.context('off',x.sent[0].id,{iaContinuation:true}));assert.equal(x.ai.enabled(group),true);assert.equal(x.calls.length,1);});

test('own account replies can continue but known bot outputs cannot loop',async t=>{const x=setup(t);await x.ai.execute(x.context('on'));const id=x.sent[0].id;assert.equal(x.ai.canContinue(group,'human-message',id),true);assert.equal(x.ai.canContinue(group,id,id),false);assert.equal(x.ai.canContinue(other,'human-message',id),false);assert.equal(x.ai.canContinue(group,'human-message','unknown'),false);assert.match(x.sent[0].text,/Guardo até 200 mensagens/);});
test('non-owner status hides implementation details',async t=>{const x=setup(t);await x.ai.execute(x.context('on'));await x.ai.execute(x.context('status',null,{isDono:false}));assert.equal(x.sent.at(-1).text,'🟢 IA ativada.');});

test('simple greetings reply locally without model call and preserve reply linkage',async t=>{const x=setup(t);await x.ai.execute(x.context('on'));await x.ai.execute(x.context('oi!',x.sent[0].id,{iaContinuation:true}));assert.equal(x.calls.length,0);assert.match(x.sent.at(-1).text,/Tudo certo/);assert.equal(x.ai.matches(group,x.sent.at(-1).id),true);x.advance();await x.ai.execute(x.context('Qual é a capital do Brasil?',x.sent.at(-1).id,{iaContinuation:true}));assert.equal(x.calls.length,1);assert.equal(x.calls[0].keep_alive,'5m');assert.equal(x.calls[0].think,false);assert.equal(x.calls[0].options.num_predict,160);assert.equal(x.calls[0].options.num_ctx,2048);assert.equal(x.calls[0].messages[1].content,'oi!');});

test('model gets relevant live commands, correct prefix and follow-up context',async t=>{
 const x=setup(t);
 const opts={prefix:'!',iaCommands:[{name:'velha',description:'Jogo da velha',category:'jogos'},{name:'figaudio',description:'figurinha com som',category:'midias'}]};
 await x.ai.execute(x.context('on',null,opts));
 await x.ai.execute(x.context('Como jogar velha?',null,opts));
 const prompt=x.calls[0].messages[0].content;
 assert.match(prompt,/!velha aceitar/);
 assert.doesNotMatch(prompt,/!figaudio/);
 x.advance();
 await x.ai.execute(x.context('E contra você?',x.sent.at(-1).id,{...opts,iaContinuation:true}));
 assert.match(x.calls[1].messages[0].content,/!velha facil/);
 x.advance();
 await x.ai.execute(x.context('como usar figaudio?',null,{...opts,iaCommands:[]}));
 assert.doesNotMatch(x.calls[2].messages[0].content,/!figaudio/);
});

test('casual conversation and retry stay on the original question', async t => {
 const x = setup(t);
 const opts = {iaCommands:[{name:'namorada', description:'vinganca do grupo'}]};
 await x.ai.execute(x.context('on'));
 const question = 'vc sabe como eu consigo uma namorada?';
 await x.ai.execute(x.context(question,null,opts));
 x.advance();
 await x.ai.execute(x.context('ta bugado a msg fala dnv',x.sent.at(-1).id,{...opts,iaContinuation:true}));
 for (const call of x.calls) {
  assert.doesNotMatch(call.messages[0].content,/vinganca|menu/);
  assert.deepEqual(call.messages.slice(1),[{role:'user',content:question}]);
 }
 assert.equal(x.calls.length,2);
});

test('direct commands keep each sender’s recent conversation within the group', async t => {
 const x = setup(t);
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('Gosto de truco'));
 await x.ai.execute(x.context('Gosto de filmes',null,{sender:'outra pessoa'}));
 x.advance();
 await x.ai.execute(x.context('Do que eu gosto?'));
 const messages = x.calls.at(-1).messages;
 assert.equal(messages[1].content, 'Gosto de truco');
 assert.ok(messages.every(turn => !turn.content.includes('filmes')));
});

test('natural music request gets the installed play command with the group prefix', async t => {
 const x = setup(t);
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('como baixo música do youtube?',null,{prefix:'!',iaCommands:[{name:'play'}]}));
 assert.match(x.sent.at(-1).text,/!play nome da música\/mp3/);
 assert.equal(x.calls.length,0);
});

test('group context survives restart, deduplicates sync, and respects clear', async t => {
 const x = setup(t);
 await x.ai.execute(x.context('on'));
 const time = Date.now() - 10000;
 x.ai.recordGroup(group,'one',time,'Ana','Truco sábado');
 x.ai.recordGroup(group,'one',time,'Ana','Truco sábado');
 x.ai.recordGroup(other,'two',time,'Bia','Outro grupo');
 const calls = [];
 const restarted = createAI({file:x.file,request:async (_,opts) => {
  calls.push(JSON.parse(opts.body));
  return {ok:true,json:async()=>({message:{content:'Beleza.'}})};
 }});
 await restarted.execute(x.context('O que combinaram?'));
 assert.equal(calls[0].messages.at(-1).content.match(/Truco sábado/g)?.length,1);
 assert.doesNotMatch(calls[0].messages.at(-1).content,/Outro grupo/);
 await restarted.execute(x.context('limpar'));
 restarted.recordGroup(group,'one',time,'Ana','Truco sábado');
 await restarted.execute(x.context('O que combinaram?',null,{sender:'outro'}));
 assert.equal(calls[1].messages.at(-1).content,'O que combinaram?');
});

test('pedido livre, consulta contextual e continuação sem frases cadastradas',async t=>{
 const decisions=[{action:'responder',text:'Qual detalhe você quer saber sobre Suzano?'},{action:'clima',text:'hoje | Suzano'}]
 let prompt
 const x=setup(t,{request:async(url,opts)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3:1.7b'}]})
  prompt=JSON.parse(opts.body)
  const decision=decisions.shift(); return Response.json({message:{content:prompt.format?JSON.stringify(decision):decision.text}})
 }})
 await x.ai.execute(x.context('on'))
 const options={iaContinuation:'addressed',iaActions:[{name:'clima',description:'previsão'}],runAction:async(name,args,reply)=>{
  assert.equal(name,'clima');assert.equal(args,'hoje | Suzano');await reply('Previsão consultada')
 }}
 await x.ai.execute(x.context('Me fala de Suzano',null,options))
 assert.match(x.sent.at(-1).text,/Suzano/)
 x.advance()
 await x.ai.execute(x.context('preciso sair de guarda-chuva?',x.sent.at(-1).id,options))
 assert.ok(prompt.messages.some(m=>m.content.includes('Suzano')))
 assert.deepEqual(prompt.format.properties.action.enum,['responder','clima'])
 assert.equal(x.sent.at(-1).text,'Previsão consultada')
 assert.ok(x.ai.matches(group,x.sent.at(-1).id))
})

test('retoma conversa após reinício e esquece ao limpar o grupo',async t=>{
 const x=setup(t)
 await x.ai.execute(x.context('on'))
 await x.ai.execute(x.context('Tenho meia hora para estudar'))
 const id=x.sent.at(-1).id,calls=[]
 const ai=createAI({file:x.file,request:async(_,o)=>{calls.push(JSON.parse(o.body));return Response.json({message:{content:'Vamos dividir o tempo.'}})}})
 assert.ok(ai.matches(group,id))
 assert.ok(!ai.matches(other,id))
 await ai.execute(x.context('Como divido?',id,{iaContinuation:true}))
 assert.ok(calls.at(-1).messages.some(m=>m.content==='Tenho meia hora para estudar'))
 await ai.execute(x.context('limpar'))
 assert.ok(!createAI({file:x.file}).matches(group,id))
})

test('encaminha a previsão para a cidade e respeita indisponibilidade de ferramentas',async t=>{
 const {predictIntent,selectActions,weatherQuery}=await import('../ia-intents.mjs')
 const text='quero saber qual o clima hj em diadema'
 const intent=predictIntent(text)
 assert.equal(intent,'clima')
 assert.equal(weatherQuery(text,[],intent),'hoje | diadema')
 assert.deepEqual(selectActions(text,[{name:'pesquisar',description:'Busca na Wikipédia'}]),[])
 assert.equal(weatherQuery('e amanhã?',[{role:'assistant',content:'clima hoje | Diadema — previsão'}],null),'amanhã | Diadema')
 assert.equal(weatherQuery('e amanhã?',[],null),null)
 assert.equal(weatherQuery('vai chover semana que vem em Santos?',[],'clima'),null)
})


test('affection gets a casual reply without a new model conversation',async t=>{
 const x=setup(t);
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('bot, eu te amo ainda.',null,{runAction:async()=>{},iaActions:[]}));
 assert.match(x.sent.at(-1).text,/tamo junto/);
 assert.equal(x.calls.length,0);
});
test('repairs the screenshot nonsensical answer when challenged',async t=>{
 let calls=0;
 const x=setup(t,{request:async(url,opts)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3:1.7b'}]});
  calls++;
  return Response.json({message:{content:'Olá, eu sou Paneleiro, o bot que conta com a vida.'}});
 }});
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('conversa comigo'));
 x.advance();
 await x.ai.execute(x.context('conta com quem?',x.sent.at(-1).id,{iaContinuation:true}));
 assert.match(x.sent.at(-1).text,/falei nada com nada/);
 assert.equal(calls,1);
});
test('leaked corpus transcript is never sent; retry keeps real history and no template',async t=>{
 const calls=[];
 const x=setup(t,{request:async(url,opts)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3:1.7b'}]});
  calls.push(JSON.parse(opts.body));
  return Response.json({message:{content:calls.length===1?'Aqui está a conversa contínua: {"pessoa":"oi","resposta":"como posso ajudar"}':'Putz, o que rolou?'}});
 }});
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('Tô desanimado hoje',null,{runAction:async()=>{},iaActions:[]}));
 assert.equal(x.sent.at(-1).text,'Putz, o que rolou?');
 assert.equal(calls.length,2);
 assert.equal(calls[1].messages.at(-1).content,'Tô desanimado hoje');
 assert.doesNotMatch(calls[1].messages[0].content,/"pessoa"|"resposta"|Exemplo fictício/);
});
test('repeated invalid output produces conversational fallback, not an internal transcript',async t=>{
 let calls=0;
 const x=setup(t,{request:async(url)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3:1.7b'}]});
  calls++;
  return Response.json({message:{content:'Pessoa: oi\nAssistente: ola'}});
 }});
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('Como foi o jogo?'));
 assert.equal(calls,2);
 assert.match(x.sent.at(-1).text,/Me embananei/);
});

test('group currency typo routes to the real command, not exchange rates or hallucinated USD',async t=>{
 const x=setup(t);
 const currency={name:'moeda',aliases:['setmoeda','nomemoeda'],category:'admin',description:'Consulta ou altera o nome da moeda virtual do grupo.'};
 const opts={prefix:'!',iaCommands:[currency],iaActions:[{name:'cotacao',description:'cotação de moeda'}],runAction:async()=>{assert.fail('currency help must not execute an action')}};
 await x.ai.execute(x.context('on',null,opts));
 x.ai.recordGroup(group,'x',Date.now(),'Guilherme','USD');
 await x.ai.execute(x.context('como eu mudo a moeda do gruo msm?',x.sent[0].id,{...opts,iaContinuation:true}));
 const answer=x.sent.at(-1).text;
 assert.match(answer,/!moeda moedas/);
 assert.match(answer,/!moeda reset/);
 assert.match(answer,/preserva os saldos/);
 assert.doesNotMatch(answer,/USD|cotação/);
 assert.equal(x.calls.length,0);
});
test('command help follows actual availability and permission filters',async t=>{
 const x=setup(t);
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('como eu troco a moeda do grupo?',null,{isDono:false,isAdm:false,iaCommands:[]}));
 assert.match(x.sent.at(-1).text,/não está disponível/);
 assert.equal(x.calls.length,0);
 x.advance();
 await x.ai.execute(x.context('como ativo antilink?',null,{iaCommands:[{name:'antilink',description:'Ativa proteção.'}],runAction:async()=>assert.fail('help is not execution')}));
 assert.match(x.sent.at(-1).text,/\.antilink on/);
 assert.equal(x.calls.length,0);
});
test('repetition guard retries rambling output but does not reject a concise normal reply',async t=>{
 const {conversationArtifact}=await import('../ia-chat.mjs');
 assert.ok(conversationArtifact(('eu acredito que o formato do grupo é o formato USD, ').repeat(6)));
 assert.equal(conversationArtifact('KKKKKKK, essa foi boa!'),false);
 const {groupCurrencyHelp}=await import('../ia-knowledge.mjs');
 assert.ok(groupCurrencyHelp('como eu mudo a moeda do gruo msm?'));
 assert.equal(groupCurrencyHelp('quanto vale a moeda estrangeira em euro?'),false);
});

test('WhatsApp interjections stay short, natural and do not call the model',async t=>{
 const x=setup(t);
 await x.ai.execute(x.context('on'));
 const options={runAction:async()=>assert.fail('no action for interjections'),iaActions:[]};
 for(const [text,expected] of [['mano',/Fala|manda|Diz/],['ah',/Pois|isso|Saquei/],['kkkkkk',/KKKK/],['blz',/Fechou|Demorou|De boa/],['ue',/Eita|Qual|Oxe/],['ata',/Pois|isso|Saquei/]]){
  await x.ai.execute(x.context(text,x.sent.at(-1).id,{...options,iaContinuation:true}));
  assert.match(x.sent.at(-1).text,expected);
  assert.ok(x.sent.at(-1).text.length<45);
  x.advance();
 }
 assert.equal(x.calls.length,0);
});
test('screenshot service boilerplate is detected and regenerated',async t=>{
 const {conversationArtifact}=await import('../ia-chat.mjs');
 const bad='Desculpe se a expressão "mano" não foi bem-sucedida na sua mensagem anterior. Como um assistente de conversa, eu estou aqui por trás do seu pensamento e para ajudar. Se você precisar mais alguma coisa, fique à vontade para perguntar!';
 assert.ok(conversationArtifact(bad));
 assert.equal(conversationArtifact('Foi mal, eu errei a conta. O resultado certo é 24.'),false);
 let calls=0;
 const x=setup(t,{request:async url=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3:1.7b'}]});
  calls++;
  return Response.json({message:{content:calls===1?bad:'Não entendi essa parte, me explica melhor.'}});
 }});
 await x.ai.execute(x.context('on'));
 await x.ai.execute(x.context('tava falando daquele jogo'));
 assert.equal(calls,2);
 assert.equal(x.sent.at(-1).text,'Não entendi essa parte, me explica melhor.');
});
test('near-identical long responses across turns are rejected, deliberate restatements are allowed',async()=>{
 const {repetitiveTurn}=await import('../ia-chat.mjs');
 const last='Acho que vale a pena pensar no que você quer fazer antes de começar e organizar cada passo da tarefa.';
 const current='Acho que vale a pena pensar no que você quer fazer antes de começar e organizar cada passo da sua tarefa.';
 assert.ok(repetitiveTurn(current,[{role:'assistant',content:last}],'e o que mais?'));
 assert.equal(repetitiveTurn(current,[{role:'assistant',content:last}],'repete por favor'),false);
});


test('global AI flag blocks a group even if its per-group setting was enabled earlier',async t=>{
 const old=process.env.AI_ENABLED;process.env.AI_ENABLED='false';
 t.after(()=>{if(old===undefined)delete process.env.AI_ENABLED;else process.env.AI_ENABLED=old;});
 const x=setup(t);
 await x.ai.execute(x.context('on'));
 assert.equal(x.ai.enabled(group),false);
 assert.match(x.sent.at(-1).text,/desligada globalmente/);
});
