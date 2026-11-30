import blackjack from './hiyuki/arquivos/js/blackjack.js'
import velha from './hiyuki/arquivos/js/velha.js'
import detetive from './hiyuki/arquivos/js/detetiveV2.js'
import truco from './hiyuki/arquivos/js/trucoPaulista.js'
const routes={investigar:[['detetive','pista']],pista:[['detetive','pista']],interrogar:[['detetive','interrogar']],acusar:[['detetive','acusar']],comprar:[['blackjack','comprar']],dobrar:[['blackjack','dobrar']],separar:[['blackjack','separar']],parar:[['blackjack','parar'],['detetive','parar']],aceitar:[['velha','aceitar'],['truco','aceitar']],cancelar:[['velha','cancelar']],correr:[['truco','correr']],aumentar:[['truco','aumentar']],pedir:[['truco','pedir']],desistir:[['truco','desistir']],jogar:[['velha',''],['truco','']]};
const games={blackjack,velha,detetive,truco};
export const isGameShortcut=name=>Object.hasOwn(routes,name);
export async function resolveGameShortcut(c,name,args,providers=games){
 const routesFor=routes[name]||[];
 const numbered=['investigar','pista','interrogar','acusar','jogar'].includes(name);
 if(numbered?(args.length!==1||!(/^[1-9]$/.test(args[0]))):args.length!==0)return {usage:true};
 const matches=[];
 for(const [game,action] of routesFor){
  if(numbered&&game!=='velha'&&Number(args[0])>3)continue;
  if(await providers[game].shortcutActive(c,action||'jogar'))matches.push({game,text:[game,action,...args].filter(Boolean).join(' ')});
 }
 return {matches};
}
