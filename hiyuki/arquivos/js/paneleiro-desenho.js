const state=require('./paneleiro-novidades-state')
const aura=require('./auraJogo')
const fs=require('node:fs')
const path=require('node:path')
const {randomInt,randomUUID}=require('node:crypto')
const {currency,addAura}=aura
const line=(d,fill='none',stroke='#262832',w=7)=>'<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>'
const circle=(x,y,r,fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" stroke="#262832" stroke-width="6"/>'
const rect=(x,y,w,h,fill,rx=5)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+fill+'" stroke="#262832" stroke-width="6"/>'
const bank=[
 {answers:['casa','casinha'],hint:'Construção',art:line('M45 135 L150 48 L255 135 Z','#e96966')+rect(70,135,160,125,'#f7ce88')+rect(132,190,40,70,'#b87b4d')+rect(87,156,35,35,'#a7deef')+rect(186,156,26,35,'#a7deef')},
 {answers:['guarda chuva','guarda-chuva','sombrinha'],hint:'Objeto',art:line('M25 148 Q30 55 150 45 Q270 55 275 148 Q235 112 200 148 Q150 110 100 148 Q65 112 25 148 Z','#e66eaa')+line('M150 45 V30 M150 145 V240 Q150 273 180 253 Q189 246 189 235')},
 {answers:['foguete'],hint:'Transporte',art:line('M150 20 Q95 80 108 185 L192 185 Q205 80 150 20 Z','#dde7f5')+circle(150,106,24,'#8bd7f5')+line('M108 150 L72 210 L117 190 Z','#e45d58')+line('M192 150 L228 210 L183 190 Z','#e45d58')+line('M128 194 Q100 230 150 278 Q199 230 172 194 Z','#ffb13c')},
 {answers:['peixe'],hint:'Animal',art:line('M50 150 Q130 45 210 150 Q130 255 50 150 Z','#55b9cf')+line('M203 150 L268 90 V210 Z','#f6b250')+circle(90,137,9,'#25272a')+line('M115 110 Q150 150 115 190')},
 {answers:['oculos','óculos'],hint:'Acessório',art:circle(83,153,54,'#c5e4f7')+circle(217,153,54,'#c5e4f7')+line('M137 150 Q150 122 163 150 M30 151 L13 111 M270 151 L287 111')},
 {answers:['bicicleta','bike'],hint:'Transporte',art:circle(73,210,48,'#f4f4f0')+circle(228,210,48,'#f4f4f0')+line('M73 210 L125 105 L180 210 L73 210 M125 105 L204 105 L180 210 L228 210 L202 78 L228 78 M110 97 H143')},
 {answers:['relogio','relógio'],hint:'Objeto',art:circle(150,150,108,'#f8f1d9')+line('M150 65 V82 M150 218 V235 M65 150 H82 M218 150 H235 M150 150 V98 M150 150 L193 177')+circle(150,150,5,'#222')},
 {answers:['cacto'],hint:'Natureza',art:rect(125,65,50,159,'#52b779',24)+line('M126 174 Q65 174 65 112 V93 M174 145 Q230 145 230 83 V70','none','#3ca064',22)+line('M87 216 L213 216 L196 274 H104 Z','#d48d62')},
 {answers:['sorvete','casquinha'],hint:'Comida',art:line('M95 131 L205 131 L150 280 Z','#d9a165')+circle(150,94,58,'#ef98bb')+line('M115 173 L174 232 M132 145 L190 199 M188 160 L127 219 M167 145 L111 187','none','#a97242',3)},
 {answers:['violao','violão'],hint:'Instrumento',art:line('M114 148 Q53 91 43 179 Q23 242 97 270 Q164 286 175 225 Q189 180 145 157 Z','#d8a36d')+line('M128 166 L233 35 L255 50 L150 185 Z','#ab754f')+circle(112,205,25,'#463028')+line('M90 220 L245 45 M100 228 L252 52','none','#f4e6ad',3)},
 {answers:['tartaruga'],hint:'Animal',art:circle(233,150,32,'#7aca71')+circle(246,142,5,'#222')+line('M40 160 L20 174 L55 184 M90 194 L70 229 L108 228 M176 194 L195 229 L220 218','#91d87b')+line('M48 183 Q40 72 135 75 Q221 75 221 183 Z','#5f9e55')+line('M78 126 L130 98 L185 126 L174 183 H96 Z','none','#376646',4)},
 {answers:['chave'],hint:'Objeto',art:circle(95,110,52,'#f5c55c')+circle(95,110,23,'#f9f7ed')+line('M126 137 L250 247 L230 269 L206 248 L187 263 L169 245 L185 226 L111 155 Z','#f5c55c')},
 {answers:['borboleta'],hint:'Animal',art:line('M145 145 Q10 3 32 135 Q-3 245 145 183 Z','#b19af0')+line('M155 145 Q290 3 268 135 Q303 245 155 183 Z','#faad85')+line('M150 106 V222 M150 115 Q135 88 125 72 M150 115 Q165 88 175 72')+circle(70,145,15,'#fff1c2')+circle(230,145,15,'#fff1c2')},
 {answers:['coroa'],hint:'Acessório',art:line('M40 88 L103 153 L150 54 L197 153 L260 88 L235 235 H65 Z','#f4c34c')+circle(150,182,16,'#e66460')+circle(92,185,10,'#7bbee4')+circle(208,185,10,'#7bbee4')}
]
const DATA_FILE=path.resolve(__dirname,'../../database/gartic-drawings.json')
function loadBank(){
 const realFile=path.resolve(__dirname,'../../database/gartic-real/manifest.json')
 try{
  const parsed=JSON.parse(fs.readFileSync(realFile,'utf8'))
  if(Array.isArray(parsed.drawings)){
   const items=parsed.drawings.filter(x=>typeof x.word==='string'&&((typeof x.file==='string'&&fs.existsSync(path.resolve(__dirname,'../../..',x.file)))||Array.isArray(x.drawing))).map(x=>({answers:[x.word,...(Array.isArray(x.answers)?x.answers:[])],hint:x.category||x.source||'Desenho',file:typeof x.file==='string'?path.resolve(__dirname,'../../..',x.file):null,drawing:Array.isArray(x.drawing)?x.drawing:null,source:x.source}))
   if(items.length)return items
  }
 }catch{}
 try{const parsed=JSON.parse(fs.readFileSync(DATA_FILE,'utf8'));if(Array.isArray(parsed.drawings)){const items=parsed.drawings.filter(x=>typeof x.word==='string'&&typeof x.file==='string'&&fs.existsSync(path.resolve(path.dirname(DATA_FILE),x.file))).map(x=>({answers:[x.word,...(Array.isArray(x.answers)?x.answers:[])],hint:x.category||'Desenho',file:path.resolve(path.dirname(DATA_FILE),x.file)}));if(items.length)return items}}catch{}
 return []
}
function quickDrawArt(drawing){
 const paths=[]
 for(const stroke of drawing||[]){const xs=stroke?.[0]||[],ys=stroke?.[1]||[],n=Math.min(xs.length,ys.length);if(!n)continue;let d='M '+xs[0]+' '+ys[0];for(let i=1;i<n;i++)d+=' L '+xs[i]+' '+ys[i];paths.push('<path d="'+d+'" fill="none" stroke="#202124" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>')}
 return paths.join('')
}
function svg(index,items=loadBank()){const item=items[index];const art=item.drawing?quickDrawArt(item.drawing):item.art||'';return '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 256 256"><rect width="256" height="256" fill="#fff"/>'+art+'</svg>'}
const norm=s=>state.norm(s).replace(/[-–]/g,' ').replace(/\s+/g,' ')
function matches(index,text,items=loadBank()){return (items[index]?.answers||[]).some(a=>norm(a)===norm(text))}
function pick(last,items=loadBank(),random=randomInt){if(items.length<=1)return 0;const options=items.map((_,i)=>i).filter(i=>i!==last);return options[random(options.length)]}
const timers=new Map()
function duration(text){const m=String(text||'').trim().match(/^(\d+)(s|m|h)$/i);if(!m)return 0;const n=Number(m[1]),unit=m[2].toLowerCase(),ms=n*(unit==='h'?3600000:unit==='m'?60000:1000);return ms>=60000&&ms<=7200000?ms:0}
function mention(id){return '@'+String(id).split('@')[0]}
function board(scores){return Object.entries(scores||{}).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([id,n],i)=>(i+1)+'. '+mention(id)+' — '+n+' acerto(s)').join('\n')||'Ninguém pontuou.'}
async function sendText(c,text){return c.columbina.sendMessage(c.from,{text})}
async function sendDrawing(c,game){
 const items=loadBank(),sharp=(await import('sharp')).default,item=items[game.current.index]
 const image=item.file?await fs.promises.readFile(item.file):await sharp(Buffer.from(svg(game.current.index,items))).png().toBuffer()
 return c.columbina.sendMessage(c.from,{image,caption:'🎨 *GARTIC PANELEIRO*'+(game.sudden?' ⚡ SPEEDRUNNER':'')+'\nCategoria: '+item.hint+'\nQuem acertar primeiro marca 1 ponto!\n⏱️ '+Math.max(0,Math.ceil((game.deadline-Date.now())/1000))+'s restantes.\\n_Fonte: Gartic.io Dataset / Google Quick, Draw!_})
}
function nextDrawing(c,game){
 const data=state.read(),g=state.group(data,c.from),items=loadBank(),last=game.lastIndex
 game.current={index:pick(last,items),id:randomUUID()};game.lastIndex=game.current.index
 g.garticTournament=game;state.save(data)
 return sendDrawing(c,game)
}
async function finish(c,groupId,game){
 const data=state.read(),g=state.group(data,groupId),saved=g.garticTournament
 if(!saved||saved.id!==game.id||saved.status!=='active')return
 if(game.sudden){const top=Math.max(0,...Object.values(game.scores||{})),leaders=Object.entries(game.scores||{}).filter(([,n])=>n===top).map(([id])=>id);if(leaders.length>1){game.deadline=Date.now()+60000;game.scores={};game.sudden=true;game.phase=(game.phase||0)+1;g.garticTournament=game;state.save(data);await sendText(c,'⚡ *SPEEDRUNNER — NOVO DESEMPATE!*\nEmpate continua! Mais 1 minuto. Bora!');await nextDrawing(c,game);schedule(c,groupId,game);return}return payWinner(c,groupId,game,leaders[0],top)}
 const top=Math.max(0,...Object.values(game.scores||{})),leaders=Object.entries(game.scores||{}).filter(([,n])=>n===top).map(([id])=>id)
 if(leaders.length>1){game.sudden=true;game.phase=1;game.scores={};game.deadline=Date.now()+60000;g.garticTournament=game;state.save(data);await sendText(c,'⚡ *SPEEDRUNNER ATIVADO!*\nEmpate no primeiro lugar! Desempate de 1 minuto. Quem acertar mais desenhos vence!');await nextDrawing(c,game);schedule(c,groupId,game);return}
 return payWinner(c,groupId,game,leaders[0],top)
}
async function payWinner(c,groupId,game,winner,points){
 const data=state.read(),g=state.group(data,groupId),saved=g.garticTournament
 if(!saved||saved.id!==game.id||saved.status!=='active')return
 saved.status='finished';saved.winner=winner||null;state.save(data)
 if(winner){const result=addAura(groupId,winner,game.prize);if(result.error){await sendText(c,'🏁 *FIM DE JOGO!*\n'+board(game.scores)+'\nNão consegui pagar o prêmio: '+result.error);return}await c.columbina.sendMessage(groupId,{text:'🏆 *GARTIC ENCERRADO!*\n\n🥇 Campeão: '+mention(winner)+'\n⭐ Pontuação: '+points+' acerto(s)\n💰 Prêmio: +'+game.prize.toLocaleString('pt-BR')+' '+currency(groupId)+'\n\n*Ranking final*\n'+board(game.scores),mentions:[winner]});return}
 await sendText(c,'🏁 *GARTIC ENCERRADO!*\nNinguém pontuou nesta partida.')
}
function schedule(c,groupId,game){const old=timers.get(groupId);if(old)clearTimeout(old);const delay=Math.max(0,game.deadline-Date.now());const timer=setTimeout(()=>{timers.delete(groupId);finish(c,groupId,game).catch(()=>{})},delay);timer.unref?.();timers.set(groupId,timer)}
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
  const items=loadBank();if(!items.length)return c.reply('Ainda não há desenhos reais instalados. Execute: npm run gartic:install')
  game={id:randomUUID(),owner:id,status:'active',startedAt:now,deadline:now+ms,duration:ms,prize,scores:{},guessed:{},sudden:false,phase:0,lastIndex:g.drawLastIndex??-1,current:null}
  g.garticTournament=game;state.save(data);await c.columbina.sendMessage(c.from,{text:'🎨 *GARTIC PANELEIRO COMEÇOU!*\n⏱️ Duração: '+parts[1]+'\n💰 Prêmio: '+prize.toLocaleString('pt-BR')+' '+currency(c.from)+' para o campeão.\n🏆 Cada desenho acertado vale 1 ponto!'});await nextDrawing(c,game);schedule(c,c.from,game);return
 }
 if(sub==='stop'||sub==='parar'||sub==='cancelar'){
  if(!game||game.status!=='active')return c.reply('Não há partida ativa.')
  if(game.owner!==id&&!c.isAdm&&!c.isDono)return c.reply('Só quem iniciou ou um administrador pode encerrar.')
  const timer=timers.get(c.from);if(timer)clearTimeout(timer);timers.delete(c.from);game.status='cancelled';g.garticTournament=game;state.save(data);return c.reply('Partida cancelada. Nenhum prêmio foi pago.')
 }
 if(sub==='placar'||sub==='ranking'){if(!game)return c.reply('Ainda não houve partida neste grupo.');return c.reply('📊 *PLACAR DO GARTIC*\n'+board(game.scores)+'\n'+(game.status==='active'?'⏱️ '+Math.ceil((game.deadline-now)/1000)+'s restantes.':'Partida encerrada.'))}
 if(!game||game.status!=='active')return c.reply('Não há partida ativa. Apenas o dono do bot pode iniciar com:\n'+c.prefix+'gartic start 10m 5000')
 if(game.current&&game.guessed?.[game.current.id])return c.reply('Esse desenho já foi acertado! O próximo está chegando.')
 if(!arg)return c.reply('Envie seu palpite com '+c.prefix+'gartic sua resposta')
 if(game.guessed?.[game.current.id])return
 if((game.lastGuessAt?.[id]||0)+1200>now)return
 game.lastGuessAt=game.lastGuessAt||{};game.lastGuessAt[id]=now
 if(matches(game.current.index,arg)){game.guessed=game.guessed||{};game.guessed[game.current.id]=id;game.scores[id]=(game.scores[id]||0)+1;g.garticTournament=game;state.save(data);await c.columbina.sendMessage(c.from,{text:'✅ '+mention(id)+' acertou *'+loadBank()[game.current.index].answers[0]+'*! +1 ponto.\n📊 Placar: '+board(game.scores),mentions:[id]});if(Date.now()<game.deadline)return nextDrawing(c,game);return finish(c,c.from,game)}
 g.garticTournament=game;state.save(data);return
}
module.exports={execute,bank,svg,matches,pick,loadBank}
