// LANÇADOR v2 (com git stash) — se este arquivo NÃO tiver a palavra stash, é a versão antiga.
// Lançador Astral: o painel roda /home/container/supervisor.mjs, mas o bot está em /home/container/bot-paneleiro/.
// Antes de iniciar, guarda no stash as edições locais (menos config.json) e atualiza pelo GitHub.
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('./bot-paneleiro/',import.meta.url))
const CONFIG='hiyuki/database/config.json'
if(!existsSync(dir+'supervisor.mjs')){console.error('[Lançador] supervisor.mjs não encontrado em '+dir+' — confira o nome da pasta.');process.exit(1)}
process.chdir(dir)
if(existsSync('.env'))process.loadEnvFile('.env')
const sh=(cmd,args,opt={})=>String(execFileSync(cmd,args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe'],...opt})??'').trim()
const gitRaw=(...a)=>execFileSync('git',['-c','user.name=astral','-c','user.email=astral@local',...a],{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']})
const git=(...a)=>gitRaw(...a).trim()
let packagesChanged=false
if(process.env.LANCADOR_UPDATE!=='0'&&existsSync('.git')){
 try{
  const before=git('rev-parse','HEAD')
  const changed=gitRaw('status','--porcelain','-z','--untracked-files=no').split('\0').filter(l=>l.length>3).map(l=>l.slice(3)).filter(f=>f!==CONFIG)
  if(changed.length){
   git('stash','push','-m','astral-backup-'+Date.now(),'--',...changed)
   console.log('[Lançador] Edições locais guardadas no git stash (nada foi apagado): '+changed.join(', '))
  }
  git('fetch','origin','main')
  try{git('merge','--ff-only','FETCH_HEAD')}catch(e){console.error('[Lançador] Atualização não aplicada ('+String(e.stderr||e.message).split('\n')[0]+'). Seguindo com a versão atual.')}
  const after=git('rev-parse','HEAD')
  console.log('[Lançador] Versão do bot: '+after.slice(0,7)+(after===before?' (já estava atualizado)':' (atualizado de '+before.slice(0,7)+')'))
  if(after!==before)packagesChanged=/(^|\n)package(-lock)?\.json(\n|$)/.test(git('diff','--name-only',before,after))
 }catch(e){console.error('[Lançador] Falha ao atualizar pelo git: '+String(e.stderr||e.message).split('\n')[0]+'. Seguindo com a versão atual.')}
}
if(packagesChanged||!existsSync('node_modules/@whiskeysockets/baileys')){
 console.log('[Lançador] Instalando dependências do bot...')
 sh('npm',['ci','--no-audit','--no-fund'],{stdio:'inherit'})
}
console.log('[Lançador] Iniciando o bot em '+dir)
await import('./bot-paneleiro/supervisor.mjs')
