const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
export function similarity(a,b){
 a=norm(a);b=norm(b);if(!a||!b||a.length>64||b.length>64)return 0;
 const d=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i===0?j:j===0?i:0));
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
 d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
 if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
 }
 // Reward reordered segments without claiming probability.
 let score=1-d[a.length][b.length]/Math.max(a.length,b.length);
 if(a.length>=6&&b.length>=6&&a.length===b.length&&[...a].sort().join('')===[...b].sort().join(''))score=Math.max(score,.85);
 return Math.round(score*100)
}
export function suggestions(token,commands,limit=4){
 const q=norm(token);if(!/^[\p{L}\p{N}_-]{2,64}$/u.test(q))return [];
 const unique=new Map();
 for(const item of commands){const name=typeof item==='string'?item:item.name;if(!name||norm(name)===q)continue;const score=similarity(q,name);if(score<45)continue;const canonical=typeof item==='string'?item:item.originalName||name;const existing=unique.get(canonical);if(!existing||score>existing.score)unique.set(canonical,{name,score})}
 return [...unique.values()].sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).slice(0,limit)
}
const clean=(s,n=64)=>String(s??'').replace(/[\p{C}*_~\x60]/gu,'').slice(0,n);
export function unknownReply({token,prefix,brand,commands}){
 const matches=suggestions(token,commands),[best,...others]=matches;
 return '╭─ *'+(clean(brand)||'BOT PANELEIRO')+'*\n│ ⚠️ Comando não encontrado\n╰────────────\n\n▸ Você digitou: '+clean(prefix)+clean(token)+(best?'\n▸ Talvez você quis dizer: *'+clean(prefix)+best.name+'* ('+best.score+'% de semelhança)':'')+(others.length?'\n\n*Outras possibilidades:*\n'+others.map(x=>'▸ '+clean(prefix)+x.name+' — '+x.score+'%').join('\n'):'')+'\n\n📂 Consulte '+clean(prefix)+'menu para ver os comandos disponíveis.'
}
