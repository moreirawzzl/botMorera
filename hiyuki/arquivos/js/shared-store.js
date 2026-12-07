const {AsyncLocalStorage}=require('node:async_hooks'),{randomUUID,createHash}=require('node:crypto'),path=require('node:path');
const mode=resolveSharedDbMode(process.env),enabled=mode.enabled,scope=new AsyncLocalStorage();
function resolveSharedDbMode(env={}){return {enabled:env.BOT_SHARED_DB==='1',required:env.BOT_REQUIRE_SHARED_DB==='1'}}
let healthState={ok:false,mode:enabled?'shared':'local',required:mode.required};
const docs=new Set(['aura-jogo.json','jogo-da-velha.json','ranking-corno.json','blackjack.json','aura-desafios.json','entretenimento.json','detetive-v2.json','truco-paulista.json']);
const base=()=>{const u=new URL(process.env.BOT_SUPABASE_URL||'');if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co')||u.pathname!=='/'||u.username||u.password||u.search||u.hash)throw Error('URL Supabase inválida');return u.origin};
let auth,loginPending;
async function token(force=false){
 if(!force&&auth&&auth.expires>Date.now()+60000)return auth.token;
 if(loginPending)return loginPending;
 loginPending=(async()=>{
 const res=await fetch(base()+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:process.env.BOT_SUPABASE_KEY,'content-type':'application/json'},body:JSON.stringify({email:process.env.BOT_DB_EMAIL,password:process.env.BOT_DB_PASSWORD}),signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!res.ok)throw Error('Login Supabase falhou: HTTP '+res.status);
 const data=await res.json();if(!data.access_token||!data.expires_in)throw Error('Login sem token');auth={token:data.access_token,expires:Date.now()+data.expires_in*1000};return auth.token;
 })();try{return await loginPending}finally{loginPending=null}
}
async function request(route,body,retry=true){
 const t=await token();const res=await fetch(base()+route,{method:body===undefined?'GET':'POST',headers:{apikey:process.env.BOT_SUPABASE_KEY,Authorization:'Bearer '+t,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});
 if(res.status===401&&retry){await token(true);return request(route,body,false)}
 if(!res.ok)throw Error('Banco compartilhado: HTTP '+res.status);
 return res.json();
}
const rpc=(name,body)=>request('/rest/v1/rpc/'+name,body);
function read(file,fallback,local){if(!enabled)return local();const current=scope.getStore(),name=path.basename(file);if(!current||!docs.has(name))throw Error('Leitura compartilhada fora da transação: '+name);return structuredClone(current.documents[name]??fallback)}
function save(file,data,local){if(!enabled)return local();const current=scope.getStore(),name=path.basename(file);if(!current||!docs.has(name))throw Error('Gravação compartilhada fora da transação: '+name);current.documents[name]=structuredClone(data)}
function rank(group,local){if(!enabled)return local();const current=scope.getStore();if(!current)throw Error('Ranking fora da transação');return Object.entries(current.rank[group]||{}).sort((a,b)=>b[1]-a[1]).slice(0,10)}
const key=(group,id)=>createHash('sha256').update(group+'\0'+id).digest('hex');
async function count(m){const group=m.key.remoteJid,id=m.key.participantAlt||m.key.participant;if(!group?.endsWith('@g.us')||!id||m.key.fromMe||!m.key.id)return;return rpc('paneleiro_count',{p_key:key(group,m.key.id),p_group:group,p_person:id})}
async function ready(){
 try{
  if(!enabled){if(mode.required)throw Error('BOT_REQUIRE_SHARED_DB está ativo, mas BOT_SHARED_DB não está habilitado; inicialização cancelada para evitar saldos locais.');console.warn('ATENÇÃO: BOT_SHARED_DB não está ativo. Esta sessão usará arquivos locais e não sincronizará os saldos.');healthState={ok:true,mode:'local',required:mode.required};return healthState;}
  if(!process.env.BOT_SUPABASE_KEY||!process.env.BOT_DB_EMAIL||!process.env.BOT_DB_PASSWORD)throw Error('Credenciais compartilhadas ausentes');
  const rows=await request('/rest/v1/paneleiro_shared_state?id=eq.1&select=imported,revision');if(rows.length!==1||!rows[0].imported)throw Error('Banco não importado ou conta sem autorização');console.log('Supabase: banco compartilhado autorizado; revisão '+rows[0].revision);healthState={ok:true,mode:'shared',required:mode.required,revision:rows[0].revision};return healthState;
 }catch(error){healthState={ok:false,mode:enabled?'shared':'local',required:mode.required};throw error;}
}
function status(){return {...healthState}}
const extra=new Set(['quote','frase','figfrase','device','perfil','chamada','chamadaadd','chamadadel','velha','ranking','pontos','addpontos','tirarpontos','apostarauravelha','blackjack','corno','rankcorno','addpontocorno','tirarpontocorno','moeda','addaura','tiraraura','distribuiraura','roubaraura','daily','rankgrupo','rankaura','novaaura','rankgrupos','truco','adivinhepersonagem','desenho','adotarpet','meupet','alimentarpet','aguapet','banhopet','brincarpet','hidetag']);
const sharedCommand=(name,category)=>category==='resenha'||extra.has(name);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function command(ctx,canonical,plugin){
 if(!enabled||!sharedCommand(canonical,plugin.category))return plugin.execute(ctx);
 const message=key(ctx.from,ctx.info.key.id),lease=randomUUID();let claim,committed=false,claimed=false;
 try{
 for(let i=0;i<20;i++){claim=await rpc('paneleiro_claim',{p_key:message,p_token:lease});if(claim.status==='duplicate')return;if(claim.status==='ready'){claimed=true;break}await sleep(250+Math.random()*250)}
 if(!claimed)throw Error('Banco ocupado ou não inicializado');
 const pending=[];const target=ctx.columbina;
 const proxy=new Proxy(target,{get(obj,k){if(k==='sendMessage')return async(...args)=>{pending.push(()=>target.sendMessage(...args));return undefined};const v=Reflect.get(obj,k,obj);return typeof v==='function'?v.bind(obj):v}});
 const buffered={...ctx,columbina:proxy,reply:async(...args)=>{pending.push(()=>ctx.reply(...args));return undefined}};
 await scope.run({documents:claim.documents,rank:claim.rank},()=>plugin.execute(buffered));
 const ok=await rpc('paneleiro_complete',{p_key:message,p_token:lease,p_revision:claim.revision,p_documents:claim.documents});if(ok!==true)throw Error('Commit não confirmado');
 committed=true;
 for(const send of pending)await send();
 }catch(err){if(claimed&&!committed)await rpc('paneleiro_release',{p_token:lease}).catch(()=>{});throw err}
}
const inScope=()=>!!scope.getStore();
module.exports={enabled,inScope,read,save,rank,count,ready,status,command,sharedCommand,rpc,request,resolveSharedDbMode};

