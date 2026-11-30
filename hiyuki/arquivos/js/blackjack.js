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
const show=a=>a.map(c=>c.r+c.s).join(' | ')
const queues=new Map()
const labels={win:'VITÓRIA',lose:'DERROTA',push:'EMPATE',natural:'BLACKJACK NATURAL'}
async function board(c,s,caption,results){let img;try{img=await render(s,score,results)}catch{}if(img)try{return await c.columbina.sendMessage(c.from,{image:img,caption},{quoted:c.info})}catch{}return c.reply(caption)}
async function execute(c){
 if(!c.isGroup)return c.reply('Jogue em um grupo. Aura é virtual, sem valor em dinheiro.');
 const rows=await members(c),me=await match(c,rows,c.sender);if(!me)return c.reply('Jogador não identificado.');
 const d=read(),g=d[c.from]||(d[c.from]={active:{},wins:{}}),cmd=c.prefix+'blackjack',q=c.q.trim().toLowerCase(),coin=aura.currency(c.from);let s=g.active[me.id];
 const help=()=>c.reply('♠ BLACKJACK — 21\n\n'+cmd+' 100 — iniciar com 100 '+coin+' virtual\n'+cmd+' comprar — receber carta\n'+cmd+' parar — manter total\n'+cmd+' dobrar — dobrar aposta, receber uma carta e encerrar a mão\n'+cmd+' separar — dividir duas cartas de mesmo valor em duas mãos\n'+cmd+' status — ver a mesa\n\nAposta inicial: 10 a 10.000. Blackjack natural paga 3:2 (arredondado para baixo em Aura inteira). Empate devolve a aposta. A mesa para em 17. Uma separação por partida; ás separado recebe uma carta por mão. Sem dinheiro real.');
 if(q==='ajuda'||q==='regras')return help();
 if(s&&!s.hands){s.hands=[{cards:s.player,bet:s.bet,done:false}];s.current=0;if(s.result)s.results=[s.result];save(d)}
 async function settle(results){s.results=results;save(d);const p=aura.finishBlackjack(c.from,s.id,results);if(p.error)return c.reply(p.error);if(results.some(x=>x==='win'||x==='natural')&&!s.counted){g.wins[me.id]=(g.wins[me.id]||0)+1;s.counted=true;}delete g.active[me.id];save(d);const net=p.net===undefined?null:p.net;return board(c,s,'♠ *RESULTADO DO BLACKJACK*\nMesa: '+show(s.dealer)+' = '+score(s.dealer)+'\n\n'+s.hands.map((h,i)=>'Mão '+(i+1)+': '+show(h.cards)+' = '+score(h.cards)+'\n'+labels[results[i]]+' • aposta '+h.bet+' '+coin).join('\n\n')+'\n\n'+(net===null?'': 'Resultado líquido: '+(net>0?'+':'')+net+' '+coin+'\n')+'Saldo: '+p.score+' '+coin,results)}
 async function advance(){while(s.current<s.hands.length&&s.hands[s.current].done)s.current++;save(d);if(s.current<s.hands.length)return display();if(s.hands.some(h=>score(h.cards)<=21))while(score(s.dealer)<17)s.dealer.push(s.deck.pop());save(d);return settle(s.hands.map(h=>outcome(h.cards,s.dealer)))}
 function display(){const h=s.hands[s.current],first=h.cards.length===2&&!h.done,split=s.hands.length===1&&first&&canSplit(h.cards);return board(c,s,'♠ *BLACKJACK*\nMesa: '+show([s.dealer[0]])+' | 🂠\n\n'+s.hands.map((v,i)=>(i===s.current?'▶️ ':'')+'Mão '+(i+1)+': '+show(v.cards)+' = '+score(v.cards)+' • '+v.bet+' '+coin+(v.done?' (encerrada)':'')).join('\n')+'\n\n'+cmd+' comprar — receber carta\n'+cmd+' parar — manter total'+(first?'\n'+cmd+' dobrar — adicionar '+h.bet+' e receber uma última carta':'')+(split?'\n'+cmd+' separar — adicionar '+h.bet+' e jogar duas mãos':'')+'\nNão ultrapasse 21.')}
 // Recover a reserved action after interruption, without charging it twice.
 function applyPending(){const p=s.pending;if(!p)return {ok:true};const r=p.op==='start'?aura.reserveBlackjack(c.from,me.id,s.id,s.bet):aura.expandBlackjack(c.from,s.id,p.op,p.amount);if(r.error){delete s.pending;if(p.op==='start')delete g.active[me.id];save(d);return r;}if(p.op==='split'){const h=s.hands[0],a=h.cards[0],b=h.cards[1];s.hands=[{cards:[a,s.deck.pop()],bet:h.bet,done:false},{cards:[b,s.deck.pop()],bet:h.bet,done:false}];for(const h of s.hands)h.done=a.r==='A'||score(h.cards)===21;s.current=0;}else if(p.op.startsWith('double')){const h=s.hands[p.index];h.bet+=p.amount;h.cards.push(s.deck.pop());h.done=true;}delete s.pending;save(d);return {ok:true};}
 if(s?.results)return settle(s.results);
 if(s?.pending){const op=s.pending.op,r=applyPending();if(r.error)return c.reply(r.error);if(op==='start'&&(score(s.hands[0].cards)===21||score(s.dealer)===21))return settle([score(s.hands[0].cards)===21?(score(s.dealer)===21?'push':'natural'):'lose']);return advance();}
 if(s&&s.expires<Date.now())return settle(s.hands.map(()=> 'push'));
 if(!s){if(!/^\d+$/.test(q))return help();const bet=Number(q);if(!Number.isSafeInteger(bet)||bet<10||bet>10000)return c.reply('Aposta de 10 a 10000 '+coin+'.');const cards=deck();s={id:randomUUID(),bet,hands:[{cards:[cards.pop(),cards.pop()],bet,done:false}],dealer:[cards.pop(),cards.pop()],deck:cards,current:0,expires:Date.now()+600000,pending:{op:'start'}};g.active[me.id]=s;save(d);const r=applyPending();if(r.error)return c.reply(r.error);if(score(s.hands[0].cards)===21||score(s.dealer)===21)return settle([score(s.hands[0].cards)===21?(score(s.dealer)===21?'push':'natural'):'lose']);return display();}
 if(s.current>=s.hands.length||s.hands[s.current].done)return advance();
 const h=s.hands[s.current];
 if(q==='comprar'){h.cards.push(s.deck.pop());if(score(h.cards)>=21)h.done=true;save(d);return advance();}
 if(q==='parar'){h.done=true;save(d);return advance();}
 if(q==='dobrar'){if(h.cards.length!==2)return c.reply('Só é possível dobrar com duas cartas na mão.');s.pending={op:'double'+s.current,index:s.current,amount:h.bet};save(d);const r=applyPending();if(r.error)return c.reply(r.error);return advance();}
 if(q==='separar'){if(s.hands.length!==1||!canSplit(h.cards))return c.reply('Separe apenas duas cartas iniciais de mesmo valor, uma vez por partida.');s.pending={op:'split',amount:h.bet};save(d);const r=applyPending();if(r.error)return c.reply(r.error);return advance();}
 return display();
}
async function shortcutActive(c){if(!c.isGroup)return false;const me=await match(c,await members(c),c.sender);const s=me&&read()[c.from]?.active?.[me.id];return Boolean(s&&(s.expires>Date.now()||s.pending||s.results));}
module.exports = {shortcutActive,score,canSplit,outcome,execute(c){const prev=queues.get(c.from)||Promise.resolve();const next=prev.catch(()=>{}).then(()=>execute(c));queues.set(c.from,next);return next.finally(()=>{if(queues.get(c.from)===next)queues.delete(c.from)})}}
