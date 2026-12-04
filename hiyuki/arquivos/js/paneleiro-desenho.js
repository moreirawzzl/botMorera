const state=require('./paneleiro-novidades-state')
const {randomInt,randomUUID}=require('node:crypto')
const {gamePrize,currency}=require('./auraJogo')
// Original vector illustrations, independent of other drawing games.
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
function svg(index){return '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 300 300"><rect width="300" height="300" fill="#fffcf1"/>'+bank[index].art+'</svg>'}
const norm=s=>state.norm(s).replace(/[-–]/g,' ').replace(/\s+/g,' ')
const matches=(index,text)=>bank[index].answers.some(a=>norm(a)===norm(text))
function pick(last,random=randomInt){const options=bank.map((_,i)=>i).filter(i=>i!==last);return options[random(options.length)]}
async function show(c,r){const sharp=(await import('sharp')).default;const image=await sharp(Buffer.from(svg(r.index))).png().toBuffer();return c.columbina.sendMessage(c.from,{image,caption:'🎨 *DESENHO PANELEIRO*\nCategoria: '+bank[r.index].hint+'\nAdivinhe o desenho!\n'+c.prefix+'gartic palavra\n🏆 +100 '+currency(c.from)+'\n⏳ '+Math.ceil((r.expires-Date.now())/1000)+' segundos restantes.'},{quoted:c.info})}
async function execute(c){
 if(!c.isGroup)return c.reply('Este jogo é para grupos.')
 const id=await state.player(c);if(!id)return c.reply('Não consegui identificar seu jogador.')
 const data=state.read(),g=state.group(data,c.from),now=Date.now(),arg=norm(c.q)
 let r=g.drawing
 if(r&&r.expires<=now){g.drawing=null;state.save(data);if(arg&&!['iniciar','jogar'].includes(arg))return c.reply('Tempo esgotado! A resposta era *'+bank[r.index].answers[0]+'*.');r=null}
 if(arg==='parar'||arg==='revelar'){if(!r)return c.reply('Não há rodada ativa.');if(r.owner!==id&&!c.isAdm&&!c.isDono)return c.reply('Só quem iniciou ou um administrador pode cancelar.');g.drawing=null;state.save(data);return c.reply('Rodada encerrada. Resposta: *'+bank[r.index].answers[0]+'*.')}
 if(!r){if(arg&&!['iniciar','jogar'].includes(arg))return c.reply('Inicie com '+c.prefix+'gartic.');if(g.drawLastAt&&now-g.drawLastAt<30000)return c.reply('Aguarde alguns segundos para iniciar outra rodada.');r={id:randomUUID(),owner:id,index:pick(g.drawLastIndex),expires:now+180000,guesses:{}};g.drawing=r;g.drawLastAt=now;g.drawLastIndex=r.index;state.save(data);return show(c,r)}
 if(!arg||arg==='iniciar'||arg==='jogar'){if(r.lastDisplay&&now-r.lastDisplay<10000)return c.reply('O desenho já está na conversa. Use '+c.prefix+'gartic palavra.');r.lastDisplay=now;state.save(data);return show(c,r)}
 if((r.guesses[id]||0)+3000>now)return
 r.guesses[id]=now
 if(matches(r.index,arg)){const prize=gamePrize(c.from,id,r.id);if(prize.error)return c.reply(prize.error);g.drawing=null;state.save(data);return c.columbina.sendMessage(c.from,{text:'🏆 @'+id.split('@')[0]+' acertou! Era *'+bank[r.index].answers[0]+'*.\n+100 '+currency(c.from)+'!',mentions:[id]},{quoted:c.info})}
 state.save(data);return c.reply('Errou! Tente outra palavra.')
}
module.exports={execute,bank,svg,matches,pick}
