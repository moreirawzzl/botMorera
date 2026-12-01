import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createWelcomeStore,deliverWelcome,welcomeMessage} from '../welcome-service.mjs';
import {createRequire} from 'node:module';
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
 assert.deepEqual(sent[0][1],{text:'Oi @123 no Grupo $&',mentions:['123@s.whatsapp.net']});
 assert.equal(await deliverWelcome(sock,{id:group,action:'remove',participants:['123@s.whatsapp.net']},store),0);
 assert.equal(brand.name,'unchanged');
 const ctx={prefix:'.',args:['legenda','Nova','linha'],rawArgs:'legenda Nova\nlinha',from:group,isGroup:true,isAdm:true,welcomeSettings:store,reply:async()=>{}};
 await plugin.execute(ctx);assert.equal(brand.welcomeText,'Nova\nlinha');
 await plugin.execute({...ctx,isAdm:false,args:['off']});assert.equal(brand.welcome,true);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
