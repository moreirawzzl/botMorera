import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import vm from 'node:vm'
const require=createRequire(import.meta.url),root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const group='123@g.us',alice='111@s.whatsapp.net',bob='222@s.whatsapp.net'
const card=r=>({r,s:'♣'}),cards=(...r)=>r.map(card)
function setup(){
 const state=new Map()
 const shared={read:(file,fallback)=>structuredClone(state.get(file)||fallback),save:(file,data)=>state.set(file,structuredClone(data))}
 function load(name,stubs){
  const file=resolve(root,'hiyuki/arquivos/js',name+'.js'),module={exports:{}}
  vm.runInThisContext('(function(require,module,exports,__dirname){'+readFileSync(file,'utf8')+'\n})',{filename:file})(id=>Object.hasOwn(stubs,id)?stubs[id]:require(id),module,module.exports,dirname(file))
  return module.exports
 }
 const aura=load('auraJogo',{'./shared-store':shared})
 const game=load('blackjack',{'./shared-store':shared,'./auraJogo':aura,'./resenhaMembros':{members:async()=>[],match:async(c)=>({id:c.sender})},'./blackjackVisual':{render:async()=>null}})
 const file=resolve(root,'hiyuki/database/blackjack.json')
 const save=g=>state.set(file,{[group]:structuredClone(g)})
 const get=()=>state.get(file)[group]
 const balance=id=>aura.ranking(group,[id])[0].score
 const run=(q,id=alice)=>game.execute({isGroup:true,from:group,sender:id,prefix:'.',q,reply:async text=>text,columbina:{sendMessage:async(jid,p)=>p.text||p.caption}})
 function solo(ranks=['8','8'],shoe=['10','3','2'],dealer=['10','8']){
  assert.equal(aura.reserveBlackjack(group,alice,'solo',100).ok,true)
  save({active:{[alice]:{id:'solo',bet:100,hands:[{cards:cards(...ranks),bet:100,done:false}],current:0,deck:cards(...shoe),dealer:cards(...dealer),expires:Date.now()+600000}},wins:{}})
 }
 function table(){
  assert.equal(aura.reserveBlackjack(group,alice,'a',100).ok,true)
  assert.equal(aura.reserveBlackjack(group,bob,'b',100).ok,true)
  save({active:{},wins:{},table:{id:'table',host:alice,phase:'playing',current:0,expires:Date.now()+600000,players:[{id:alice,key:'a',bet:100,cards:cards('8','8'),done:false},{id:bob,key:'b',bet:100,cards:cards('10','9'),done:false}],deck:cards('3','K','2'),dealer:cards('10','8')}})
 }
 return {aura,game,get,save,solo,table,run,balance}
}
test('solo split keeps the second hand waiting and pays each hand separately',async()=>{
 const x=setup();x.solo()
 const msg=await x.run('separar');let s=x.get().active[alice]
 assert.equal(s.current,0);assert.deepEqual(s.hands.map(h=>h.cards.map(c=>c.r)),[['8','2'],['8']]);assert.match(msg,/aguardando sua vez/);assert.equal(x.balance(alice),800)
 await x.run('comprar');s=x.get().active[alice];assert.deepEqual(s.hands[0].cards.map(c=>c.r),['8','2','3']);assert.equal(s.hands[1].cards.length,1)
 await x.run('parar');s=x.get().active[alice];assert.equal(s.current,1);assert.deepEqual(s.hands[1].cards.map(c=>c.r),['8','10'])
 const end=await x.run('parar');assert.match(end,/DERROTA/);assert.match(end,/EMPATE/);assert.equal(x.balance(alice),900);assert.equal(x.get().active[alice],undefined)
})
test('a split 21 is a regular win, not natural; split aces immediately end both hands',async()=>{
 const x=setup();x.solo(['A','A'],['K','10'])
 const result=await x.run('separar');assert.match(result,/VITÓRIA/);assert.doesNotMatch(result,/BLACKJACK NATURAL/);assert.equal(x.balance(alice),1200)
})
test('table split does not advance to the next player until both hands end',async()=>{
 const x=setup();x.table()
 await x.run('separar');let t=x.get().table
 assert.equal(t.current,0);assert.equal(t.players[0].hands[1].cards.length,1);assert.equal(x.balance(alice),800)
 assert.match(await x.run('comprar',bob),/Ainda não é sua vez/)
 await x.run('parar');t=x.get().table;assert.equal(t.current,0);assert.equal(t.players[0].current,1);assert.equal(t.players[0].hands[1].cards[1].r,'K')
 await x.run('parar');t=x.get().table;assert.equal(t.current,1)
 const result=await x.run('parar',bob);assert.match(result,/Mão 1:.*DERROTA/);assert.match(result,/Mão 2:.*EMPATE/);assert.equal(x.balance(alice),900);assert.equal(x.balance(bob),1100);assert.equal(x.get().table,undefined)
})
test('insufficient balance leaves cards and original stake unchanged',async()=>{
 const x=setup();x.solo();x.aura.removeAura(group,alice,850)
 assert.match(await x.run('separar'),/Aura insuficiente/);const s=x.get().active[alice];assert.equal(s.hands.length,1);assert.equal(s.deck.length,3);assert.equal(x.balance(alice),50)
})
test('table cancellation refunds both split stakes and any double exactly once',async()=>{
 const x=setup();x.table();await x.run('separar');await x.run('dobrar')
 assert.equal(x.balance(alice),700);assert.match(await x.run('cancelar'),/devolvidas/);assert.equal(x.balance(alice),1000);assert.equal(x.balance(bob),1000);x.aura.cancelBlackjack(group,'a');assert.equal(x.balance(alice),1000)
})
test('second hand is automatically activated if the first hits 21 after split',async()=>{
 const x=setup();x.solo(['10','10'],['8','A'])
 await x.run('separar');const s=x.get().active[alice];assert.equal(s.hands[0].done,true);assert.equal(s.current,1);assert.deepEqual(s.hands[1].cards.map(c=>c.r),['10','8'])
})

test('an interrupted split resumes without charging the additional stake twice',async()=>{
 const x=setup();x.solo();const g=x.get()
 g.active[alice].pending={op:'split',amount:100};x.save(g)
 assert.equal(x.aura.expandBlackjack(group,'solo','split',100).ok,true)
 await x.run('status');assert.equal(x.balance(alice),800);assert.equal(x.get().active[alice].hands.length,2)
 assert.match(await x.run('separar'),/uma vez por partida/);assert.equal(x.balance(alice),800)
})
test('doubling the second hand leaves the first stake unchanged',async()=>{
 const x=setup();x.solo(['8','8'],['3','10','2'])
 await x.run('separar');await x.run('parar')
 const end=await x.run('dobrar');assert.match(end,/Mão 1:.*\nDERROTA • aposta 100/);assert.match(end,/Mão 2:.*\nVITÓRIA • aposta 200/);assert.equal(x.balance(alice),1100)
})
