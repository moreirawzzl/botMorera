// Run ONCE on Moreira's computer, with both bots stopped. Never share the admin key.
import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {randomBytes,randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
const root=fileURLToPath(new URL('./',import.meta.url)),base='https://dwpuetfbyuypkvhemozt.supabase.co';
const dir=join(root,'hiyuki','database'),envFile=join(root,'.env'),handoff=join(root,'.env.andrade-shared'),pending=join(root,'.env.moreira-shared');
if(!process.stdin.isTTY)throw Error('Execute em um CMD interativo.');
const required=['aura-jogo.json','jogo-da-velha.json','ranking-corno.json','rankinggrupo.json'];
const optional=['blackjack.json','aura-desafios.json','entretenimento.json'];
const names=[...required,...optional],docs={};
const exists=async p=>{try{await stat(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}};
for(const name of names){
 if(!await exists(join(dir,name))){if(required.includes(name))throw Error('Arquivo obrigatório ausente: '+name);docs[name]={};continue}
 const value=JSON.parse((await readFile(join(dir,name),'utf8')).replace(/^\uFEFF/,''));
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('JSON inválido: '+name);
 docs[name]=value;
}
const rank=docs['rankinggrupo.json'];delete docs['rankinggrupo.json'];
if(!docs['jogo-da-velha.json'].jogos||!docs['jogo-da-velha.json'].pontos||!docs['jogo-da-velha.json'].feitos)throw Error('Estrutura do jogo da velha inesperada; importação cancelada.');
for(const members of Object.values(rank)){if(!members||typeof members!=='object'||Array.isArray(members)||Object.values(members).some(n=>!Number.isSafeInteger(n)||n<0))throw Error('Ranking de mensagens inválido.')}
const current=await exists(envFile)?await readFile(envFile,'utf8'):'';
if(parseEnv(current).BOT_SHARED_DB==='1'||await exists(handoff)||await exists(pending))throw Error('Configuração compartilhada existente. Não execute novamente.');
let muted=false;
const rl=createInterface({input:process.stdin,output:new Writable({write(chunk,enc,cb){if(!muted)process.stdout.write(chunk,enc);cb()}}),terminal:true});
async function hidden(prompt){process.stdout.write(prompt);muted=true;try{return (await rl.question('')).trim()}finally{muted=false;process.stdout.write('\n')}}
async function api(key,route,method='GET',body){
 const r=await fetch(base+route,{method,headers:{apikey:key,Authorization:'Bearer '+key,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!r.ok)throw Error(route+' HTTP '+r.status);return r.json();
}
try{
 console.log('IMPORTAÇÃO OFICIAL — pare os dois bots. Nenhum arquivo de Andrade será usado.');
 if((await rl.question('Digite MOREIRA para confirmar que estes dados são os seus: ')).trim()!=='MOREIRA')throw Error('Cancelado.');
 const publishable=(await rl.question('Chave publishable (ou anon) do projeto: ')).trim();
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishable)&&!/^eyJ[A-Za-z0-9_.-]+$/.test(publishable))throw Error('Chave pública inválida.');
 const admin=await hidden('Chave service_role (legada JWT; não será salva): ');
 if(!/^eyJ[A-Za-z0-9_.-]+$/.test(admin)||admin===publishable)throw Error('Use a chave service_role separada, apenas neste terminal.');
 const claims=JSON.parse(Buffer.from(admin.split('.')[1],'base64url').toString('utf8'));if(claims.role!=='service_role')throw Error('Chave administrativa inválida.');
 const state=await api(admin,'/rest/v1/paneleiro_shared_state?id=eq.1&select=imported');if(state.length!==1||state[0].imported)throw Error('Banco já importado ou não preparado. Nenhum reset executado.');
 const backup=join(homedir(),'.paneleiro-backups',new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID());await mkdir(backup,{recursive:true,mode:0o700});for(const name of names)if(await exists(join(dir,name)))await copyFile(join(dir,name),join(backup,name));
 console.log('Backup local: '+backup);
 const accounts={};
 for(const role of ['moreira','andrade']){
 const email='paneleiro-'+role+'-'+randomBytes(6).toString('hex')+'@example.com',password=randomBytes(32).toString('base64url');
 const u=await api(admin,'/auth/v1/admin/users','POST',{email,password,email_confirm:true});if(!u.id)throw Error('Conta não criada: '+role);
 accounts[role]={id:u.id,email,password};
 }
 const config=role=>'BOT_SHARED_DB=1\nBOT_SUPABASE_URL='+base+'\nBOT_SUPABASE_KEY='+publishable+'\nBOT_DB_EMAIL='+accounts[role].email+'\nBOT_DB_PASSWORD='+accounts[role].password+'\n';
 await writeFile(pending,config('moreira'),{flag:'wx',mode:0o600});
 await writeFile(handoff,config('andrade'),{flag:'wx',mode:0o600});
 const imported=await api(admin,'/rest/v1/rpc/paneleiro_import','POST',{p_documents:docs,p_rank:rank,p_moreira:accounts.moreira.id,p_andrade:accounts.andrade.id});
 if(imported!==true)throw Error('Importação não confirmada.');
 const keys=/^\s*(?:export\s+)?(?:BOT_SHARED_DB|BOT_SUPABASE_URL|BOT_SUPABASE_KEY|BOT_DB_EMAIL|BOT_DB_PASSWORD)\s*=/;
 const kept=current.split(/\r?\n/).filter(l=>!keys.test(l)).join('\n').trimEnd();
 await writeFile(envFile,kept+'\n'+config('moreira'),{mode:0o600});
 console.log('IMPORTADO. Configuração Moreira ativada no .env.');
 console.log('Andrade: transfira .env.andrade-shared por canal privado. Ele deve copiar as 5 variáveis para o .env dele, sem apagar outras configurações.');
 console.log('Não compartilhe a service_role, auth/ nem os arquivos de configuração pelo GitHub.');
}catch(e){console.error('Importação interrompida: '+e.message+'. Não repita se os arquivos .env.*-shared foram criados; verifique o status antes.');process.exitCode=1}finally{rl.close()}
