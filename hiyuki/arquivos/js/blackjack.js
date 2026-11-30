const fs=require('node:fs'),path=require('node:path'),{randomInt,randomUUID}=require('node:crypto')
const {members,match}=require('./resenhaMembros'),aura=require('./auraJogo')
const file=path.resolve(__dirname,'../../database/blackjack.json')
const read=()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{}
const save=d=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(d));fs.renameSync(file+'.tmp',file)}
const score=cards=>{let n=cards.reduce((s,c)=>s+(c.r==='A'?11:Math.min(Number(c.r)||10,10)),0),a=cards.filter(c=>c.r==='A').length;while(n>21&&a-- >0)n-=10;return n}
function deck(){const a=['A','2','3','4','5','6','7','8','9','10','J','Q','K'].flatMap(r=>['♠','♥','♦','♣'].map(s=>({r,s})));for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
const show=a=>a.map(c=>c.r+c.s).join(' | ')
const {render}=require('./blackjackVisual')
const queues=new Map()
async function board(c,s,caption,result){let img;try{img=await render(s,score,result,caption)}catch{}if(img)try{return await c.columbina.sendMessage(c.from,{image:img,caption},{quoted:c.info})}catch{}return c.reply(caption)}
async function execute(c){if(!c.isGroup)return c.reply('Jogue em um grupo. Aura é virtual, sem valor em dinheiro.');const rows=await members(c),me=await match(c,rows,c.sender);if(!me)return c.reply('Jogador não identificado.');const d=read(),g=d[c.from]||(d[c.from]={active:{},wins:{}}),cmd=c.prefix+'blackjack',q=c.q.trim().toLowerCase();let s=g.active[me.id];
 async function settle(result){s.result=result;save(d);const p=aura.finishBlackjack(c.from,s.id,result);if(p.error)return c.reply(p.error);if(result==='win'&&!s.counted){g.wins[me.id]=(g.wins[me.id]||0)+1;s.counted=true;}delete g.active[me.id];save(d);return board(c,s,'♠ BLACKJACK\nVocê: '+show(s.player)+' = '+score(s.player)+'\nMesa: '+show(s.dealer)+' = '+score(s.dealer)+'\n'+({win:'🏆 Vitória! +'+s.bet,lose:'Derrota. -'+s.bet,push:'Empate. Aposta devolvida.'})[result]+'\nSaldo: '+p.score+' '+aura.currency(c.from),result)}
 if(s?.result)return settle(s.result);
 if(s&&s.expires<Date.now())return settle('push');
 if(!s){if(!/^\d+$/.test(q))return c.reply('♠ BLACKJACK — 21\n'+cmd+' 100 — aposta 100 Aura virtual\n'+cmd+' comprar — recebe carta\n'+cmd+' parar — encerra sua mão\nChegue perto de 21 sem estourar. A mesa compra até 17. Empate devolve a aposta. Limite de 10 a 10000 Aura por partida, sem dinheiro real.');const bet=Number(q);if(!Number.isSafeInteger(bet)||bet<10||bet>10000)return c.reply('Aposta de 10 a 10000 Aura.');const id=randomUUID(),cards=deck();s={id,bet,player:[cards.pop(),cards.pop()],dealer:[cards.pop(),cards.pop()],deck:cards,expires:Date.now()+600000};const r=aura.reserveBlackjack(c.from,me.id,id,bet);if(r.error)return c.reply(r.error);g.active[me.id]=s;save(d);if(score(s.player)===21)return settle(score(s.dealer)===21?'push':'win');if(score(s.dealer)===21)return settle('lose');}
 else if(q==='comprar'){s.player.push(s.deck.pop());save(d);if(score(s.player)>21)return settle('lose');if(score(s.player)===21){while(score(s.dealer)<17)s.dealer.push(s.deck.pop());return settle(score(s.dealer)>21||score(s.player)>score(s.dealer)?'win':score(s.player)===score(s.dealer)?'push':'lose')}}
 else if(q==='parar'){while(score(s.dealer)<17)s.dealer.push(s.deck.pop());return settle(score(s.dealer)>21||score(s.player)>score(s.dealer)?'win':score(s.player)===score(s.dealer)?'push':'lose')}
 return board(c,s,'♠ BLACKJACK\nVocê: '+show(s.player)+' = '+score(s.player)+'\nMesa: '+show([s.dealer[0]])+' | 🂠\nAposta: '+s.bet+' '+aura.currency(c.from)+'\n'+cmd+' comprar — mais uma carta\n'+cmd+' parar — manter total\nNão ultrapasse 21.');
}
module.exports={score,execute(c){const prev=queues.get(c.from)||Promise.resolve();const next=prev.catch(()=>{}).then(()=>execute(c));queues.set(c.from,next);return next.finally(()=>{if(queues.get(c.from)===next)queues.delete(c.from)})}}
