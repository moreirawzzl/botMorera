const shared=require('./shared-store')
const fs=require('node:fs'),path=require('node:path'),{randomInt,randomUUID}=require('node:crypto')
const {members,match}=require('./resenhaMembros'),aura=require('./auraJogo'),{render}=require('./blackjackVisual')
const file=path.resolve(__dirname,'../../database/blackjack.json')
const read=()=>shared.read(file,{},()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{})
const save=d=>shared.save(file,d,()=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(d));fs.renameSync(file+'.tmp',file)})
const value=c=>c.r==='A'?11:Math.min(Number(c.r)||10,10)
const score=cards=>{let n=cards.reduce((s,c)=>s+value(c),0),a=cards.filter(c=>c.r==='A').length;while(n>21&&a-- >0)n-=10;return n}
const canSplit=cards=>cards.length===2&&value(cards[0])===value(cards[1])
function outcome(cards,dealer){const n=score(cards),m=score(dealer);return n>21?'lose':m>21||n>m?'win':n===m?'push':'lose'}
function deck(){const a=['A','2','3','4','5','6','7','8','9','10','J','Q','K'].flatMap(r=>['♠','♥','♦','♣'].map(s=>({r,s})));for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function casinoShoe(){const cards=Array.from({length:6},()=>deck()).flat();for(let i=cards.length-1;i>0;i--){const j=randomInt(i+1);[cards[i],cards[j]]=[cards[j],cards[i]]}return cards}
const show=a=>a.map(c=>c.r+c.s).join(' | ')
const queues=new Map()
const labels={win:'VITÓRIA',lose:'DERROTA',push:'EMPATE',natural:'BLACKJACK NATURAL'}
async function board(c,s,caption,results){let img;try{img=await render(s,score,results)}catch{}if(img)try{return await c.columbina.sendMessage(c.from,{image:img,caption},{quoted:c.info})}catch{}return c.reply(caption)}
const TABLE_MAX_PLAYERS=7,TABLE_LOBBY_MS=5*60*1000,TABLE_TURN_MS=10*60*1000
const tableTag=id=>'@'+String(id).split('@')[0]
function tableSend(c,text,mentions=[]){return c.columbina.sendMessage(c.from,{text,mentions:[...new Set(mentions)]},{quoted:c.info})}
function tableStatus(c,t,coin,note=''){
 const cmd=(c.prefix||'.')+'blackjack';const current=t.phase==='playing'?t.players[t.current]?.id:null
 const dealer=t.phase==='lobby'?'aguardando início':t.phase==='playing'?show([t.dealer[0]])+' | 🂠':show(t.dealer||[])
 const lines=t.players.map((p,i)=>{
  let line=(i+1)+'. '+tableTag(p.id)+' — aposta '+p.bet.toLocaleString('pt-BR')+' '+coin
  if(t.phase==='playing')line+=' — '+show(p.cards)+' = '+score(p.cards)+(i===t.current&&!p.done?' — SUA VEZ':p.done?' — encerrada':' — aguardando')
  return line
 }).join('\n')||'Ainda ninguém entrou.'
 const title=t.phase==='lobby'?'🟩 INSCRIÇÕES ABERTAS':t.phase==='playing'?'🃏 RODADA EM ANDAMENTO':'🎰 MESA DE BLACKJACK'
 const tail=t.phase==='lobby'?'Entre com '+cmd+' entrar <aposta>; anfitrião inicia com '+cmd+' iniciar; saia com '+cmd+' sair ou cancele com '+cmd+' cancelar.':t.phase==='playing'?'Use '+cmd+' comprar ou '+cmd+' parar na sua vez.':''
 return tableSend(c,'🎰 *BLACKJACK • AURA VIRTUAL*\n'+title+'\nBanca: '+dealer+'\n\n'+lines+(note?'\n\n'+note:'')+(tail?'\n\n'+tail:'')+'\nApenas pontos virtuais do grupo; sem dinheiro real.',current?[current]:[])
}
function recoverTablePending(d,g,t,groupId){
 const p=t.pending
 if(!p)return {ok:true}
 const r=aura.reserveBlackjack(groupId,p.id,p.key,p.amount)
 if(r.error){
  delete t.pending
  if(!t.players.length)delete g.table
  save(d)
  return r
 }
 if(!t.players.some(x=>x.id===p.id))t.players.push({id:p.id,bet:p.amount,key:p.key,cards:[],done:false})
 delete t.pending;t.expires=Date.now()+TABLE_LOBBY_MS;save(d)
 return {ok:true}
}
function reserveSeat(d,g,t,groupId,id,amount){
 t.pending={id,amount,key:t.id+':'+randomUUID()}
 save(d)
 return recoverTablePending(d,g,t,groupId)
}
async function cancelTable(c,d,g,t,message){
 t.phase='cancelling';save(d)
 for(const p of t.players){
  const r=aura.cancelBlackjack(c.from,p.key)
  if(r.error)return c.reply('Não consegui devolver uma das apostas. A mesa foi preservada para tentar novamente: '+r.error)
 }
 delete g.table;save(d)
 return c.reply(message)
}
function resultForTable(p,dealer){
 const pn=score(p.cards),dn=score(dealer),playerNatural=p.cards.length===2&&pn===21,dealerNatural=dealer.length===2&&dn===21
 if(dealerNatural)return playerNatural?'push':'lose'
 if(playerNatural)return 'natural'
 return outcome(p.cards,dealer)
}
async function settleTable(c,d,g,t,coin){
 const mentions=[]
 for(let i=0;i<t.players.length;i++){
  const p=t.players[i]
  if(!p.settled){
   const r=aura.finishBlackjack(c.from,p.key,t.results[i])
   if(r.error)return c.reply('A rodada foi preservada, mas não consegui fechar todas as apostas: '+r.error)
   p.net=r.net;p.balance=r.score;p.settled=true
   if((t.results[i]==='win'||t.results[i]==='natural')&&!p.counted){g.wins[p.id]=(g.wins[p.id]||0)+1;p.counted=true}
   save(d)
  }
  mentions.push(p.id)
 }
 const lines=t.players.map((p,i)=>((i+1)+'. '+tableTag(p.id)+' — '+show(p.cards)+' = '+score(p.cards)+'\n'+labels[t.results[i]]+' • líquido '+(p.net>0?'+':'')+p.net.toLocaleString('pt-BR')+' '+coin+' • saldo '+p.balance.toLocaleString('pt-BR'))).join('\n\n')
 const text='🏁 *RODADA ENCERRADA*\nBanca: '+show(t.dealer)+' = '+score(t.dealer)+'\n\n'+lines+'\n\nAura é pontuação virtual do grupo; sem dinheiro real.'
 delete g.table;save(d)
 return tableSend(c,text,mentions)
}
async function advanceTable(c,d,g,t,cmd,coin){
 if(t.phase==='settling')return settleTable(c,d,g,t,coin)
 while(t.current<t.players.length&&t.players[t.current].done)t.current++
 if(t.current<t.players.length){
  t.expires=Date.now()+TABLE_TURN_MS;save(d)
  return tableStatus(c,t,coin,'Vez de '+tableTag(t.players[t.current].id)+': '+cmd+' comprar ou '+cmd+' parar.')
 }
 if(t.players.some(p=>score(p.cards)<=21))while(score(t.dealer)<17)t.dealer.push(t.deck.pop())
 t.results=t.players.map(p=>resultForTable(p,t.dealer));t.phase='settling';save(d)
 return settleTable(c,d,g,t,coin)
}
async function executeTable(c,d,g,me,q,cmd,coin){
 let t=g.table
 const [action,arg]=q.split(/\s+/)
 if(t?.phase==='settling')return settleTable(c,d,g,t,coin)
 if(t?.phase==='cancelling')return cancelTable(c,d,g,t,'Mesa cancelada; todas as apostas foram devolvidas.')
 if(t?.pending){
  const r=recoverTablePending(d,g,t,c.from)
  if(r.error)return c.reply(r.error)
  t=g.table
 }
 if(t&&t.expires<Date.now())return cancelTable(c,d,g,t,'A mesa expirou; todas as apostas foram devolvidas.')
 if(action==='abrir'){
  if(t)return c.reply('Já existe uma mesa neste grupo. Use '+cmd+' status.')
  if(g.active?.[me.id])return c.reply('Termine sua partida individual antes de abrir a mesa.')
  const amount=Number(arg)
  if(!arg||!(/^\d+$/.test(arg))||!Number.isSafeInteger(amount)||amount<10)return c.reply('Use '+cmd+' abrir <aposta>, com mínimo de 10 '+coin+'.')
  t={id:randomUUID(),host:me.id,phase:'lobby',players:[],created:Date.now(),expires:Date.now()+TABLE_LOBBY_MS,pending:null}
  g.table=t;save(d)
  const r=reserveSeat(d,g,t,c.from,me.id,amount)
  if(r.error)return c.reply(r.error)
  return tableStatus(c,t,coin,'Você abriu a mesa e já está no primeiro assento. São necessários pelo menos 2 jogadores; máximo de '+TABLE_MAX_PLAYERS+'.')
 }
 if(action==='entrar'){
  if(!t)return c.reply('Não há mesa aberta. Crie uma com '+cmd+' abrir <aposta>.')
  if(t.phase!=='lobby')return c.reply('A rodada já começou; não é possível entrar agora.')
  if(g.active?.[me.id])return c.reply('Termine sua partida individual antes de entrar na mesa.')
  if(t.players.some(p=>p.id===me.id))return c.reply('Você já está nesta mesa.')
  if(t.players.length>=TABLE_MAX_PLAYERS)return c.reply('A mesa já está cheia ('+TABLE_MAX_PLAYERS+' jogadores).')
  const amount=Number(arg)
  if(!arg||!(/^\d+$/.test(arg))||!Number.isSafeInteger(amount)||amount<10)return c.reply('Use '+cmd+' entrar <aposta>, com mínimo de 10 '+coin+'.')
  const r=reserveSeat(d,g,t,c.from,me.id,amount)
  if(r.error)return c.reply(r.error)
  return tableStatus(c,t,coin,tableTag(me.id)+' entrou na mesa.')
 }
 if(action==='sair'){
  if(!t)return c.reply('Não há mesa aberta neste grupo.')
  if(t.phase!=='lobby')return c.reply('A rodada já começou. Use '+cmd+' parar na sua vez.')
  const i=t.players.findIndex(p=>p.id===me.id)
  if(i<0)return c.reply('Você não está nesta mesa.')
  const p=t.players[i],r=aura.cancelBlackjack(c.from,p.key)
  if(r.error)return c.reply(r.error)
  t.players.splice(i,1)
  if(t.host===me.id)t.host=t.players[0]?.id||null
  if(!t.players.length){delete g.table;save(d);return c.reply('Você saiu; a aposta foi devolvida e a mesa foi fechada.')}
  t.expires=Date.now()+TABLE_LOBBY_MS;save(d)
  return tableStatus(c,t,coin,'Você saiu; sua aposta foi devolvida.')
 }
 if(action==='cancelar'){
  if(!t)return c.reply('Não há mesa aberta neste grupo.')
  if(t.host!==me.id)return c.reply('Só o anfitrião pode cancelar a mesa.')
  return cancelTable(c,d,g,t,'Mesa cancelada pelo anfitrião; todas as apostas foram devolvidas.')
 }
 if(action==='status'&&t)return tableStatus(c,t,coin)
 if(action==='iniciar'){
  if(!t)return c.reply('Não há mesa aberta. Crie uma com '+cmd+' abrir <aposta>.')
  if(t.phase!=='lobby')return c.reply('A rodada já foi iniciada.')
  if(t.host!==me.id)return c.reply('Só o anfitrião pode iniciar a rodada.')
  if(t.players.length<2)return c.reply('A mesa precisa de pelo menos 2 jogadores.')
  t.deck=casinoShoe();t.dealer=[t.deck.pop(),t.deck.pop()]
  for(const p of t.players){p.cards=[t.deck.pop(),t.deck.pop()];p.done=score(p.cards)===21}
  if(score(t.dealer)===21)for(const p of t.players)p.done=true
  t.phase='playing';t.current=0;t.expires=Date.now()+TABLE_TURN_MS;save(d)
  return advanceTable(c,d,g,t,cmd,coin)
 }
 if(!t){
  if(['entrar','sair','cancelar','iniciar'].includes(action))return c.reply('Não há mesa aberta neste grupo.')
  return undefined
 }
 if(t.phase==='lobby')return tableStatus(c,t,coin,'A mesa está aberta. Entre com '+cmd+' entrar <aposta>; o anfitrião inicia com '+cmd+' iniciar.')
 if(t.phase!=='playing')return c.reply('A mesa está sendo encerrada; tente novamente em instantes.')
 const p=t.players[t.current]
 if(!p)return c.reply('A rodada está sendo finalizada.')
 if(action==='comprar'){
  if(p.id!==me.id)return c.reply('Ainda não é sua vez. A mesa está aguardando '+tableTag(p.id)+'.')
  p.cards.push(t.deck.pop());if(score(p.cards)>=21)p.done=true
  t.expires=Date.now()+TABLE_TURN_MS;save(d)
  return advanceTable(c,d,g,t,cmd,coin)
 }
 if(action==='parar'){
  if(p.id!==me.id)return c.reply('Ainda não é sua vez. A mesa está aguardando '+tableTag(p.id)+'.')
  p.done=true;t.expires=Date.now()+TABLE_TURN_MS;save(d)
  return advanceTable(c,d,g,t,cmd,coin)
 }
 if(action==='status')return tableStatus(c,t,coin)
 return tableStatus(c,t,coin,'Use '+cmd+' comprar ou '+cmd+' parar quando chegar sua vez.')
}
async function execute(c){
 if(!c.isGroup)return c.reply('Jogue em um grupo. Aura é virtual, sem valor em dinheiro.');
 const rows=await members(c),me=await match(c,rows,c.sender);if(!me)return c.reply('Jogador não identificado.');
 const d=read(),g=d[c.from]||(d[c.from]={active:{},wins:{}}),cmd=c.prefix+'blackjack',q=c.q.trim().toLowerCase(),coin=aura.currency(c.from);let s=g.active[me.id];
 const help=()=>c.reply('♠ BLACKJACK — 21\n\n'+cmd+' 100 — iniciar com 100 '+coin+' virtual\n'+cmd+' comprar — receber carta\n'+cmd+' parar — manter total\n'+cmd+' dobrar — dobrar aposta, receber uma carta e encerrar a mão\n'+cmd+' separar — dividir duas cartas de mesmo valor em duas mãos\n'+cmd+' status — ver a mesa\n\nIndividual: aposta mínima 10; blackjack natural paga 3:2; empate devolve a aposta. Mesa compartilhada: use '+cmd+' abrir <valor>, '+cmd+' entrar <valor>, '+cmd+' iniciar, '+cmd+' comprar, '+cmd+' parar, '+cmd+' status, '+cmd+' sair ou '+cmd+' cancelar. De 2 a 7 jogadores. Aura é virtual, sem dinheiro real.');
 if(q==='ajuda'||q==='regras')return help();
 const multi=await executeTable(c,d,g,me,q,cmd,coin);if(multi!==undefined)return multi;
 if(s&&!s.hands){s.hands=[{cards:s.player,bet:s.bet,done:false}];s.current=0;if(s.result)s.results=[s.result];save(d)}
 async function settle(results){s.results=results;save(d);const p=aura.finishBlackjack(c.from,s.id,results);if(p.error)return c.reply(p.error);if(results.some(x=>x==='win'||x==='natural')&&!s.counted){g.wins[me.id]=(g.wins[me.id]||0)+1;s.counted=true;}delete g.active[me.id];save(d);const net=p.net===undefined?null:p.net;return board(c,s,'♠ *RESULTADO DO BLACKJACK*\nMesa: '+show(s.dealer)+' = '+score(s.dealer)+'\n\n'+s.hands.map((h,i)=>'Mão '+(i+1)+': '+show(h.cards)+' = '+score(h.cards)+'\n'+labels[results[i]]+' • aposta '+h.bet+' '+coin).join('\n\n')+'\n\n'+(net===null?'': 'Resultado líquido: '+(net>0?'+':'')+net+' '+coin+'\n')+'Saldo: '+p.score+' '+coin,results)}
 async function advance(){while(s.current<s.hands.length&&s.hands[s.current].done)s.current++;save(d);if(s.current<s.hands.length)return display();if(s.hands.some(h=>score(h.cards)<=21))while(score(s.dealer)<17)s.dealer.push(s.deck.pop());save(d);return settle(s.hands.map(h=>outcome(h.cards,s.dealer)))}
 function display(){const h=s.hands[s.current],first=h.cards.length===2&&!h.done,split=s.hands.length===1&&first&&canSplit(h.cards);return board(c,s,'♠ *BLACKJACK*\nMesa: '+show([s.dealer[0]])+' | 🂠\n\n'+s.hands.map((v,i)=>(i===s.current?'▶️ ':'')+'Mão '+(i+1)+': '+show(v.cards)+' = '+score(v.cards)+' • '+v.bet+' '+coin+(v.done?' (encerrada)':'')).join('\n')+'\n\n'+cmd+' comprar — receber carta\n'+cmd+' parar — manter total'+(first?'\n'+cmd+' dobrar — adicionar '+h.bet+' e receber uma última carta':'')+(split?'\n'+cmd+' separar — adicionar '+h.bet+' e jogar duas mãos':'')+'\nNão ultrapasse 21.')}
 // Recover a reserved action after interruption, without charging it twice.
 function applyPending(){const p=s.pending;if(!p)return {ok:true};const r=p.op==='start'?aura.reserveBlackjack(c.from,me.id,s.id,s.bet):aura.expandBlackjack(c.from,s.id,p.op,p.amount);if(r.error){delete s.pending;if(p.op==='start')delete g.active[me.id];save(d);return r;}if(p.op==='split'){const h=s.hands[0],a=h.cards[0],b=h.cards[1];s.hands=[{cards:[a,s.deck.pop()],bet:h.bet,done:false},{cards:[b,s.deck.pop()],bet:h.bet,done:false}];for(const h of s.hands)h.done=a.r==='A'||score(h.cards)===21;s.current=0;}else if(p.op.startsWith('double')){const h=s.hands[p.index];h.bet+=p.amount;h.cards.push(s.deck.pop());h.done=true;}delete s.pending;save(d);return {ok:true};}
 if(s?.results)return settle(s.results);
 if(s?.pending){const op=s.pending.op,r=applyPending();if(r.error)return c.reply(r.error);if(op==='start'&&(score(s.hands[0].cards)===21||score(s.dealer)===21))return settle([score(s.hands[0].cards)===21?(score(s.dealer)===21?'push':'natural'):'lose']);return advance();}
 if(s&&s.expires<Date.now())return settle(s.hands.map(()=> 'push'));
 if(!s){if(!/^\d+$/.test(q))return help();const bet=Number(q);if(!Number.isSafeInteger(bet)||bet<10)return c.reply('Aposta mínima de 10 '+coin+'.');const cards=deck();s={id:randomUUID(),bet,hands:[{cards:[cards.pop(),cards.pop()],bet,done:false}],dealer:[cards.pop(),cards.pop()],deck:cards,current:0,expires:Date.now()+600000,pending:{op:'start'}};g.active[me.id]=s;save(d);const r=applyPending();if(r.error)return c.reply(r.error);if(score(s.hands[0].cards)===21||score(s.dealer)===21)return settle([score(s.hands[0].cards)===21?(score(s.dealer)===21?'push':'natural'):'lose']);return display();}
 if(s.current>=s.hands.length||s.hands[s.current].done)return advance();
 const h=s.hands[s.current];
 if(q==='comprar'){h.cards.push(s.deck.pop());if(score(h.cards)>=21)h.done=true;save(d);return advance();}
 if(q==='parar'){h.done=true;save(d);return advance();}
 if(q==='dobrar'){if(h.cards.length!==2)return c.reply('Só é possível dobrar com duas cartas na mão.');s.pending={op:'double'+s.current,index:s.current,amount:h.bet};save(d);const r=applyPending();if(r.error)return c.reply(r.error);return advance();}
 if(q==='separar'){if(s.hands.length!==1||!canSplit(h.cards))return c.reply('Separe apenas duas cartas iniciais de mesmo valor, uma vez por partida.');s.pending={op:'split',amount:h.bet};save(d);const r=applyPending();if(r.error)return c.reply(r.error);return advance();}
 return display();
}
async function shortcutActive(c){if(!c.isGroup)return false;const me=await match(c,await members(c),c.sender);if(!me)return false;const g=read()[c.from],s=g?.active?.[me.id],t=g?.table;return Boolean(s&&(s.expires>Date.now()||s.pending||s.results)||t?.phase==='playing'&&t.players?.[t.current]?.id===me.id);}
module.exports = {shortcutActive,score,canSplit,outcome,execute(c){const prev=queues.get(c.from)||Promise.resolve();const next=prev.catch(()=>{}).then(()=>execute(c));queues.set(c.from,next);return next.finally(()=>{if(queues.get(c.from)===next)queues.delete(c.from)})}}
