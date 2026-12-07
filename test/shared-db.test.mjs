import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
process.env.BOT_SHARED_DB='1';
process.env.BOT_SUPABASE_URL='https://synthetic.supabase.co';
process.env.BOT_SUPABASE_KEY='synthetic';process.env.BOT_DB_EMAIL='synthetic@example.invalid';process.env.BOT_DB_PASSWORD='synthetic';
const require=createRequire(import.meta.url),shared=require('../hiyuki/arquivos/js/shared-store.js'),aura=require('../hiyuki/arquivos/js/auraJogo.js');
let committed=false,duplicates=false,seenBody;
globalThis.fetch=async(url,opts)=>{
 const body=opts.body?JSON.parse(opts.body):null;
 if(url.includes('/auth/'))return Response.json({access_token:'synthetic',expires_in:3600});
 if(url.endsWith('/paneleiro_claim'))return Response.json(duplicates?{status:'duplicate'}:{status:'ready',documents:{'aura-jogo.json':{}},rank:{},revision:1});
 if(url.endsWith('/paneleiro_complete')){seenBody=body;committed=true;return Response.json(true)}
 if(url.endsWith('/paneleiro_release'))return Response.json(true);
 throw Error('Unexpected fetch');
};
test('shared mode does not read local state out of scope',()=>{assert.throws(()=>aura.ranking('test@g.us',['player']),/fora da transação/)});
test('shared database can be required for deployments that must not use local balances',()=>{
 assert.deepEqual(shared.resolveSharedDbMode({BOT_SHARED_DB:'1',BOT_REQUIRE_SHARED_DB:'1'}),{enabled:true,required:true});
 assert.deepEqual(shared.resolveSharedDbMode({BOT_SHARED_DB:'0',BOT_REQUIRE_SHARED_DB:'1'}),{enabled:false,required:true});
 assert.deepEqual(shared.resolveSharedDbMode({BOT_SHARED_DB:'0'}),{enabled:false,required:false});
});
test('state is committed before reply and duplicate is not executed',async()=>{
 const ctx={from:'test@g.us',info:{key:{id:'message'}},columbina:{sendMessage:async()=>{assert.ok(committed)}},reply:async()=>{assert.ok(committed)}};
 const plugin={category:'resenha',execute:async c=>{aura.addAura(c.from,'player',200);await c.reply('ok')}};
 await shared.command(ctx,'aura',plugin);
 assert.equal(seenBody.p_documents['aura-jogo.json']['test@g.us'].players.player.score,1200);
 duplicates=true;await shared.command(ctx,'aura',{...plugin,execute:()=>{throw Error('duplicate executed')}});
});

test('addaura accepts amounts above one million and rejects unsafe balances',async()=>{
 duplicates=false;
 const group='test@g.us',ctx={from:group,info:{key:{id:'large-aura'}},columbina:{sendMessage:async()=>{}},reply:async()=>{}};
 await shared.command(ctx,'addaura',{category:'dono',execute:async()=>{
  assert.equal(aura.addAura(group,'player',50_000_000).score,50_001_000);
  assert.ok(aura.addAura(group,'player',Number.MAX_SAFE_INTEGER).error);
  assert.ok(aura.addAura(group,'player',-1).error);
  assert.ok(aura.addAura(group,'player',1.5).error);
  assert.ok(aura.removeAura(group,'player',1_000_001).error);
 }});
 assert.equal(seenBody.p_documents['aura-jogo.json'][group].players.player.score,50_001_000);
});
