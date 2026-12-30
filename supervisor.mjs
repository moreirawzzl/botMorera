import {enabled as panelEnabled,startPanel,receive as panelReceive,workerState,sendPolicy} from './panel-agent.mjs'
import {createUpdateSafety,normalizeGitOutput,testEnvironment} from './update-safety.mjs'
import './runtime-info.mjs'
import {spawn,execFile} from 'node:child_process'
import {existsSync} from 'node:fs'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const root=fileURLToPath(new URL('./',import.meta.url))
const exec=promisify(execFile)
const env={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}
let stopping=false,child,busy=false,desired=true,restartRequested=false,stopPanel,starting=true,startupBlocked=false
let expectedUpdateRestart=false,verifyTimer
const failingCandidates=new WeakSet()
const gitRaw=async(...args)=>(await exec('git',args,{cwd:root,env,timeout:120000,maxBuffer:1024*1024,windowsHide:true})).stdout
const git=async(...args)=>normalizeGitOutput(await gitRaw(...args))
async function npm(args,timeout=300000){
 if(process.platform==='win32')return exec(process.env.ComSpec||'cmd.exe',['/d','/s','/c','npm '+args.join(' ')],{cwd:root,env,timeout,maxBuffer:16*1024*1024,windowsHide:true})
 return exec('npm',args,{cwd:root,env,timeout,maxBuffer:16*1024*1024,windowsHide:true})
}
async function install(){
 const {stdout,stderr}=await npm(['install','--no-save','--package-lock=false','--no-audit','--no-fund','qrcode','node-webpmux'])
 if(stdout)process.stdout.write(stdout)
 if(stderr)process.stderr.write(stderr)
}
// Somente os testes do projeto: cópias antigas em subpastas não podem barrar a atualização.
async function runTests(){
 const {stdout,stderr}=await exec(process.execPath,['--test','test/**/*.test.{mjs,cjs}'],{cwd:root,env:testEnvironment(env),timeout:600000,maxBuffer:16*1024*1024,windowsHide:true})
 if(stdout)process.stdout.write(stdout)
 if(stderr)process.stderr.write(stderr)
}
const updateSafety=createUpdateSafety({git,install,runTests,configFile:path.join(root,'hiyuki','database','config.json'),stateFile:path.join(root,'auth','update-pending.json')})
function clearVerifyTimer(){if(verifyTimer){clearTimeout(verifyTimer);verifyTimer=undefined}}
function stopWorker(current,reason=''){
 if(!current||current.exitCode!==null||current.signalCode)return
 if(reason)console.warn('[Supervisor] Encerrando worker:',reason)
 try{current.kill('SIGTERM')}catch(error){console.warn('[Supervisor] Falha ao sinalizar worker:',error.message)}
 const force=setTimeout(()=>{
  if(current.exitCode!==null||current.signalCode)return
  console.error('[Supervisor] Worker não encerrou após SIGTERM; usando SIGKILL.')
  try{current.kill('SIGKILL')}catch(error){console.error('[Supervisor] Falha ao forçar encerramento:',error.message)}
 },8000)
 force.unref()
}
function failCandidate(current,reason){
 if(failingCandidates.has(current))return
 failingCandidates.add(current)
 clearVerifyTimer()
 console.error('Atualização:',reason)
 stopWorker(current,'candidato de atualização inválido')
}
function launch(){
 if(stopping||!desired||child)return
 const expectedVersion=updateSafety.pending?.after||null
 let confirmed=false
 child=spawn(process.execPath,[fileURLToPath(new URL('./bot.mjs',import.meta.url))],{cwd:root,env:{...process.env,BOT_SUPERVISED:'1',BOT_SUPERVISOR_PID:String(process.pid)},stdio:['inherit','inherit','inherit','ipc']})
 const current=child
 workerState('connecting');sendPolicy(current)
 if(expectedVersion){
  verifyTimer=setTimeout(()=>failCandidate(current,'a nova versão não conectou ao WhatsApp no prazo. Vou restaurar a versão anterior.'),180000)
  verifyTimer.unref()
 }
 current.on('message',async m=>{
  if(m?.type?.startsWith('panel-')){if(child===current)panelReceive(m);return;}
  if(m?.type==='bot-ready'){
   if(!expectedVersion||child!==current||confirmed)return
   if(!updateSafety.matches(m.version))return failCandidate(current,'o bot conectou com uma revisão diferente da que foi atualizada.')
   if(updateSafety.confirm(m.version)){confirmed=true;clearVerifyTimer();console.log('Atualização confirmada: WhatsApp conectado na revisão',m.version)}
   return
  }
  if(m?.type!=='bot-update'||typeof m.id!=='string')return
  const reply=data=>{if(current.connected)current.send({type:'bot-update-result',id:m.id,...data},()=>{})}
  if(busy)return reply({error:'Já existe uma atualização em andamento.'})
  busy=true
  try{
   const result=await updateSafety.prepare()
   if(result.updated)expectedUpdateRestart=true
   reply(result)
  }catch(e){if(e.stdout)process.stdout.write(e.stdout);if(e.stderr)process.stderr.write(e.stderr);console.error('Atualização:',e.message);reply({error:e.reason?'Não foi possível atualizar com segurança. '+e.reason+' Veja os detalhes no console.':'Não foi possível atualizar com segurança. Confira o CMD (branch, alterações locais, rede, dependências ou testes). A versão anterior foi restaurada quando possível.'})}
  finally{busy=false}
 })
 current.on('error',e=>console.error('Supervisor:',e.message))
 current.on('exit',async(code,signal)=>{
  if(child===current)child=undefined
  if(verifyTimer)clearVerifyTimer()
  console.error('[Supervisor] Worker encerrou:',`code=${code??'null'}`,`signal=${signal||'nenhum'}`)
  workerState('stopped')
  if(stopping){process.exitCode=0;return;}
  const requestedUpdateRestart=expectedUpdateRestart&&code===75
  expectedUpdateRestart=false
  if(updateSafety.pending&&!requestedUpdateRestart){
   try{
    const result=await updateSafety.rollback()
    console.error('Atualização revertida após falha de inicialização.',result.version)
   }catch(e){desired=false;console.error('Rollback automático interrompido:',e.message);console.error('O bot permanecerá parado para preservar alterações locais. Revise o CMD antes de iniciá-lo novamente.');return}
   if(desired)setTimeout(launch,1200)
   return
  }
  if(restartRequested||requestedUpdateRestart||code===75){restartRequested=false;if(desired)setTimeout(launch,1200);return}
  if(panelEnabled){if(desired)setTimeout(launch,5000);return}
  console.log('Bot encerrado:',code,signal||'')
  process.exitCode=code||0
 })
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{
 if(stopping)return
 stopping=true;desired=false;stopPanel?.()
 const current=child
 stopWorker(current,'encerramento solicitado pelo painel ou pelo sistema')
 const force=setTimeout(()=>{if(current&&current.exitCode===null&&current.signalCode===null){try{current.kill('SIGKILL')}catch{}}process.exit(0)},5000)
 force.unref()
})
async function start(){
 stopPanel=startPanel({getChild:()=>child,apply:(running,restart)=>{
  if(stopping||startupBlocked)return;
  desired=running;
  if(!running){restartRequested=false;stopWorker(child,'parada solicitada pelo painel');return;}
  if(restart&&child&&!child.killed){restartRequested=true;stopWorker(child,'reinício solicitado pelo painel');return;}
  if(!child&&!starting)launch();
 }})
 if(updateSafety.pending&&!updateSafety.pending.tested){
  try{
   const result=await updateSafety.resumePreflight()
   if(result.rolledBack)console.error('A verificação interrompida falhou; versão anterior restaurada.',result.version)
  }catch(error){startupBlocked=true;desired=false;console.error('Inicialização bloqueada para preservar a revisão pendente:',error.message)}
 }else if(!updateSafety.pending&&process.env.AUTO_UPDATE==='1'){
  try{
   const result=await updateSafety.prepare()
   if(result.error)console.error('Atualização automática segura ignorada:',result.error)
   else if(result.updated)console.log('Atualização automática preparada e testada:',result.version,'Arquivos locais preservados:',(result.backedUpFiles||[]).join(', ')||'nenhum')
   else console.log('Bot já está na versão atual:',result.version)
  }catch(error){console.error('Atualização automática segura falhou; mantendo a versão atual quando possível:',error.message)}
 }
 // Instala os desenhos reais uma única vez antes de iniciar o worker.
 const datasetManifest=path.join(root,'hiyuki','database','gartic-real','manifest.json')
 if(!startupBlocked&&!existsSync(datasetManifest)){
  try{
   console.log('Gartic: instalando os desenhos reais do Gartic.io e Quick, Draw! (primeira inicialização)...')
   const result=await exec(process.execPath,[path.join(root,'scripts','download-gartic-datasets.mjs')],{cwd:root,env,timeout:900000,maxBuffer:32*1024*1024,windowsHide:true})
   if(result.stdout)process.stdout.write(result.stdout)
   if(result.stderr)process.stderr.write(result.stderr)
  }catch(error){
   if(error.stdout)process.stdout.write(error.stdout)
   if(error.stderr)process.stderr.write(error.stderr)
   console.error('Gartic: não consegui instalar os datasets automaticamente:',error.message)
  }
 }
 starting=false
 if(!startupBlocked&&desired)launch()
}
void start()
