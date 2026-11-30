const {randomInt,randomUUID}=require('node:crypto')
const {members,match,tag}=require('./resenhaMembros')
const {gamePrize}=require('./auraJogo')
const ranks=['4','5','6','7','Q','J','K','A','2','3'],suits=['♦','♠','♥','♣']
function deck(){const d=ranks.flatMap(r=>suits.map(s=>({r,s})));for(let i=d.length-1;i>0;i--){const j=randomInt(i+1);[d[i],d[j]]=[d[j],d[i]]}return d}
function strength(c,vira){const m=ranks[(ranks.indexOf(vira.r)+1)%10];return c.r===m?10+suits.indexOf(c.s):ranks.indexOf(c.r)}
const label=c=>c.r+c.s
const games=new Map(),queues=new Map()
function deal(g){const d=deck();g.hands=[d.splice(0,3),d.splice(0,3)];g.vira=d.pop();g.table=[];g.rounds=[];g.turn=g.lead;g.first=g.lead;g.value=1;g.raise=null;g.raisedBy=null;g.phase='play';g.expires=Date.now()+180000}
function handWinner(rounds,first){const a=rounds.filter(x=>x===0).length,b=rounds.filter(x=>x===1).length;if(a>=2)return 0;if(b>=2)return 1;if(rounds.length===2&&rounds.includes(-1)){const win=rounds.find(x=>x!==-1);if(win!==undefined)return win}if(rounds.length===3){if(a>b)return 0;if(b>a)return 1;return rounds.find(x=>x!==-1)??first}return null}
async function execute(c){
 if(!c.isGroup)return c.reply('Inicie o Truco no grupo. As cartas são enviadas no privado.')
 const rows=await members(c),me=await match(c,rows,c.sender);if(!me)return c.reply('Não encontrei seu jogador.')
 const cmd=c.prefix+'truco',q=c.q.trim().toLowerCase(),send=(text,mentions=[])=>c.columbina.sendMessage(c.from,{text,mentions},{quoted:c.info})
 let g=games.get(c.from);if(g&&g.expires<Date.now()){games.delete(c.from);g=null}
 if(!g){if(q&&q!=='bot')return c.reply('Comece com '+cmd+' bot.');g={id:randomUUID(),player:me.id,score:[0,0],lead:randomInt(2)};deal(g);games.set(c.from,g);return announce(c,g,cmd,send)}
 if(g.player!==me.id)return c.reply('Já existe uma partida neste grupo. Aguarde o jogador terminar.')
 if(q==='desistir'){games.delete(c.from);return c.reply('Partida encerrada.')}
 if(!q||q==='status')return announce(c,g,cmd,send,false)
 if(g.phase==='response'){
  if(!['aceitar','correr','aumentar'].includes(q))return c.reply('Use '+cmd+' aceitar, correr ou aumentar.')
  if(q==='correr')return award(c,g,1,cmd,send)
  if(q==='aumentar'){
   if(g.raise>=12)return c.reply('Já vale 12. Aceite ou corra.')
   g.value=g.raise;g.raise=nextValue(g.value);g.raisedBy=0;
   return botRespond(c,g,cmd,send)
  }
  g.value=g.raise;g.raise=null;g.phase='play';return announce(c,g,cmd,send)
 }
 if(g.turn!==0)return c.reply('Aguarde a jogada do bot.')
 if(q==='pedir'||q==='truco'){
  if(g.value>=12||g.raisedBy===0)return c.reply('Você não pode aumentar agora.')
  g.raise=nextValue(g.value);g.raisedBy=0;return botRespond(c,g,cmd,send)
 }
 if(!/^[1-3]$/.test(q)||!g.hands[0][Number(q)-1])return c.reply('Use '+cmd+' 1, 2 ou 3 conforme suas cartas disponíveis, ou '+cmd+' pedir.')
 return play(c,g,0,Number(q)-1,cmd,send)
}
function nextValue(n){return ({1:3,3:6,6:9,9:12})[n]}
function view(g,cmd){return '🃏 TRUCO PAULISTA • Você '+g.score[0]+' × '+g.score[1]+' Bot\nVira: '+label(g.vira)+' • Manilha: '+ranks[(ranks.indexOf(g.vira.r)+1)%10]+'\nMão vale '+g.value+' ponto(s)\nMesa: '+(g.table.map(x=>(x.i===0?'Você':'Bot')+': '+label(x.card)).join(' | ')||'vazia')+'\nVazas: '+(g.rounds.map(x=>x===-1?'Empate':x===0?'Você':'Bot').join(' / ')||'nenhuma')+'\n'+(g.phase==='response'?'Bot pediu '+g.raise+'! '+cmd+' aceitar / correr / aumentar':g.turn===0?'Sua vez. Use '+cmd+' 1–3 ou pedir. Cartas no privado.':'Vez do bot.')}
async function announce(c,g,cmd,send,advance=true){
 g.expires=Date.now()+180000;
 try{await c.columbina.sendMessage(g.player,{text:'🃏 Suas cartas de truco\n'+g.hands[0].map((v,i)=>v?(i+1)+'. '+label(v):null).filter(Boolean).join('\n')+'\nJogue no grupo usando '+cmd+' 1, 2 ou 3.'})}catch{return c.reply('Não consegui enviar suas cartas no privado. Abra uma conversa com o bot e tente '+cmd+' status.')}
 await send(view(g,cmd),[g.player]);
 if(advance&&g.phase==='play'&&g.turn===1)return botTurn(c,g,cmd,send)
}
async function botTurn(c,g,cmd,send){
 const options=g.hands[1].map((card,i)=>({card,i})).filter(x=>x.card).sort((a,b)=>strength(a.card,g.vira)-strength(b.card,g.vira));
 if(g.value<12&&g.raisedBy!==1&&options.some(x=>strength(x.card,g.vira)>=10)&&randomInt(4)===0){g.raise=nextValue(g.value);g.raisedBy=1;g.phase='response';return send(view(g,cmd))}
 const prior=g.table[0];const chosen=prior?(options.find(x=>strength(x.card,g.vira)>strength(prior.card,g.vira))||options[0]):options[0];
 if(chosen)return play(c,g,1,chosen.i,cmd,send)
}
async function botRespond(c,g,cmd,send){
 const cards=g.hands[1].filter(Boolean);const good=cards.some(x=>strength(x,g.vira)>=8);
 if(!good&&randomInt(3)===0){await send('🏃 O bot correu!');return award(c,g,0,cmd,send)}
 g.value=g.raise;g.raise=null;g.phase='play';await send('🤝 O bot aceitou! A mão vale '+g.value+'.');return announce(c,g,cmd,send)
}
async function play(c,g,i,j,cmd,send){
 const card=g.hands[i][j];if(!card||g.turn!==i)return;
 g.hands[i][j]=null;g.table.push({i,card});g.expires=Date.now()+180000;
 await send((i===0?'Você':'Bot')+' jogou '+label(card)+'\nMesa: '+g.table.map(x=>label(x.card)).join(' × '));
 if(g.table.length===1){g.turn=1-i;return g.turn===1?botTurn(c,g,cmd,send):announce(c,g,cmd,send,false)}
 const [a,b]=g.table,sa=strength(a.card,g.vira),sb=strength(b.card,g.vira),win=sa===sb?-1:sa>sb?a.i:b.i;g.rounds.push(win);g.table=[];g.turn=win===-1?a.i:win;
 const winner=handWinner(g.rounds,g.first);if(winner!==null)return award(c,g,winner,cmd,send);
 return announce(c,g,cmd,send)
}
async function award(c,g,winner,cmd,send){g.score[winner]+=g.value;await send((winner===0?'Você':'Bot')+' venceu a mão! Placar: '+g.score.join(' × '));if(g.score[winner]>=12){games.delete(c.from);if(winner===0){const p=gamePrize(c.from,g.player,g.id);return send('🏆 '+tag(g.player)+' venceu o Truco!'+(p.ok?' +100 aura.':''),[g.player])}return send('🏆 O bot venceu a partida.')}g.lead=1-g.lead;deal(g);return announce(c,g,cmd,send)}
module.exports={strength,handWinner,execute(c){const prev=queues.get(c.from)||Promise.resolve();const next=prev.catch(()=>{}).then(()=>execute(c));queues.set(c.from,next);return next.finally(()=>{if(queues.get(c.from)===next)queues.delete(c.from)})}}
