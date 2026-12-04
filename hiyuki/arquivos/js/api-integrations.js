const {performance}=require('node:perf_hooks')
const cache=new Map(), pending=new Map(), stats=new Map(), buckets=new Map()
const MAX_CACHE=400, MAX_BODY=2_000_000
class ApiError extends Error{}
const safeText=(v,n=160)=>String(v??'').replace(/<[^>]*>/g,' ').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/[*_~\x60]/g,'').replace(/\s+/g,' ').trim().slice(0,n)
const brl=v=>Number.isFinite(Number(v))?new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v)):'—'
const date=v=>{if(!v)return 'Sem data';const d=new Date(v);return Number.isNaN(d.getTime())?safeText(v):new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',...(String(v).length>10?{timeStyle:'short'}:{timeZone:'UTC'})}).format(d)}
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const enc=encodeURIComponent
function need(v,msg){if(!v)throw new ApiError(msg);return v}
function input(q,max=100){q=String(q||'').trim();if(!q||q.length>max)throw new ApiError('Informe uma consulta de até '+max+' caracteres.');return q}
const digits=q=>String(q||'').replace(/\D/g,'')
const origins={espn:'https://site.api.espn.com',fipe:'https://fipe.api.br',tracking:'https://api.pacotevicio.dev',brasil:'https://brasilapi.com.br',food:'https://world.openfoodfacts.org',books:'https://openlibrary.org',football:'https://api.football-data.org',tv:'https://api.tvmaze.com',games:'https://www.gamerpower.com',wiki:'https://pt.wikipedia.org',github:'https://api.github.com',vercel:'https://api.vercel.com',npm:'https://registry.npmjs.org',sptrans:'https://api.olhovivo.sptrans.com.br',ibge:'https://servicodados.ibge.gov.br'}
const budget={tracking:5,football:9,github:25,sptrans:15,ibge:12,food:30,books:20,tv:18,brasil:30,games:12,wiki:20,npm:20,vercel:15}
function metric(provider){if(!stats.has(provider))stats.set(provider,{calls:0,ok:0,errors:0,hits:0,last:null});return stats.get(provider)}
async function bounded(res){
 const reader=res.body?.getReader();if(!reader)return ''
 let total=0;const chunks=[]
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY)throw new ApiError('Resposta da API acima do limite.');chunks.push(Buffer.from(value))}return Buffer.concat(chunks).toString('utf8')}finally{await reader.cancel().catch(()=>{})}
}
async function call(provider,path,{ttl=60000,headers={},method='GET',key=path,raw=false}={}){
 const base=origins[provider];if(!base||!path.startsWith('/')||path.startsWith('//'))throw new ApiError('Rota inválida.')
 const url=new URL(path,base);if(url.origin!==base)throw new ApiError('Rota inválida.')
 const k=provider+':'+key,m=metric(provider),now=Date.now()
 if(method==='GET'&&ttl){const item=cache.get(k);if(item&&item.until>now){m.hits++;return item.value}if(pending.has(k))return pending.get(k)}
 const run=async()=>{
  const times=(buckets.get(provider)||[]).filter(t=>t> Date.now()-60000);if(times.length>=(budget[provider]||15))throw new ApiError('Limite temporário desta API. Tente em um minuto.');times.push(Date.now());buckets.set(provider,times)
  m.calls++;m.last=new Date().toISOString()
  try{
   const res=await fetch(url,{method,headers:{'Accept':'application/json','User-Agent':'Bot-Paneleiro/1.0 (WhatsApp utility bot)',...headers},signal:AbortSignal.timeout(9000),redirect:'error'})
   if(res.status===404)throw Object.assign(new ApiError('Não encontrado.'),{status:404})
   if(res.status===401||res.status===403)throw new ApiError('API sem autorização ou recurso não incluído no plano.')
   if(res.status===429)throw new ApiError('Limite do provedor atingido. Tente mais tarde.')
   if(!res.ok)throw new ApiError('Serviço indisponível (HTTP '+res.status+').')
   const body=await bounded(res),data=body?JSON.parse(body):null
   const out=raw?{data,cookie:res.headers.getSetCookie?.()||[]}:data
   m.ok++
   if(method==='GET'&&ttl){while(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value);cache.set(k,{until:Date.now()+ttl,value:out})}
   return out
  }catch(e){m.errors++;throw e instanceof ApiError?e:new ApiError('Não foi possível consultar o serviço agora.')}
 }
 const promise=run();if(method==='GET'&&ttl)pending.set(k,promise)
 try{return await promise}finally{if(pending.get(k)===promise)pending.delete(k)}
}
const brasil=(path,ttl=3600000)=>call('brasil','/api'+path,{ttl})
const football=(path,ttl=120000)=>call('football','/v4'+path,{ttl,headers:{'X-Auth-Token':need(process.env.BOT_FOOTBALL_TOKEN,'Futebol ainda não configurado pelo dono do bot.')}})
const github=(path,ttl=60000)=>call('github',path,{ttl,headers:{'X-GitHub-Api-Version':'2022-11-28',...(process.env.BOT_GITHUB_TOKEN?{Authorization:'Bearer '+process.env.BOT_GITHUB_TOKEN}:{})}})
const lines=(arr,fn,max=10)=>Array.isArray(arr)&&arr.length?arr.slice(0,max).map(fn).join('\n'):'Nenhum resultado.'
const allowedRepos={bot:'moreirawzzl/botMorera',site:'moreirawzzl/site-bot',adega:'moreirawzzl/Saas-vendas-adega'}
const project=q=>allowedRepos[String(q||'bot').trim().toLowerCase()]||(()=>{throw new ApiError('Escolha bot, site ou adega.')})()
const title=(c,label)=>'╭─ *'+(safeText(c.brand?.name,60)||'BOT PANELEIRO')+'*\n│ '+label+'\n╰────────────'
const render=(c,label,body,source)=>title(c,label)+'\n\n'+body+(source?'\n\n_Fonte: '+source+'_':'')
async function footballMatches(q,results=false){
 const d=today();const range=results?'?dateFrom='+d+'&dateTo='+d+'&status=FINISHED':'?dateFrom='+d+'&dateTo='+d
 const a=await football('/competitions/BSA/matches'+range,60000)
 return lines(a.matches,m=>safeText(m.homeTeam?.shortName||m.homeTeam?.name)+' '+(m.score?.fullTime?.home??'–')+' × '+(m.score?.fullTime?.away??'–')+' '+safeText(m.awayTeam?.shortName||m.awayTeam?.name)+' · '+date(m.utcDate)+' · '+safeText(m.status),15)
}
const footballCommands=new Set(['brasileirao','artilheiros','placar','jogoshoje'])
async function espnFootball(name){
 const league='/sports/soccer/bra.1/'
 const load=(version,resource)=>call('espn',version+league+resource,{ttl:120000})
 if(name==='brasileirao'){
  const data=await load('/apis/v2','standings')
  const rows=data.children?.[0]?.standings?.entries
  return lines(rows,team=>{
   const stat=key=>team.stats?.find(s=>s.name===key)?.displayValue??'—'
   return stat('rank')+'. '+safeText(team.team?.displayName)+' — '+stat('points')+' pts · '+stat('gamesPlayed')+' J'
  },20)
 }
 if(name==='artilheiros'){
  const data=await load('/apis/site/v2','statistics')
  return lines(data.stats?.find(s=>s.name==='goalsLeaders')?.leaders,
   player=>safeText(player.athlete?.displayName)+' — '+player.value+' gols',10)
 }
 const day=today()
 const data=await load('/apis/site/v2','scoreboard?dates='+day.replaceAll('-',''))
 const games=(data.events||[]).filter(e=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(e.date))===day)
 return lines(games.filter(e=>name!=='placar'||e.status?.type?.completed),e=>{
  const teams=e.competitions?.[0]?.competitors||[]
  const team=side=>teams.find(t=>t.homeAway===side)
  const score=t=>e.status?.type?.state==='pre'?'–':(t?.score??'–')
  const home=team('home'),away=team('away')
  return safeText(home?.team?.displayName)+' '+score(home)+' × '+score(away)+' '+safeText(away?.team?.displayName)+' · '+date(e.date)
 },15)
}
async function alternateFipe(code){
 const types=code.startsWith('8')?['motorcycles','cars','trucks']:['cars','trucks','motorcycles']
 for(const type of types){
  const path='/api/v2/'+type+'/'+code+'/years'
  let years
  try{years=await call('fipe',path,{ttl:86400000})}
  catch(e){if(e.status===404)continue;throw e}
  if(!Array.isArray(years)||!years.length)continue
  const results=await Promise.allSettled(years.slice(0,6).map(year=>call('fipe',path+'/'+enc(year.code),{ttl:86400000})))
  const rows=results.filter(result=>result.status==='fulfilled' && result.value?.price).map(result=>result.value)
  if(!rows.length)throw results.find(result=>result.status==='rejected')?.reason||new ApiError('Nenhum preço disponível agora.')
  const partial=rows.length<results.length?'\nAlguns anos estão temporariamente indisponíveis.':''
  return lines(rows,v=>safeText(v.brand)+' '+safeText(v.model)+' · '+(String(v.modelYear)==='32000'?'Zero km':safeText(v.modelYear))+' '+safeText(v.fuel)+'\n'+safeText(v.price)+' · '+safeText(v.referenceMonth),6)+partial
 }
 throw new ApiError('Código FIPE não encontrado.')
}
async function show(q){const data=await call('tv','/singlesearch/shows?q='+enc(input(q)),{ttl:3600000});return need(data,'Série não encontrada.')}
async function gameList(platform){
 const d=await call('games','/api/giveaways?type=game'+(platform?'&platform='+platform:''),{ttl:600000})
 return lines(d,g=>safeText(g.title,90)+'\n'+safeText(g.platforms,80)+' · Até: '+safeText(g.end_date,30)+'\n'+(String(g.open_giveaway_url||'').startsWith('https://www.gamerpower.com/')?g.open_giveaway_url:'https://www.gamerpower.com/'),6)
}
async function bus(q){return require('./transporte').query(q,{call})}

const specs={
 cnpj:['🏢 CNPJ','BrasilAPI',async q=>{const id=digits(q);if(id.length!==14)throw new ApiError('Informe um CNPJ de 14 dígitos.');const d=await brasil('/cnpj/v1/'+id);return [safeText(d.razao_social),safeText(d.nome_fantasia),safeText(d.descricao_situacao_cadastral),safeText(d.cnae_fiscal_descricao),safeText(d.municipio)+' / '+safeText(d.uf)].filter(Boolean).join('\n')}],
 fipe:['🚘 Tabela FIPE','BrasilAPI / FIPE',async q=>{q=input(q);if(!/^\d{6}-\d$/.test(q))throw new ApiError('Use .fipe 001004-9 (código FIPE).');const d=await brasil('/fipe/preco/v1/'+enc(q),86400000);return lines(d,v=>safeText(v.marca)+' '+safeText(v.modelo,100)+' · '+v.anoModelo+'\n'+safeText(v.valor)+' · '+safeText(v.mesReferencia),6)}],
 feriados:['📅 Feriados nacionais','BrasilAPI',async q=>{const y=q?Number(q):Number(today().slice(0,4));if(!Number.isInteger(y)||y<1900||y>2199)throw new ApiError('Informe um ano válido.');const d=await brasil('/feriados/v1/'+y,86400000);return lines(d.filter(x=>q||x.date>=today()),x=>date(x.date)+' — '+safeText(x.name),15)}],
 banco:['🏦 Bancos','BrasilAPI',async q=>{q=input(q);if(/^\d{1,3}$/.test(q)){const d=await brasil('/banks/v1/'+Number(q));return safeText(d.fullName||d.name)+'\nCódigo: '+d.code+'\nISPB: '+safeText(d.ispb)}const d=await brasil('/banks/v1');return lines(d.filter(b=>safeText(b.name).toLowerCase().includes(q.toLowerCase())),b=>b.code+' — '+safeText(b.name),8)}],
 selic:['📈 Selic','BrasilAPI',async()=>{const d=await brasil('/taxas/v1/SELIC',3600000);return 'Taxa informada: '+d.valor+'% ao ano.'}],
 isbn:['📚 ISBN','BrasilAPI',async q=>{const id=String(q||'').replace(/[-\s]/g,'').toUpperCase();if(!/^(?:\d{9}[\dX]|\d{13})$/.test(id))throw new ApiError('Informe ISBN-10 ou ISBN-13.');const d=await brasil('/isbn/v1/'+id);return [safeText(d.title),safeText(d.subtitle),Array.isArray(d.authors)?d.authors.map(x=>safeText(x)).join(', '):'',safeText(d.publisher),d.year?'Ano: '+d.year:''].filter(Boolean).join('\n')}],
 produto:['🛒 Código de barras','Open Food Facts (ODbL)',async q=>{const id=digits(q);if(!/^\d{8,14}$/.test(id))throw new ApiError('Informe um código de barras de 8 a 14 dígitos.');const d=await call('food','/api/v2/product/'+id+'.json?fields=product_name,brands,quantity,code',{ttl:86400000});if(d.status!==1||!d.product)throw new ApiError('Produto não encontrado.');return [safeText(d.product.product_name)||'Sem nome',safeText(d.product.brands),safeText(d.product.quantity),'Código: '+id,'https://world.openfoodfacts.org/product/'+id].filter(Boolean).join('\n')}],
 onibus:['🚌 Transporte público','',bus],
 livro:['📖 Livros','Open Library',async q=>{const d=await call('books','/search.json?q='+enc(input(q))+'&limit=5&fields=key,title,author_name,first_publish_year',{ttl:3600000});return lines(d.docs,x=>safeText(x.title,100)+' — '+safeText(x.author_name?.join(', '),100)+' ('+(x.first_publish_year||'—')+')\n'+(/^\/works\/OL\d+W$/.test(x.key)?'https://openlibrary.org'+x.key:''),5)}],
 brasileirao:['⚽ Brasileirão Série A','football-data.org',async()=>{const d=await football('/competitions/BSA/standings',300000);const table=d.standings?.find(s=>s.type==='TOTAL')?.table;return lines(table,x=>x.position+'. '+safeText(x.team?.shortName||x.team?.name,45)+' — '+x.points+' pts · '+x.playedGames+' J',20)}],
 jogoshoje:['⚽ Jogos de hoje — Série A','football-data.org',q=>footballMatches(q)],
 placar:['⚽ Resultados de hoje — Série A','football-data.org',q=>footballMatches(q,true)],
 artilheiros:['⚽ Artilharia Série A','football-data.org',async()=>{const d=await football('/competitions/BSA/scorers?limit=10',300000);return lines(d.scorers,x=>safeText(x.player?.name)+' — '+x.goals+' gols · '+safeText(x.team?.shortName),10)}],
 serie:['📺 Séries','TVmaze (CC BY-SA)',async q=>{const d=await show(q);return [safeText(d.name),safeText(d.genres?.join(', ')),safeText(d.status),'Estreia: '+safeText(d.premiered),'Nota: '+(d.rating?.average??'—'),safeText(d.summary,550),String(d.url||'').startsWith('https://www.tvmaze.com/')?d.url:'https://www.tvmaze.com/'].filter(Boolean).join('\n')}],
 episodio:['📺 Próximo episódio','TVmaze (CC BY-SA)',async q=>{const d=await show(q);const href=d._links?.nextepisode?.href;const m=typeof href==='string'?href.match(/^https:\/\/api\.tvmaze\.com\/episodes\/(\d+)$/):null;if(!m)return 'Nenhum próximo episódio anunciado para '+safeText(d.name)+'.';const ep=await call('tv','/episodes/'+m[1],{ttl:3600000});return safeText(d.name)+' — '+safeText(ep.name)+'\nTemporada '+ep.season+' · Episódio '+ep.number+'\n'+date(ep.airstamp||ep.airdate)+'\nhttps://www.tvmaze.com/'}],
 jogosgratis:['🎮 Jogos gratuitos','GamerPower',()=>gameList('')],
 steamgratis:['🎮 Steam — jogos gratuitos','GamerPower',()=>gameList('steam')],
 epicgratis:['🎮 Epic — jogos gratuitos','GamerPower',()=>gameList('epic-games-store')],
 wiki:['📖 Wikipédia','Wikipédia (CC BY-SA)',async q=>{const d=await call('wiki','/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch='+enc(input(q)),{ttl:3600000});return lines(d.query?.search,x=>safeText(x.title,100)+'\nhttps://pt.wikipedia.org/?curid='+Number(x.pageid),5)}],
 github:['🐙 GitHub','GitHub',async q=>{q=input(q,39);if(!/^[a-zA-Z0-9-]+$/.test(q))throw new ApiError('Usuário inválido.');const d=await github('/users/'+q);return [safeText(d.login),safeText(d.name),'Repositórios públicos: '+d.public_repos,'Seguidores: '+d.followers,safeText(d.bio,200),'https://github.com/'+q].filter(Boolean).join('\n')}],
 repo:['📦 Repositório','GitHub',async q=>{q=input(q,100);if(!/^[\w.-]+\/[\w.-]+$/.test(q)||q.split('/').some(x=>x==='.'||x==='..'))throw new ApiError('Use .repo dono/repositorio.');const d=await call('github','/repos/'+q,{ttl:300000});return safeText(d.full_name)+'\n'+safeText(d.description,250)+'\n⭐ '+d.stargazers_count+' · Forks: '+d.forks_count+'\nhttps://github.com/'+q}],
 commits:['🧾 Últimas alterações','GitHub',async q=>{const p=project(q),d=await github('/repos/'+p+'/commits?per_page=5');return lines(d,x=>safeText(x.sha,7)+' — '+safeText(x.commit?.message,130)+'\n'+date(x.commit?.author?.date),5)}],
 deploy:['🚀 Publicação','GitHub / Vercel',async q=>{const p=project(q||'site'),d=await github('/repos/'+p+'/commits/main/status',30000);const base='GitHub: '+safeText(d.state)+'\n'+lines(d.statuses,s=>safeText(s.context)+' — '+safeText(s.state),8);const id=process.env['BOT_VERCEL_PROJECT_'+(q==='adega'?'ADEGA':'SITE')];if(!process.env.BOT_VERCEL_TOKEN||!id||q==='bot')return base;const a=await call('vercel','/v7/deployments?limit=3&projectId='+enc(id)+(process.env.BOT_VERCEL_TEAM_ID?'&teamId='+enc(process.env.BOT_VERCEL_TEAM_ID):''),{headers:{Authorization:'Bearer '+process.env.BOT_VERCEL_TOKEN},ttl:60000});return base+'\n\nVercel:\n'+lines(a.deployments,x=>safeText(x.readyState||x.state)+' — '+date(x.created?new Date(x.created).toISOString():null),3)}],
 ci:['🧪 Testes automáticos','GitHub Actions',async q=>{const d=await github('/repos/'+project(q)+'/actions/runs?branch=main&per_page=8',30000);return lines(d.workflow_runs,x=>safeText(x.name)+' — '+safeText(x.conclusion||x.status)+'\n'+safeText(x.html_url,200),8)}],
 npm:['📦 Pacotes npm','npm Registry',async q=>{q=input(q,120);if(!/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(q)||q.includes('..'))throw new ApiError('Nome de pacote inválido.');const d=await call('npm','/'+enc(q)+'/latest',{ttl:3600000});return safeText(d.name)+' '+safeText(d.version)+'\n'+safeText(d.description,250)+'\nLicença: '+safeText(d.license)+'\nhttps://www.npmjs.com/package/'+q}],
 statusapi:['🛰️ APIs','Medições desta instância',async()=>{const checks=[['BrasilAPI',()=>brasil('/taxas/v1/SELIC',0)],['TVmaze',()=>call('tv','/shows/1',{ttl:0})],['GamerPower',()=>call('games','/api/giveaways?type=game',{ttl:0})],['GitHub',()=>call('github','/rate_limit',{ttl:0})],['npm',()=>call('npm','/npm/latest',{ttl:0})]];return (await Promise.all(checks.map(async([name,fn])=>{const t=performance.now();try{await fn();return '🟢 '+name+' · '+Math.round(performance.now()-t)+' ms'}catch{return '🔴 '+name+' · indisponível'}}))).join('\n')}],
 apistats:['📊 Consumo de APIs','Contadores desde o início do processo',async()=>[...stats.entries()].map(([p,s])=>p+' · '+s.calls+' chamadas, '+s.ok+' ok, '+s.errors+' falhas, '+s.hits+' cache').join('\n')||'Nenhuma consulta registrada.'],
 servidor:['🖥️ Servidor','Processo atual',async()=>{const mem=process.memoryUsage();return 'Uptime: '+Math.floor(process.uptime()/60)+' min\nMemória RSS: '+Math.round(mem.rss/1048576)+' MB\nNode: '+process.version+'\nBanco compartilhado: '+(process.env.BOT_SHARED_DB==='1'?'configurado':'não configurado')+'\nUse .deploy e .statusapi para consultar serviços externos.'}]
}
const ownerOnly=new Set(['commits','deploy','ci','statusapi','apistats','servidor'])
const descriptions={cnpj:'Consulta dados públicos de empresas. Ex.: .cnpj 00000000000191',fipe:'Consulta preço pelo código FIPE. Ex.: .fipe 001004-9',feriados:'Lista feriados nacionais; ano opcional.',banco:'Consulta banco por código ou nome.',selic:'Consulta taxa Selic.',isbn:'Consulta livro por ISBN.',produto:'Consulta produto pelo código de barras.',onibus:'Consulta ônibus por cidade/UF e linha. Ex.: .onibus Diadema/SP | 25DP',livro:'Busca livros e autores.',brasileirao:'Classificação da Série A.',jogoshoje:'Jogos de hoje da Série A.',placar:'Resultados concluídos de hoje da Série A.',artilheiros:'Artilharia da Série A.',serie:'Busca informações de séries.',episodio:'Consulta próximo episódio anunciado.',jogosgratis:'Ofertas de jogos gratuitos.',steamgratis:'Ofertas gratuitas da Steam.',epicgratis:'Ofertas gratuitas da Epic.',wiki:'Pesquisa na Wikipédia.',github:'Consulta perfil público do GitHub.',repo:'Consulta repositório público dono/repositorio.',commits:'Últimos commits: bot, site ou adega.',deploy:'Status de publicação: site ou adega.',ci:'Resultados dos testes: bot, site ou adega.',statusapi:'Testa serviços externos configurados.',npm:'Consulta pacote npm.',apistats:'Contadores de consumo das APIs.',servidor:'Uptime e memória do bot.'}
function plugin(name){
 return {name,description:descriptions[name],async execute(c){
  if(ownerOnly.has(name)&&!c.isDono)return c.reply('Comando exclusivo do dono do BOT PANELEIRO.')
  const [label,source,fn]=specs[name]
  const query=String(c.q||'').trim()
  try{
   let body, attribution=source
   try{body=await fn(query)}
   catch(error){
    if(footballCommands.has(name)){body=await espnFootball(name);attribution='ESPN'}
    else if(name==='fipe' && /^\d{6}-\d$/.test(query)){body=await alternateFipe(query);attribution='FIPE / Parallelum'}
    else throw error
   }
   return c.reply(render(c,label,body,attribution))
  }catch(e){return c.reply(render(c,label,e instanceof ApiError?e.message:'Consulta indisponível. Tente novamente.'))}
 }}
}
module.exports={plugin,call,render,safeText,project,specs,ownerOnly}
