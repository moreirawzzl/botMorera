const state=require('./paneleiro-novidades-state')
const {randomInt}=require('node:crypto')
// Banco próprio de personalidades públicas, sem usar imagens ou textos de outros jogos.
const people=[
 ['Neymar','brasileiro futebol jogador atacante santos psg'],['Pelé','brasileiro futebol jogador atacante falecido santos campeao3'],['Ronaldo Fenômeno','brasileiro futebol jogador atacante corinthians'],['Ronaldinho Gaúcho','brasileiro futebol jogador psg'],['Marta','brasileiro futebol jogador mulher atacante'],['Cristiano Ronaldo','futebol jogador atacante europeo'],['Lionel Messi','futebol jogador atacante argentino psg'],['Mbappé','futebol jogador atacante europeo psg'],['Anitta','brasileiro musica mulher cantora'],['Ludmilla','brasileiro musica mulher cantora'],['Matuê','brasileiro musica rapper'],['Alok','brasileiro musica dj'],['Ivete Sangalo','brasileiro musica mulher cantora'],['Michael Jackson','musica cantor falecido americano'],['Taylor Swift','musica cantora mulher americano'],['Beyoncé','musica cantora mulher americano'],['Shakira','musica cantora mulher'],['Rihanna','musica cantora mulher'],['Silvio Santos','brasileiro tv falecido apresentador'],['Faustão','brasileiro tv apresentador'],['Xuxa','brasileiro tv apresentador mulher cantora musica'],['Fernanda Montenegro','brasileiro tv cinema mulher atriz'],['Ayrton Senna','brasileiro esporte piloto falecido'],['Lewis Hamilton','esporte piloto europeo'],['Usain Bolt','esporte corredor'],['Michael Jordan','esporte basquete americano'],['LeBron James','esporte basquete americano'],['Albert Einstein','ciencia falecido europeo'],['Marie Curie','ciencia falecido europeo mulher'],['Machado de Assis','brasileiro literatura falecido'],['Clarice Lispector','brasileiro literatura mulher falecido'],['Walt Disney','cinema falecido americano'],['Charlie Chaplin','cinema falecido europeu'],['Tom Holland','cinema ator europeu'],['Keanu Reeves','cinema ator'],['Jackie Chan','cinema ator'],['Zendaya','cinema atriz mulher americano'],['Dwayne Johnson','cinema ator americano lutador'],['Anderson Silva','brasileiro esporte lutador'],['Rebeca Andrade','brasileiro esporte mulher ginasta']
].map(([name,traits])=>({name,t:new Set(traits.replace(/europeo/g,'europeu').split(' '))}))
const questions={santos:'Jogou profissionalmente pelo Santos?',psg:'Jogou pelo Paris Saint-Germain?',campeao3:'Ganhou três Copas do Mundo como jogador?',corinthians:'Jogou profissionalmente pelo Corinthians?',brasileiro:'É uma personalidade brasileira?',futebol:'Ficou conhecida pelo futebol?',jogador:'É ou foi jogador(a) de futebol?',atacante:'Atua ou atuava principalmente no ataque?',mulher:'É mulher?',falecido:'Já faleceu?',europeu:'Nasceu na Europa?',argentino:'Nasceu na Argentina?',americano:'Nasceu nos Estados Unidos?',musica:'É conhecido(a) principalmente pela música?',cantora:'É cantora?',cantor:'É cantor?',rapper:'É rapper?',dj:'É DJ?',tv:'Ficou conhecido(a) pela televisão?',apresentador:'Apresentou programas de televisão?',cinema:'Ficou conhecido(a) também pelo cinema?',ator:'É ator?',atriz:'É atriz?',esporte:'É conhecido(a) por um esporte que não seja futebol?',piloto:'É piloto de automobilismo?',corredor:'É corredor de atletismo?',basquete:'Joga ou jogou basquete?',lutador:'Ficou conhecido por lutas?',ginasta:'É ginasta?',ciencia:'É cientista?',literatura:'É conhecido(a) pela literatura?'}
function chooseQuestion(r){
 let best=null,score=0
 for(const key of Object.keys(questions)){
  if(r.asked.includes(key))continue
  const yes=r.candidates.filter(i=>people[i].t.has(key)).length,no=r.candidates.length-yes
  if(Math.min(yes,no)>score){best=key;score=Math.min(yes,no)}
 }
 return best
}
function next(r){
 if(!r.candidates.length)return {done:true}
 const key=chooseQuestion(r)
 if(r.candidates.length===1||!key||r.asked.length>=15){r.guess=r.candidates[randomInt(r.candidates.length)];r.question=null;return {guess:people[r.guess].name}}
 r.question=key;r.guess=null;return {question:questions[key]}
}
function answer(r,value){
 if(r.guess!==null&&r.guess!==undefined){
  if(value==='sim')return {won:true,name:people[r.guess].name}
  if(value==='nao'){r.candidates=r.candidates.filter(i=>i!==r.guess);r.guess=null;return next(r)}
  return {guess:people[r.guess].name}
 }
 const key=r.question
 if(!key)return next(r)
 r.asked.push(key)
 if(value!=='nao sei')r.candidates=r.candidates.filter(i=>people[i].t.has(key)===(value==='sim'))
 return next(r)
}
function prompt(result,prefix){const cmd=prefix+'akinator';if(result.done)return 'Não consegui descobrir! Pense em outra personalidade e comece de novo.';if(result.won)return '🎉 Acertei! Você pensou em *'+result.name+'*.';return '🧠 *RADAR DE PERSONAGENS*\n\n'+(result.guess?'Meu palpite: *'+result.guess+'*. Acertei?':result.question)+'\n\n'+cmd+' sim | '+cmd+' nao'+(result.guess?'':' | '+cmd+' nao sei')+'\n'+cmd+' parar'}
async function execute(c){
 if(!c.isGroup)return c.reply('Jogue em um grupo.')
 const id=await state.player(c);if(!id)return c.reply('Não consegui identificar seu jogador.')
 const data=state.read(),g=state.group(data,c.from),now=Date.now()
 for(const [k,r] of Object.entries(g.characters))if(r.expires<=now)delete g.characters[k]
 let r=g.characters[id],arg=state.norm(c.q)
 if(arg==='parar'){delete g.characters[id];state.save(data);return c.reply('Jogo encerrado.')}
 if(!r){if(arg&&!['iniciar','jogar'].includes(arg))return c.reply('Comece com '+c.prefix+'akinator.');if(Object.keys(g.characters).length>=100)return c.reply('Há muitas partidas abertas. Tente mais tarde.');r={candidates:people.map((_,i)=>i),asked:[],question:null,guess:null,expires:now+10*60000};g.characters[id]=r;const p=next(r);state.save(data);return c.reply('Pense em uma personalidade pública conhecida (futebol, música, TV, cinema, esporte, ciência ou literatura).\n'+prompt(p,c.prefix))}
 if(!arg||arg==='iniciar')return c.reply(prompt(r.guess!==null?{guess:people[r.guess].name}:{question:questions[r.question]},c.prefix))
 if(!['sim','nao','nao sei'].includes(arg))return c.reply('Responda sim, não ou não sei.')
 const p=answer(r,arg);r.expires=now+10*60000;if(p.won||p.done)delete g.characters[id];state.save(data);return c.reply(prompt(p,c.prefix))
}
module.exports={execute,people,questions,next,answer,chooseQuestion}
