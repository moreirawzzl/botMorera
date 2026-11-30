const {groupTotals}=require('../../arquivos/js/auraJogo')
module.exports={name:'rankgrupos',aliases:['rankinggrupos'],description:'Ranking global de saldo de Aura dos grupos (dono)',async execute(c){
 if(!c.isDono)return c.reply('Somente o proprietário.');
 const groups=await c.columbina.groupFetchAllParticipating(),rank=groupTotals().filter(g=>Object.hasOwn(groups,g.id)).slice(0,20);
 return c.reply('🏆 RANKING GLOBAL DE GRUPOS\nSaldo acumulado de Aura registrada (inclui jogadores históricos).\n\n'+(rank.map((g,i)=>(['🥇','🥈','🥉'][i]||i+1+'.')+' '+String(groups[g.id].subject||'Grupo').replace(/[\r\n]/g,' ').slice(0,80)+'\n⚡ '+g.total.toLocaleString('pt-BR')+' pontos • '+g.players+' jogadores registrados').join('\n\n')||'Nenhum grupo com pontuação nesta sessão.')+'\n\nGrupos detectados na sessão atual. Não é ranking de habilidade; saldos podem ser ajustados pelo dono.');
}}
