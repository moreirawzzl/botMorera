import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createWelcomeStore,deliverWelcome,welcomeMessage} from '../welcome-service.mjs';
import {createRequire} from 'node:module';
import {GROUP_URL} from '../sticker-brand.mjs';
const require=createRequire(import.meta.url),plugin=require('../hiyuki/plugins/admin/bemvindo.js');
const group='123@g.us';
test('legacy settings preserved, independent departure, remote patch persists',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'welcome-'));
 try{
 fs.writeFileSync(path.join(dir,'welkon.json'),JSON.stringify([group]));
 fs.writeFileSync(path.join(dir,'legendas.json'),JSON.stringify({[group]:'Olá {nome}'}));
 const local=createWelcomeStore({dir,remote:null});
 assert.equal((await local.get(group)).welcome,true);
 await local.patch(group,{goodbye:false});
 assert.equal((await createWelcomeStore({dir,remote:null}).get(group)).goodbye,false);
 let brand={name:'unchanged',welcome:false};
 const remote=async(jid,patch)=>{assert.equal(jid,group);if(patch)brand={...brand,...patch};return brand};
 const store=createWelcomeStore({dir,remote});
 assert.equal((await store.get(group)).welcome,false);
 await store.patch(group,{welcome:true,welcomeText:'Oi {nome} no {grupo}'});
 const sent=[],sock={groupMetadata:async()=>({subject:'Grupo $&'}),sendMessage:async(id,m)=>sent.push([id,m])};
 assert.equal(await deliverWelcome(sock,{id:group,action:'add',participants:[{id:'123:4@s.whatsapp.net'},'123@s.whatsapp.net',null]},store),1);
 assert.match(sent[0][1].text,/^Oi @123 no Grupo \$&/);
 assert.match(sent[0][1].text,/\.menu/);assert.match(sent[0][1].text,/\.figaudio/);assert.ok(sent[0][1].text.includes(GROUP_URL));assert.deepEqual(sent[0][1].mentions,['123@s.whatsapp.net']);
 assert.equal(await deliverWelcome(sock,{id:group,action:'remove',participants:['123@s.whatsapp.net']},store),0);
 assert.equal(brand.name,'unchanged');
 const ctx={prefix:'.',args:['legenda','Nova','linha'],rawArgs:'legenda Nova\nlinha',from:group,isGroup:true,isAdm:true,welcomeSettings:store,reply:async()=>{}};
 await plugin.execute(ctx);assert.equal(brand.welcomeText,'Nova\nlinha');
 await plugin.execute({...ctx,isAdm:false,args:['off']});assert.equal(brand.welcome,true);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});


test('entry preserves custom prefix and departure has no command footer; preview matches',async()=>{
 const sent=[],sock={sendMessage:async(_,m)=>sent.push(m)}
 const store={get:async()=>({welcome:true,goodbye:true,welcomeText:'Olá {nome}!',goodbyeText:'Tchau {nome}!'})}
 await deliverWelcome(sock,{id:group,action:'add',participants:['123@lid']},store,'!')
 assert.match(sent[0].text,/!menu/);assert.match(sent[0].text,/!figaudio/);assert.ok(sent[0].text.includes(GROUP_URL))
 await deliverWelcome(sock,{id:group,action:'remove',participants:['123@lid']},store,'!')
 assert.equal(sent[1].text,'Tchau @123!')
 const c={from:group,prefix:'!',args:['test'],isGroup:true,isAdm:true,sender:'123@lid',welcomeSettings:store,
  welcomePreview:(member,template,entry)=>welcomeMessage(sock,group,member,template,{prefix:'!',includeCommands:entry}),
  columbina:sock,reply:async()=>{}}
 await plugin.execute(c);assert.match(sent[2].text,/!menu/);assert.match(sent[2].text,/!figaudio/)
 await plugin.execute({...c,args:['saida','test']});assert.doesNotMatch(sent[3].text,/!menu|!figaudio/)
})

test('new entrants receive active group rules even when custom welcome is off',async()=>{
 const sent=[],sock={sendMessage:async(_,message)=>sent.push(message)}
 const store={get:async()=>({welcome:false,goodbye:false,welcomeText:'',goodbyeText:''})}
 await deliverWelcome(sock,{id:group,action:'add',participants:['123@s.whatsapp.net']},store,'!',{
  status:{antilink:true,antiflood:true,antitodos:false},rules:'Não compartilhe links sem autorização.',joinRulesEnabled:true
 })
 assert.equal(sent.length,1)
 assert.match(sent[0].text,/Confira as regras vigentes/)
 assert.match(sent[0].text,/Não compartilhe links/)
 assert.match(sent[0].text,/terceira tentativa remove/)
 assert.match(sent[0].text,/7ª mensagem/)
 assert.match(sent[0].text,/!regras/);assert.ok(sent[0].text.includes(GROUP_URL))
 assert.deepEqual(sent[0].mentions,['123@s.whatsapp.net'])
})

test('entry uses rules configured through the group panel',async()=>{
 const sent=[],sock={sendMessage:async(_,message)=>sent.push(message)}
 const store={get:async()=>({welcome:false,goodbye:false})}
 await deliverWelcome(sock,{id:group,action:'add',participants:['456@s.whatsapp.net']},store,'!',{
  brand:{customization:{rules:'Não envie links de convite.'}},
  status:{antilink:false,antiflood:false,antitodos:false},joinRulesEnabled:true,
 })
 assert.match(sent[0].text,/Não envie links de convite/)
})


test('welcome delivery falls back to local settings when the panel is offline',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'welcome-offline-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'welkon.json'),JSON.stringify([group]));
 fs.writeFileSync(path.join(dir,'legendas.json'),JSON.stringify({[group]:'Bem-vindo {nome}!'}));
 const store=createWelcomeStore({dir,remote:async()=>{throw Error('painel offline')}});
 const sent=[],sock={sendMessage:async(id,message)=>sent.push({id,message})};
 const count=await deliverWelcome(sock,{id:group,action:'add',participants:['123@s.whatsapp.net']},store);
 assert.equal(count,1);
 assert.equal(sent.length,1);
 assert.match(sent[0].message.text,/Bem-vindo @123!/);
 assert.deepEqual(sent[0].message.mentions,['123@s.whatsapp.net']);
});


test('join rules flag off sends neither fallback rules nor rule footer, but preserves custom welcome',async()=>{
 const sent=[],sock={sendMessage:async(_,message)=>sent.push(message)};
 const noWelcome={get:async()=>({welcome:false,goodbye:false})};
 assert.equal(await deliverWelcome(sock,{id:group,action:'add',participants:['123@s.whatsapp.net']},noWelcome,'!',{joinRulesEnabled:false}),0);
 const custom={get:async()=>({welcome:true,goodbye:false,welcomeText:'Bem-vindo {nome}!'})};
 assert.equal(await deliverWelcome(sock,{id:group,action:'add',participants:['123@s.whatsapp.net']},custom,'!',{joinRulesEnabled:false}),1);
 assert.match(sent[0].text,/Bem-vindo/);
 assert.doesNotMatch(sent[0].text,/REGRAS VIGENTES/);
});


test('.boasvindas on/off persists locally across restarts and overrides stale panel values',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'welcome-toggle-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let panel={welcome:false,goodbye:false,welcomeText:'',goodbyeText:''};
 const remote=async(_jid,patch)=>{if(patch)panel={...panel,...patch};return {...panel}};
 const make=()=>createWelcomeStore({dir,remote});
 const replies=[];
 const run=async(store,action)=>plugin.execute({
  from:group,prefix:'.',args:[action],rawArgs:action,isGroup:true,isAdm:true,
  welcomeSettings:store,reply:async message=>replies.push(message)
 });
 await run(make(),'on');
 assert.equal((await make().get(group)).welcome,true);
 // Simulate a restarted process with the panel returning an old OFF snapshot.
 panel={welcome:false,goodbye:false,welcomeText:'',goodbyeText:''};
 assert.equal((await make().get(group)).welcome,true);
 await run(make(),'off');
 assert.equal((await make().get(group)).welcome,false);
 panel={welcome:true,goodbye:true,welcomeText:'',goodbyeText:''};
 assert.equal((await make().get(group)).welcome,false);
 assert.match(replies[0],/ativadas/);
 assert.match(replies[1],/desativadas/);
});

test('welcome toggle survives panel outage and still sends old-style greeting',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'welcome-local-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=createWelcomeStore({dir,remote:async()=>{throw Error('offline')}});
 await store.patch(group,{welcome:true,welcomeText:'Bem-vindo {nome} ao grupo!'});
 const restarted=createWelcomeStore({dir,remote:async()=>{throw Error('offline')}});
 const sent=[],sock={sendMessage:async(id,message)=>sent.push({id,message})};
 assert.equal(await deliverWelcome(sock,{id:group,action:'add',participants:['123@s.whatsapp.net']},restarted),1);
 assert.match(sent[0].message.text,/Bem-vindo @123 ao grupo!/);
 assert.deepEqual(sent[0].message.mentions,['123@s.whatsapp.net']);
});
