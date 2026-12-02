const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))
const colors={'🟩':'#347b55','🟨':'#b78a29','⬛':'#34343d'}
function svg(s,ended=false){
 const history=Array.isArray(s.termoHistory)?s.termoHistory.slice(-6):[];
 const tries=Math.min(6,Math.max(0,Number(s.tries)||0)),missing=Math.max(0,tries-history.length);
 const text=(x,y,v,size=24,fill='#f8f8fa',anchor='start',weight=400)=>'<text x="'+x+'" y="'+y+'" fill="'+fill+'" font-family="DejaVu Sans,Arial,sans-serif" font-size="'+size+'" font-weight="'+weight+'" text-anchor="'+anchor+'">'+esc(v)+'</text>';
 const rect=(x,y,w,h,fill,stroke='none',r=10)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="2"/>';
 let out='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="950" viewBox="0 0 720 950">'+rect(0,0,720,950,'#15151b','none',0)+rect(24,24,672,902,'#202029','#343440',26);
 out+=text(55,68,'PANELEIRO / JOGOS',19,'#b0ec73','start',700)+text(55,123,'TERMO',52,'#ffffff','start',700)+text(665,117,tries+' / 6',34,'#b0ec73','end',700);
 out+=text(55,158,ended?'Partida encerrada':'Descubra a palavra de cinco letras',23,'#bdbdc8');
 for(let i=0;i<6;i++){
  const h=history[i-missing],y=188+i*86;
  out+=text(65,y+48,String(i+1).padStart(2,'0'),22,'#bdbdc8');
  for(let j=0;j<5;j++){
   const x=120+j*96,letter=h?.guess?.[j]?.toUpperCase()||(i<missing?'?':'');
   const status=h?.result?.[j];
   out+=rect(x,y,80,76,colors[status]||'#262630',status?'none':'#4b4b58',10);
   if(letter)out+=text(x+40,y+53,letter,39,'#ffffff','middle',700);
  }
 }
 out+=rect(56,726,20,20,colors['🟩'])+text(90,744,'Letra e posição corretas',22);
 out+=rect(56,765,20,20,colors['🟨'])+text(90,783,'Letra certa, posição errada',22);
 out+=rect(56,804,20,20,colors['⬛'])+text(90,822,'Ausente ou repetida a mais',22);
 out+=text(55,880,ended?'FIM DE JOGO':'RESTAM '+(6-tries)+' TENTATIVAS',24,'#b0ec73','start',700);
 if(missing)out+=text(55,907,'? = tentativa antiga não registrada',17,'#bdbdc8');
 return out+'</svg>';
}
async function render(s,ended=false){const sharp=(await import('sharp')).default;return sharp(Buffer.from(svg(s,ended))).png().toBuffer()}
module.exports={svg,render}
