const shared=require('./shared-store')
const fs=require('node:fs'),path=require('node:path'),{randomInt}=require('node:crypto')
const file=path.resolve(__dirname,'../../database/aura-jogo.json')
function read(){return shared.read(file,{},()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{})}
function save(d){return shared.save(file,d,()=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(d));fs.renameSync(file+'.tmp',file)})}
const cooldown=5*60*1000
const groupIds=new WeakMap();
function reward(groupId,key,fallback){const n=globalThis.paneleiroCustomization?.(groupId)?.[key];return Number.isSafeInteger(n)&&n>=0&&n<=1000000?n:fallback;}
function group(d,id){const g=d[id]||(d[id]={players:{}});groupIds.set(g,id);return g;}
function player(g,id){return g.players[id]||(g.players[id]={score:reward(groupIds.get(g),'initialAura',1000),last:0})}
function ranking(groupId,ids){const d=read(),g=group(d,groupId);const result=[...new Set(ids)].map(id=>({id,score:player(g,id).score}));save(d);return result.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))}
function steal(groupId,attacker,target,now=Date.now()){
 if(attacker===target)return {error:'Você não pode roubar sua própria aura.'}
 const d=read(),g=group(d,groupId),a=player(g,attacker),b=player(g,target)
 const wait=a.last+cooldown-now
 if(wait>0)return {error:'cooldown',next:a.last+cooldown}
 if(b.score<=0)return {error:'Esse jogador está sem aura.'}
 const success=randomInt(100)<65
 const amount=success?Math.min(b.score,randomInt(100,501)):Math.min(a.score,randomInt(50,201))
 if(success){a.score+=amount;b.score-=amount}else{a.score-=amount;b.score+=amount}
 a.last=now;save(d);return {success,amount,attacker:a.score,target:b.score,next:a.last+cooldown}
}
function roll(groupId,id,now=Date.now(),requestId){
 const format=ms=>{const sec=Math.max(0,Math.ceil(ms/1000));return Math.floor(sec/60)+'min '+String(sec%60).padStart(2,'0')+'s'}
 const d=read(),g=group(d,groupId),p=player(g,id)
 const wait=p.lastAura? p.lastAura+cooldown-now:0
 if((requestId&&p.lastAuraRequest===requestId)||wait>0)return {error:'⏳ Aguarde '+format(wait)+' para tentar novamente.\nSeu saldo permanece: '+p.score.toLocaleString('pt-BR')+' aura.'}
 const success=p.score===0||randomInt(100)<65
 const amount=success?randomInt(100,501):Math.min(p.score,randomInt(50,201))
 p.score+=success?amount:-amount
 p.lastAura=now;p.lastAuraRequest=requestId;save(d);return {success,amount,score:p.score,next:now+cooldown}
}
function addAura(groupId,id,amount){
 if(!Number.isSafeInteger(amount)||amount<1)return {error:'Informe uma quantidade inteira positiva válida de aura.'}
 const d=read(),g=group(d,groupId),p=player(g,id)
 if(!Number.isSafeInteger(p.score+amount))return {error:'Limite de saldo atingido.'}
 p.score+=amount;save(d);return {score:p.score,amount}
}
function transferAura(groupId,fromId,toId,amount){
 if(fromId===toId)return {error:'Você não pode transferir aura para si mesmo.'}
 if(!Number.isSafeInteger(amount)||amount<1||amount>1000000)return {error:'Informe de 1 a 1.000.000 aura.'}
 const d=read(),g=group(d,groupId),from=player(g,fromId),to=player(g,toId)
 if(from.score<amount)return {error:'Aura insuficiente. Seu saldo atual: '+from.score.toLocaleString('pt-BR')+' aura.'}
 if(!Number.isSafeInteger(to.score+amount))return {error:'Limite de saldo do destinatário atingido.'}
 from.score-=amount;to.score+=amount;save(d)
 return {amount,sender:from.score,recipient:to.score}
}
function removeAura(groupId,id,amount){
 if(!Number.isSafeInteger(amount)||amount<1||amount>1000000)return {error:'Informe de 1 a 1.000.000 aura.'}
 const d=read(),g=group(d,groupId),p=player(g,id)
 if(p.score<amount)return {error:'Saldo insuficiente. Saldo atual: '+p.score.toLocaleString('pt-BR')+' aura.'}
 p.score-=amount;save(d);return {score:p.score,amount}
}
function distribute(groupId,id,ids){
 const recipients=[...new Set(ids)].filter(x=>x!==id)
 if(!recipients.length)return {error:'Não há outros membros para receber aura.'}
 const d=read(),g=group(d,groupId),p=player(g,id),total=p.score
 if(!Number.isSafeInteger(total)||total<=0)return {error:'Essa pessoa está sem aura para distribuir.'}
 const each=Math.floor(total/recipients.length),remainder=total%recipients.length
 // Shuffle so any indivisible remainder is assigned fairly.
 for(let i=recipients.length-1;i>0;i--){const j=randomInt(i+1);[recipients[i],recipients[j]]=[recipients[j],recipients[i]]}
 const transfers=recipients.map((target,i)=>({target,amount:each+(i<remainder?1:0),p:player(g,target)}))
 if(transfers.some(x=>!Number.isSafeInteger(x.p.score+x.amount)))return {error:'Limite de saldo atingido.'}
 for(const x of transfers)x.p.score+=x.amount
 p.score=0;save(d);return {total,each,remainder,count:recipients.length,paid:transfers.filter(x=>x.amount>0).length}
}
function reserveVelha(groupId,key,ids,amount){
 if(ids.length!==2||ids[0]===ids[1]||!Number.isSafeInteger(amount)||amount<1||amount>1000000)return {error:'Aposta inválida.'}
 const d=read(),g=group(d,groupId),bets=g.velhaBets||(g.velhaBets={})
 if(bets[key])return bets[key].status==='reserved'?{ok:true}:{error:'Aposta já encerrada.'}
 const ps=ids.map(id=>player(g,id))
 if(ps.some(p=>p.score<amount))return {error:'Os dois jogadores precisam ter aura suficiente.'}
 for(const p of ps)p.score-=amount
 bets[key]={ids,amount,status:'reserved'}
 save(d);return {ok:true}
}
function finishVelha(groupId,key,winner){
 const d=read(),g=group(d,groupId),bet=g.velhaBets?.[key]
 if(!bet)return {ok:true}
 if(bet.status==='settled')return {ok:true}
 if(winner&&!bet.ids.includes(winner))return {error:'Vencedor inválido.'}
 const credits=winner?[[winner,bet.amount*2]]:bet.ids.map(id=>[id,bet.amount])
 if(credits.some(([id,n])=>!Number.isSafeInteger(player(g,id).score+n)))return {error:'Limite de saldo atingido; contate o dono.'}
 for(const [id,n] of credits)player(g,id).score+=n
 bet.status='settled';bet.winner=winner||null;save(d);return {ok:true}
}
function daily(groupId,id,now=Date.now()){
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now))
 const yesterday=new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10)
 const d=read(),g=group(d,groupId),p=player(g,id)
 if(p.dailyDay===day)return {error:'Você já resgatou hoje! Volte amanhã, depois da meia-noite de Brasília.',streak:p.dailyStreak}
 const streak=p.dailyDay===yesterday?(p.dailyStreak||1)+1:1
 const amount=reward(groupId,'dailyAura',500)+(streak-1)*100
 if(!Number.isSafeInteger(p.score+amount))return {error:'Limite de saldo atingido.'}
 p.score+=amount;p.dailyDay=day;p.dailyStreak=streak;save(d)
 return {amount,streak,score:p.score,next:amount+100}
}
function gamePrize(groupId,id,key){
 const d=read(),g=group(d,groupId),prizes=g.gamePrizes||(g.gamePrizes={})
 if(prizes[key])return {ok:true,score:prizes[key].score}
 const p=player(g,id)
 if(!Number.isSafeInteger(p.score+100))return {error:'Limite de saldo atingido.'}
 p.score+=100;prizes[key]={id,score:p.score};save(d);return {ok:true,score:p.score}
}
const soloRewards={facil:100,dificil:500,impossivel:1500,master:6000}
function currency(groupId){return globalThis.paneleiroCurrency?.(groupId)||read()[groupId]?.currency||'aura'}
function setCurrency(groupId,name){name=String(name).trim().replace(/\s+/g,' ');if(!/^[\p{L}\p{N}][\p{L}\p{N} -]{1,23}$/u.test(name))return {error:'Nome inválido: use 2 a 24 letras, números, espaços ou hífen.'};const d=read(),g=group(d,groupId);g.currency=name;save(d);return {name}}
function soloPrize(groupId,id,key,mode,now=Date.now()){
 const amount=reward(groupId,mode,soloRewards[mode]);if(!Object.hasOwn(soloRewards,mode)||!key)return {error:'Prêmio inválido.'};
 const d=read(),g=group(d,groupId),p=player(g,id),prizes=g.soloPrizes||(g.soloPrizes={});
 if(Object.hasOwn(prizes,key))return prizes[key];
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 const daily=p.soloDay===day?(p.soloPaid||0):0;
 if((p.soloLast||0)+600000>now||daily>=3){const result={amount:0,score:p.score,limited:true};prizes[key]=result;save(d);return result;}
 if(!Number.isSafeInteger(p.score+amount))return {error:'Limite de saldo atingido.'};
 p.score+=amount;p.soloDay=day;p.soloPaid=daily+1;p.soloLast=now;
 const result={amount,score:p.score};prizes[key]=result;save(d);return result;
}
function groupTotals(){const d=read();return Object.entries(d).filter(([id,g])=>id.endsWith('@g.us')&&g?.players).map(([id,g])=>{const scores=Object.values(g.players).map(p=>p.score).filter(n=>Number.isSafeInteger(n)&&n>=0);return {id,total:scores.reduce((a,b)=>a+b,0),players:scores.length}}).sort((a,b)=>b.total-a.total||a.id.localeCompare(b.id));}
function reserveBlackjack(groupId,id,key,amount){if(!Number.isSafeInteger(amount)||amount<10)return {error:'Aposta inválida.'};const d=read(),g=group(d,groupId),p=player(g,id),bets=g.blackjackBets||(g.blackjackBets={});if(bets[key])return bets[key].status==='reserved'&&bets[key].id===id&&bets[key].amount===amount?{ok:true}:{error:'Aposta já existe.'};if(p.score<amount)return {error:'Aura insuficiente.'};p.score-=amount;bets[key]={id,amount,status:'reserved',extra:{}};save(d);return {ok:true};}
function expandBlackjack(groupId,key,operation,amount){const d=read(),g=group(d,groupId),b=g.blackjackBets?.[key];if(!b||b.status!=='reserved'||!Number.isSafeInteger(amount)||amount<10||!['split','double0','double1'].includes(operation))return {error:'Operação inválida.'};const extra=b.extra||(b.extra={});if(Object.hasOwn(extra,operation))return extra[operation]===amount?{ok:true}:{error:'Operação divergente.'};const p=player(g,b.id);if(p.score<amount)return {error:'Aura insuficiente para esta ação.'};p.score-=amount;extra[operation]=amount;save(d);return {ok:true};}
function cancelBlackjack(groupId,key){const d=read(),g=group(d,groupId),b=g.blackjackBets?.[key];if(!b||b.status==='cancelled')return {ok:true};if(b.status!=='reserved')return {error:'Aposta já encerrada.'};const p=player(g,b.id);const total=b.amount+Object.values(b.extra||{}).reduce((sum,n)=>sum+n,0);if(!Number.isSafeInteger(total)||!Number.isSafeInteger(p.score+total))return {error:'Limite do saldo.'};p.score+=total;b.status='cancelled';b.score=p.score;save(d);return {ok:true,score:p.score};}function blackjackCredit(amount,result){if(result==='natural')return amount+Math.floor(amount*3/2);return result==='win'?amount*2:result==='push'?amount:0;}
function finishBlackjack(groupId,key,result){const d=read(),g=group(d,groupId),b=g.blackjackBets?.[key];if(!b)return {error:'Aposta não encontrada.'};const p=player(g,b.id);if(b.status==='settled')return {ok:true,score:b.score,net:b.net};const extra=b.extra||{},stakes=[b.amount+(extra.double0||0)];if(extra.split)stakes.push(extra.split+(extra.double1||0));const results=Array.isArray(result)?result:[result];if(results.length!==stakes.length||results.some(x=>!['win','lose','push','natural'].includes(x))||results.includes('natural')&&(stakes.length!==1||Object.keys(extra).length))return {error:'Resultado inválido.'};const credit=stakes.reduce((n,a,i)=>n+blackjackCredit(a,results[i]),0),total=stakes.reduce((n,a)=>n+a,0);if(!Number.isSafeInteger(p.score+credit))return {error:'Limite do saldo.'};p.score+=credit;b.status='settled';b.score=p.score;b.net=credit-total;save(d);return {ok:true,score:p.score,net:b.net};}
module.exports={reserveBlackjack,expandBlackjack,cancelBlackjack,blackjackCredit,finishBlackjack,groupTotals,currency,setCurrency,soloRewards,soloPrize,ranking,steal,roll,addAura,removeAura,transferAura,distribute,reserveVelha,finishVelha,daily,gamePrize}
