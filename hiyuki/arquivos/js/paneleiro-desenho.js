const state=require('./paneleiro-novidades-state')
const sharedDB=require('./shared-store')
const agenda=require('./agenda')
const aura=require('./auraJogo')
const fs=require('node:fs')
const path=require('node:path')
const {randomInt,randomUUID}=require('node:crypto')
const {currency,addAura}=aura
function loadBank(){
 const realFile=path.resolve(__dirname,'../../database/gartic-real/manifest.json')
 try{
  const parsed=JSON.parse(fs.readFileSync(realFile,'utf8'))
  if(Array.isArray(parsed.drawings)){
   const items=parsed.drawings.filter(x=>typeof x.word==='string'&&((typeof x.file==='string'&&fs.existsSync(path.resolve(__dirname,'../../..',x.file)))||Array.isArray(x.drawing))).map(x=>({answers:[x.word,...(Array.isArray(x.answers)?x.answers:[])],hint:x.category||x.source||'Desenho',file:typeof x.file==='string'?path.resolve(__dirname,'../../..',x.file):null,drawing:Array.isArray(x.drawing)?x.drawing:null,source:x.source}))
   if(items.length)return items
  }
 }catch{}
 return []
}
function quickDrawArt(drawing){
 const paths=[]
 for(const stroke of drawing||[]){const xs=stroke?.[0]||[],ys=stroke?.[1]||[],n=Math.min(xs.length,ys.length);if(!n)continue;let d='M '+xs[0]+' '+ys[0];for(let i=1;i<n;i++)d+=' L '+xs[i]+' '+ys[i];paths.push('<path d="'+d+'" fill="none" stroke="#202124" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>')}
 return paths.join('')
}
function svg(index,items=getBank()){const item=items[index];const art=item.drawing?quickDrawArt(item.drawing):item.art||'';return '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 256 256"><rect width="256" height="256" fill="#fff"/>'+art+'</svg>'}
const norm=s=>state.norm(s).replace(/[-–]/g,' ').replace(/\s+/g,' ')
function matches(index,text,items=getBank()){return (items[index]?.answers||[]).some(a=>norm(a)===norm(text))}
function pick(last,items=getBank(),random=randomInt){if(items.length<=1)return 0;const options=items.map((_,i)=>i).filter(i=>i!==last);return options[random(options.length)]}
const timers=new Map()
let bankCache=null,bankMtime=0
const imageCache=new Map()
let sharpPromise=null
function getBank(){
 const file=path.resolve(__dirname,'../../database/gartic-real/manifest.json')
 try{const mtime=fs.statSync(file).mtimeMs;if(bankCache&&mtime===bankMtime)return bankCache;bankMtime=mtime}catch{if(bankCache)return bankCache}
 bankCache=loadBank()
 return bankCache
}
function duration(text){const m=String(text||'').trim().match(/^(\d+)(s|m|h)$/i);if(!m)return 0;const n=Number(m[1]),unit=m[2].toLowerCase(),ms=n*(unit==='h'?3600000:unit==='m'?60000:1000);return ms>=60000&&ms<=7200000?ms:0}
function mention(id){return '@'+String(id).split('@')[0]}
function board(scores){return Object.entries(scores||{}).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([id,n],i)=>(i+1)+'. '+mention(id)+' — '+n+' acerto(s)').join('\n')||'Ninguém pontuou.'}
async function sendText(c,text){return c.columbina.sendMessage(c.from,{text})}
async function sendDrawing(c,game){
 const items=getBank(),item=items[game.current.index],key=item.file||'svg:'+game.current.index
 let image=imageCache.get(key)
 if(!image){
  if(item.file)image=await fs.promises.readFile(item.file)
  else{sharpPromise=sharpPromise||import('sharp');const sharp=(await sharpPromise).default;image=await sharp(Buffer.from(svg(game.current.index,items))).png().toBuffer()}
  imageCache.set(key,image)
  if(imageCache.size>24)imageCache.delete(imageCache.keys().next().value)
 }
 return c.columbina.sendMessage(c.from,{image,caption:'🎨 *GARTIC PANELEIRO*'+(game.sudden?' ⚡ SPEEDRUNNER':'')+'\\nCategoria: '+item.hint+'\\nQuem acertar primeiro marca 1 ponto!\\n⏱️ '+Math.max(0,Math.ceil((game.deadline-Date.now())/1000))+'s restantes.\\n_Fonte: Gartic.io Dataset / Google Quick, Draw!_'})
}
function nextDrawing(c,game){
 const data=state.read(),g=state.group(data,c.from),items=getBank(),last=game.lastIndex
 game.current={index:pick(last,items),id:randomUUID()};game.lastIndex=game.current.index
 g.garticTournament=game;state.save(data)
 return sendDrawing(c,game)
}
async function finish(c,groupId,game){
 const data=state.read(),g=state.group(data,groupId),saved=g.garticTournament
 if(!saved||saved.id!==game.id||saved.status!=='active')return
 if(game.sudden){const top=Math.max(0,...Object.values(game.scores||{})),leaders=Object.entries(game.scores||{}).filter(([,n])=>n===top).map(([id])=>id);if(leaders.length>1){game.deadline=Date.now()+60000;game.scores={};game.sudden=true;game.phase=(game.phase||0)+1;g.garticTournament=game;state.save(data);schedule(c,groupId,game);await sendText(c,'⚡ *SPEEDRUNNER — NOVO DESEMPATE!*\nEmpate continua! Mais 1 minuto. Bora!');await nextDrawing(c,game);return}return payWinner(c,groupId,game,leaders[0],top)}
 const top=Math.max(0,...Object.values(game.scores||{})),leaders=Object.entries(game.scores||{}).filter(([,n])=>n===top).map(([id])=>id)
 if(leaders.length>1){game.sudden=true;game.phase=1;game.scores={};game.deadline=Date.now()+60000;g.garticTournament=game;state.save(data);schedule(c,groupId,game);await sendText(c,'⚡ *SPEEDRUNNER ATIVADO!*\nEmpate no primeiro lugar! Desempate de 1 minuto. Quem acertar mais desenhos vence!');await nextDrawing(c,game);return}
 return payWinner(c,groupId,game,leaders[0],top)
}
async function payWinner(c,groupId,game,winner,points){
 const data=state.read(),g=state.group(data,groupId),saved=g.garticTournament
 if(!saved||saved.id!==game.id||saved.status!=='active')return
 saved.status='finished';saved.winner=winner||null;state.save(data)
 if(winner){const result=addAura(groupId,winner,game.prize);if(result.error){await sendText(c,'🏁 *FIM DE JOGO!*\n'+board(game.scores)+'\nNão consegui pagar o prêmio: '+result.error);return}await c.columbina.sendMessage(groupId,{text:'🏆 *GARTIC ENCERRADO!*\n\n🥇 Campeão: '+mention(winner)+'\n⭐ Pontuação: '+points+' acerto(s)\n💰 Prêmio: +'+game.prize.toLocaleString('pt-BR')+' '+currency(groupId)+'\n\n*Ranking final*\n'+board(game.scores),mentions:[winner]});return}
 await sendText(c,'🏁 *GARTIC ENCERRADO!*\nNinguém pontuou nesta partida.')
}
function schedule(c,groupId,game){const old=timers.get(groupId);if(old)clearTimeout(old);timers.delete(groupId);agenda.agendarEvento({id:'gartic-'+game.id+'-'+(game.phase||0),from:groupId,instante:game.deadline,tipo:'gartic-finish',dados:{gameId:game.id}})}
function cancelSchedule(game){if(game?.id)agenda.cancelarEvento('gartic-'+game.id+'-'+(game.phase||0))}
// Em modo compartilhado o estado só pode ser lido dentro de uma transação; por isso o encerramento agendado passa pelo mesmo caminho dos comandos.
async function finishScheduled(sock,groupId,gameId,instante){
 const run=async c=>{const data=state.read(),game=state.group(data,groupId).garticTournament;if(!game||game.id!==gameId||game.status!=='active'||game.deadline>Date.now())return;return finish(c,groupId,game)}
 const ctx={from:groupId,columbina:sock,info:{key:{id:'gartic-finish-'+gameId+'-'+(instante||0)}}}
 return sharedDB.command(ctx,'desenho',{category:'jogos',execute:run})
}
async function execute(c){
 if(!c.isGroup)return c.reply('O Gartic é jogado em grupos.')
 const id=await state.player(c);if(!id)return c.reply('Não consegui identificar seu jogador.')
 const data=state.read(),g=state.group(data,c.from),now=Date.now(),arg=String(c.q||'').trim(),parts=arg.split(/\s+/),sub=(parts[0]||'').toLowerCase()
 let game=g.garticTournament
 if(game?.status==='active'&&game.deadline<=now){await finish(c,c.from,game);game=state.group(state.read(),c.from).garticTournament;if(game?.status==='finished')return}
 if(sub==='start'||sub==='iniciar'){
  if(!c.isDono)return c.reply('Apenas o dono do BOT Paneleiro pode iniciar o Gartic.')
  if(game?.status==='active')return c.reply('Já existe uma partida em andamento neste grupo.')
  const ms=duration(parts[1]),prize=Number(parts[2]);if(!ms||!Number.isSafeInteger(prize)||prize<1||prize>1000000)return c.reply('Use: '+c.prefix+'gartic start 10m 5000\nTempo: 1m a 2h. Prêmio: 1 a 1.000.000 Aura.')
  const items=getBank();if(!items.length)return c.reply('Ainda não há desenhos reais instalados. Execute: npm run gartic:install')
  game={id:randomUUID(),owner:id,status:'active',startedAt:now,deadline:now+ms,duration:ms,prize,scores:{},guessed:{},sudden:false,phase:0,lastIndex:g.drawLastIndex??-1,current:null}
  g.garticTournament=game;state.save(data);schedule(c,c.from,game);await c.columbina.sendMessage(c.from,{text:'🎨 *GARTIC PANELEIRO COMEÇOU!*\n⏱️ Duração: '+parts[1]+'\n💰 Prêmio: '+prize.toLocaleString('pt-BR')+' '+currency(c.from)+' para o campeão.\n🏆 Cada desenho acertado vale 1 ponto!'});await nextDrawing(c,game);return
 }
 if(sub==='stop'||sub==='parar'||sub==='cancelar'){
  if(!game||game.status!=='active')return c.reply('Não há partida ativa.')
  if(game.owner!==id&&!c.isAdm&&!c.isDono)return c.reply('Só quem iniciou ou um administrador pode encerrar.')
  const timer=timers.get(c.from);if(timer)clearTimeout(timer);timers.delete(c.from);cancelSchedule(game);game.status='cancelled';g.garticTournament=game;state.save(data);return c.reply('Partida cancelada. Nenhum prêmio foi pago.')
 }
 if(sub==='placar'||sub==='ranking'){if(!game)return c.reply('Ainda não houve partida neste grupo.');return c.reply('📊 *PLACAR DO GARTIC*\n'+board(game.scores)+'\n'+(game.status==='active'?'⏱️ '+Math.ceil((game.deadline-now)/1000)+'s restantes.':'Partida encerrada.'))}
 if(!game||game.status!=='active')return c.reply('Não há partida ativa. Apenas o dono do bot pode iniciar com:\n'+c.prefix+'gartic start 10m 5000')
 if(game.current&&game.guessed?.[game.current.id])return c.reply('Esse desenho já foi acertado! O próximo está chegando.')
 if(!arg)return c.reply('Envie seu palpite com '+c.prefix+'gartic sua resposta')
 if(game.guessed?.[game.current.id])return
 if((game.lastGuessAt?.[id]||0)+1200>now)return
 game.lastGuessAt=game.lastGuessAt||{};game.lastGuessAt[id]=now
 if(matches(game.current.index,arg)){game.guessed=game.guessed||{};game.guessed[game.current.id]=id;game.scores[id]=(game.scores[id]||0)+1;g.garticTournament=game;state.save(data);const ack=c.columbina.sendMessage(c.from,{text:'✅ '+mention(id)+' acertou *'+getBank()[game.current.index].answers[0]+'*! +1 ponto.\n📊 Placar: '+board(game.scores),mentions:[id]});if(Date.now()<game.deadline){const next=nextDrawing(c,game);await Promise.all([ack,next]);return}await ack;return finish(c,c.from,game)}
 console.log('[GARTIC] Palpite incorreto:',{grupo:c.from,jogador:id,palpite:arg,desenhoId:game.current?.id});
 return c.columbina.sendMessage(c.from,{text:'❌ '+mention(id)+' não foi dessa vez! Tente outro palpite.',mentions:[id]})
 return
}
module.exports={execute,svg,matches,pick,loadBank,finishScheduled}
