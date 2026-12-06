// Parse a start position separately from the URL; both streams use the same seek.
export function parseClipStart(value){
 const raw=String(value||'').trim().replace(',','.');
 if(/^\d{1,6}(?:\.\d{1,3})?s?$/i.test(raw)){
  const n=Number(raw.replace(/s$/i,''));
  if(Number.isFinite(n)&&n>=0)return n;
 }
 if(/^\d{1,4}:[0-5]\d(?::[0-5]\d)?(?:\.\d{1,3})?$/.test(raw)){
  const parts=raw.split(':').map(Number);
  if(parts.length===3&&parts[1]>=60)return null;
  return parts.reduce((acc,part)=>acc*60+part,0);
 }
 return null;
}
export function parseFigAudioArgs(args,{quotedLink,hasVideo=false}={}){
 const parts=String(args||'').split('|');
 if(parts.length>2)return null;
 const tokens=parts[0].trim().split(/\s+/).filter(Boolean);
 const links=tokens.filter(t=>/^https?:\/\//i.test(t));
 const times=tokens.filter(t=>!/^https?:\/\//i.test(t));
 if(links.length>1||times.length>1||(hasVideo&&links.length))return null;
 const start=times.length?parseClipStart(times[0]):0;
 if(start===null)return null;
 const link=hasVideo?undefined:links[0]||(typeof quotedLink==='string'&&/^https?:\/\/\S+$/i.test(quotedLink)?quotedLink:undefined);
 if(parts.length===2){
  const end=parseClipStart(parts[1]);
  if(!times.length||end===null||end<=start||end-start>10+1e-9)return null;
  return {link,start,end};
 }
 return {link,start};
}
export function clipDuration(total,start,max=10,end){
 if(end!==undefined){
  if(!Number.isFinite(end)||end<=start)return 0;
  max=Math.min(max,end-start);
 }
 if(!Number.isFinite(start)||start<0)return 0;
 if(Number.isFinite(total)&&total>0)return Math.max(0,Math.min(max,total-start));
 return start===0?max:0;
}
export function clipInputArgs(input,start=0){
 if(!Number.isFinite(start)||start<0)throw Error('Segundo inicial inválido.');
 return [...(start>0?['-ss',String(start)]:[]),'-i',input];
}
