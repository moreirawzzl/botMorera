const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ')
const lineKey=s=>norm(s).replace(/\s+/g,'')
const states={AC:12,AL:27,AP:16,AM:13,BA:29,CE:23,DF:53,ES:32,GO:52,MA:21,MT:51,MS:50,MG:31,PA:15,PB:25,PR:41,PE:26,PI:22,RJ:33,RN:24,RS:43,RO:11,RR:14,SC:42,SP:35,SE:28,TO:17}
const cities={'diadema/sp':{name:'Diadema',url:'https://linhas.cittamobi.com.br/linhas/estado/sao-paulo/diadema'},'suzano/sp':{name:'Suzano',url:'https://linhas.cittamobi.com.br/linhas/estado/sao-paulo/suzano'},'sao paulo/sp':{name:'São Paulo',url:'https://olhovivo.sptrans.com.br/'}}
const localRoutes={'diadema/sp':{'25dp':{code:'25DP',operator:'Suzantur Diadema',directions:[{name:'Terminal Diadema → Terminal Piraporinha',url:'https://moovitapp.com/index/pt-br/transporte_p%C3%BAblico-line-25dp-Sao_Paulo-242-853639-183547-1'},{name:'Terminal Piraporinha → Terminal Diadema',url:'https://linhas.cittamobi.com.br/linha/transporte_publico-Diadema-Suzantur-Diadema-25DP-Terminal-Diadema-6ba511cebe2f'}]}}}
const enc=encodeURIComponent
const clean=(v,n=100)=>String(v??'').replace(/[\u0000-\u001f\u007f*_~\x60]/g,'').trim().slice(0,n)
function parse(raw){
 const q=String(raw||'').trim();if(!q||q.length>140)return null
 const parts=q.split('|').map(x=>x.trim());if(parts.length>3||parts.some(x=>!x))return null
 let city,line,choice
 if(parts.length===1){
  if(lineKey(parts[0])==='25dp'){city='Diadema/SP';line=parts[0]}
  else return null
 }else{[city,line,choice]=parts}
 if(!city.includes('/')){const k=norm(city);if(['diadema','suzano','sao paulo'].includes(k))city+='/SP';else return null}
 const m=city.match(/^([\p{L}\p{M} .'’-]{2,75})\/([a-z]{2})$/iu);if(!m||!states[m[2].toUpperCase()]||!line||line.length>40||!/^[\p{L}\p{M}\p{N} .'-]+$/u.test(line))return null
 if(choice!==undefined&&!/^[1-9]\d{0,1}$/.test(choice))return null
 return {city:clean(m[1]),uf:m[2].toUpperCase(),key:norm(m[1])+'/'+m[2].toLowerCase(),line:clean(line),choice:choice?Number(choice):null}
}
function searchLink(q){return 'https://www.google.com/search?q='+enc('ônibus linha '+q.line+' '+q.city+' '+q.uf+' itinerário horários')}
function syntax(prefix){return 'Use '+prefix+'onibus Cidade/UF | linha\nEx.: '+prefix+'onibus Diadema/SP | 25DP\nEx.: '+prefix+'onibus São Paulo/SP | 5108\nEx.: '+prefix+'onibus Curitiba/PR | 203\nAtalho cadastrado: '+prefix+'onibus 25DP'}
function staticResult(q,route,prefix){
 const header='▸ Linha: '+route.code+'\n▸ Cidade: '+q.city+'/'+q.uf+'\n▸ Operadora: '+route.operator
 if(q.choice&&q.choice>route.directions.length)return 'Sentido inválido. '+syntax(prefix)
 const directions=q.choice?[route.directions[q.choice-1]]:route.directions
 return header+'\n\n'+directions.map((d,i)=>(q.choice||i+1)+' — '+d.name+'\n'+d.url).join('\n\n')+(q.choice?'':'\n\nPara selecionar: '+prefix+'onibus '+q.city+'/'+q.uf+' | '+route.code+' | 1')+'\n\nHorários e itinerário nas páginas dos provedores. GPS e previsão ao vivo não disponíveis diretamente no bot.'
}
function rankLines(rows,line){
 const key=lineKey(line),valid=Array.isArray(rows)?rows.filter(r=>Number.isSafeInteger(r.cl)&&r.cl>0&&r.lt!=null):[];
 const exact=valid.filter(r=>lineKey(r.lt)===key||lineKey(r.lt+'-'+r.tl)===key);return [...new Map((exact.length?exact:valid).map(r=>[r.cl,r])).values()].sort((a,b)=>String(a.lt).localeCompare(String(b.lt),'pt-BR')||Number(a.tl)-Number(b.tl)||Number(a.sl)-Number(b.sl)||a.cl-b.cl).slice(0,12)
}
const direction=r=>Number(r.sl)===2?clean(r.ts)+' → '+clean(r.tp):clean(r.tp)+' → '+clean(r.ts)
let auth=null,loginPending=null;
async function login(call,token){
 if(auth?.token===token&&auth.until>Date.now())return auth.cookie
 if(loginPending?.token===token)return loginPending.promise
 const promise=(async()=>{const r=await call('sptrans','/v2.1/Login/Autenticar?token='+enc(token),{method:'POST',ttl:0,key:'login',raw:true});if(r.data!==true)throw Error('login');const cookie=r.cookie.map(v=>v.split(';')[0]).join('; ');if(!cookie)throw Error('cookie');auth={token,cookie,until:Date.now()+180000};return cookie})();loginPending={token,promise}
 try{return await promise}finally{if(loginPending?.promise===promise)loginPending=null}
}
async function capital(q,call,prefix,token){
 const fallback='▸ Cidade: São Paulo/SP\n▸ Linha pesquisada: '+q.line+'\n\nOlho Vivo: https://olhovivo.sptrans.com.br/\nPesquisar horários: '+searchLink(q)
 if(!token)return fallback+'\n\nGPS no bot indisponível: o dono ainda precisa configurar o token SPTrans.'
 try{
  const headers={Cookie:await login(call,token)}
  const matches=rankLines(await call('sptrans','/v2.1/Linha/Buscar?termosBusca='+enc(q.line),{headers,ttl:180000}),q.line)
  if(!matches.length)return fallback+'\n\nLinha não encontrada na SPTrans. Pode ser uma linha metropolitana de outra operadora.'
  if(q.choice&&q.choice>matches.length)return 'Sentido inválido. Repita a pesquisa sem o número final.'
  if(matches.length>1&&!q.choice)return '▸ Cidade: São Paulo/SP\n▸ Escolha a linha e o sentido:\n\n'+matches.map((r,i)=>(i+1)+' — '+clean(r.lt)+'-'+clean(r.tl)+' · '+direction(r)).join('\n')+'\n\nUse '+prefix+'onibus São Paulo/SP | '+q.line+' | 1 (troque 1 pela opção).'
  const r=matches[(q.choice||1)-1],p=await call('sptrans','/v2.1/Posicao/Linha?codigoLinha='+r.cl,{headers,ttl:30000})
  const vehicles=Array.isArray(p?.vs)?p.vs:[]
  return '▸ Linha: '+clean(r.lt)+'-'+clean(r.tl)+'\n▸ Sentido: '+direction(r)+'\n▸ Fonte: SPTrans / Olho Vivo\n▸ Horário informado pela API: '+clean(p?.hr||'não informado')+'\n▸ Veículos retornados: '+vehicles.length+'\n\n'+(vehicles.length?vehicles.slice(0,5).map(v=>'Ônibus '+clean(v.p)+(v.a?' · Acessível':'')+'\n'+(Number.isFinite(v.py)&&Number.isFinite(v.px)&&Math.abs(v.py)<=90&&Math.abs(v.px)<=180?'https://maps.google.com/?q='+v.py+','+v.px:'GPS indisponível')).join('\n\n'):'Nenhum veículo retornado agora.')+'\n\nPosição da frota, não previsão de chegada ao seu ponto.'
 }catch{auth=null;return fallback+'\n\nConsulta em tempo real indisponível neste momento. Nenhum GPS estimado.'}
}
async function query(raw,{call,prefix='.',token=process.env.BOT_SPTRANS_TOKEN}){
 const q=parse(raw);if(!q)return syntax(prefix)
 const city=cities[q.key],route=localRoutes[q.key]?.[lineKey(q.line)]
 if(route)return staticResult({...q,city:city.name},route,prefix)
 if(q.key==='sao paulo/sp')return capital({...q,city:city.name},call,prefix,token)
 if(q.choice)return 'Não há sentidos cadastrados para essa linha. Repita a consulta sem o número final.'
 let verified=!!city;let reason=''
 if(city)q.city=city.name
 else try{const list=await call('ibge','/api/v1/localidades/estados/'+states[q.uf]+'/municipios',{ttl:86400000});if(!Array.isArray(list))throw Error('response');const match=list.find(x=>norm(x.nome)===norm(q.city));if(!match)return 'Município não encontrado no IBGE para '+q.uf+'. Confira cidade/UF.';q.city=clean(match.nome);verified=true}catch{reason='\nMunicípio não pôde ser validado no IBGE agora.'}
 return '▸ Cidade: '+q.city+'/'+q.uf+(verified?'':' (não validada)')+'\n▸ Linha pesquisada: '+q.line+'\n\n'+(city?.url?'Linhas e horários da cidade:\n'+city.url+'\n\n':'')+'Pesquisar itinerário e horários:\n'+searchLink(q)+'\n\nBusca externa, sem confirmação da existência da linha. GPS e previsão ao vivo indisponíveis no bot para esta consulta.'+reason
}
module.exports={parse,rankLines,direction,query}
