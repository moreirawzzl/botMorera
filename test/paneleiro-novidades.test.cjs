const test=require('node:test'),assert=require('node:assert/strict')
process.env.BOT_SHARED_DB='0'
const base='../hiyuki/arquivos/js/'
const pet=require(base+'paneleiro-pets'),people=require(base+'paneleiro-personagens'),draw=require(base+'paneleiro-desenho'),state=require(base+'paneleiro-novidades-state'),shared=require(base+'shared-store')
const hidetag=require('../hiyuki/plugins/admin/hidetag')
const shazam=require('../hiyuki/plugins/cmds-aleatorios/shazam')
const H=3600000,T=1700000000000
test('pets die at water deadline across restart and are not revived by feeding',()=>{
 const p=pet.adopt('gato','Luna',T)
 assert.equal(pet.update(p,T+12*H).water,50)
 assert.equal(pet.update(p,T+24*H).health,0)
 assert.equal(p.deadAt,T+24*H)
 const restored=JSON.parse(JSON.stringify(p))
 assert.ok(pet.care(restored,'drink',T+25*H).error)
 assert.equal(restored.deadAt,T+24*H)
})
test('food deadline independent from water, and care has cooldown',()=>{
 const p=pet.adopt('gato','Luna',T)
 assert.ok(pet.care(p,'drink',T+1000).error)
 assert.ok(pet.care(p,'drink',T+20*H).ok)
 assert.ok(pet.care(p,'drink',T+40*H).ok)
 assert.equal(pet.update(p,T+48*H).health,0)
 assert.equal(p.deadAt,T+48*H)
})
test('care restores food and water; playing increases affection',()=>{
 const p=pet.adopt('cachorro','Bob',T)
 assert.ok(pet.care(p,'feed',T+10*H).ok)
 assert.ok(pet.care(p,'drink',T+10*H).ok)
 assert.equal(pet.update(p,T+10*H).food,100)
 assert.equal(pet.update(p,T+10*H).water,100)
 assert.ok(pet.care(p,'play',T+10*H).ok)
 assert.equal(p.affection,10)
})
test('original guessing game narrows to each personality with truthful responses',()=>{
 for(let i=0;i<people.people.length;i++){
  const game={candidates:people.people.map((_,n)=>n),asked:[],question:null,guess:null}
  let result=people.next(game),steps=0
  while(!result.won&&!result.done&&steps++<60){
   const answer=game.guess!==null?(game.guess===i?'sim':'nao'):(people.people[i].t.has(game.question)?'sim':'nao')
   result=people.answer(game,answer)
  }
  assert.equal(result.name,people.people[i].name)
 }
})
test('unknown answer does not eliminate candidates, and does not repeat question',()=>{
 const game={candidates:people.people.map((_,i)=>i),asked:[],question:null,guess:null}
 people.next(game);const key=game.question,len=game.candidates.length
 people.answer(game,'nao sei');assert.equal(game.candidates.length,len);assert.notEqual(game.question,key)
})
test('drawing normalizes accents and hyphens and rejects partial guesses',()=>{
 // The real drawing manifest is installed separately and is not a source-code export.
 // Use an isolated fixture so this unit test does not depend on a downloaded dataset.
 const bank=[
  {answers:['guarda chuva'],hint:'objeto',art:'<path d="M 1 1 L 2 2"/>'},
  {answers:['oculos'],hint:'acessorio',art:'<path d="M 3 3 L 4 4"/>'}
 ]
 assert.ok(draw.matches(0,'GUARDA-CHUVA',bank))
 assert.ok(!draw.matches(0,'chuva',bank))
 assert.ok(draw.matches(1,'ÓCULOS',bank))
 assert.equal(draw.pick(0,bank,()=>0),1)
 assert.match(draw.svg(0,bank),/^<svg /)
})
test('shared database protects all mutating commands',()=>{
 for(const cmd of ['adivinhepersonagem','desenho','adotarpet','meupet','alimentarpet','aguapet','banhopet','brincarpet','hidetag'])assert.ok(shared.sharedCommand(cmd,'cmds-aleatorios'),cmd)
 const db={'123@g.us':{chamada:{x:{alias:'X'}},rank:{x:2}}};state.group(db,'123@g.us').pets.a={name:'Luna'}
 assert.equal(db['123@g.us'].chamada.x.alias,'X');assert.equal(db['123@g.us'].rank.x,2)
})
test('hidetag denies non-admins, deduplicates IDs, sends no visible list, and applies group cooldown',async()=>{
 let replies=[],sent=[]
 const c={isGroup:true,isAdm:false,from:'123@g.us',prefix:'.',q:'aviso',info:{key:{id:'a'}},groupMembers:[{id:'111@s.whatsapp.net'},{id:'111:2@s.whatsapp.net'},{id:'222@lid'}],reply:async x=>replies.push(x),columbina:{sendMessage:async(...a)=>sent.push(a)}}
 await hidetag.execute(c);assert.match(replies.pop(),/administradores/);assert.equal(sent.length,0)
 const originalRead=state.read,originalSave=state.save;let memory={}
 state.read=()=>structuredClone(memory);state.save=d=>{memory=structuredClone(d)}
 try{
  c.isAdm=true;await hidetag.execute(c);assert.equal(sent.length,1);assert.deepEqual(sent[0][1],{text:'aviso',mentions:['111@s.whatsapp.net','222@lid']})
  await hidetag.execute(c);assert.equal(sent.length,1);assert.match(replies.pop(),/Aguarde/)
 }finally{state.read=originalRead;state.save=originalSave}
})
test('music recognition sends a private multipart request and returns metadata without audio download',async()=>{
 const r=await shazam.recognize(Buffer.from('fake'),'test-token',async(url,opts)=>{
  assert.equal(url,'https://api.audd.io/');assert.equal(opts.redirect,'error')
  assert.equal(opts.body.get('api_token'),'test-token')
  assert.equal(opts.body.get('return'),'spotify')
  assert.equal(await opts.body.get('file').text(),'fake')
  return Response.json({status:'success',result:{title:'Track',artist:'Artist',spotify:{external_urls:{spotify:'https://open.spotify.com/track/abc'}}}})
 })
 assert.match(shazam.resultText(r),/https:\/\/open.spotify.com\/track\/abc/)
 assert.doesNotMatch(shazam.resultText({title:'Track',artist:'Artist',song_link:'https://evil.example/x'}),/evil/)
})
test('music recognition refuses view once and accepts quoted audio or video',()=>{
 const normalize=x=>x
 assert.equal(shazam.extract({viewOnceMessage:{message:{audioMessage:{}}}},normalize),null)
 assert.equal(shazam.extract({extendedTextMessage:{contextInfo:{quotedMessage:{viewOnceMessageV2:{message:{videoMessage:{}}}}}}},normalize),null)
 assert.equal(shazam.extract({extendedTextMessage:{contextInfo:{quotedMessage:{audioMessage:{mimetype:'audio/ogg'}}}}},normalize).type,'audio')
 assert.equal(shazam.extract({videoMessage:{mimetype:'video/mp4'}},normalize).type,'video')
})
