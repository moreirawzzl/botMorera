import {enabled as panelEnabled,startPanel,receive as panelReceive,workerState,sendPolicy} from './panel-agent.mjs'
import './runtime-info.mjs'
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('./',import.meta.url))
const exec=promisify(execFile)
const env={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}
let stopping=false,child,busy=false,desired=true,restartRequested=false,stopPanel
const gitRaw=async(...args)=>(await exec('git',args,{cwd:root,env,timeout:120000,maxBuffer:1024*1024,windowsHide:true})).stdout
const git=async(...args)=>(await gitRaw(...args)).trim()
async function update(){
 if(await git('branch','--show-current')!=='main')throw Error('A branch local precisa ser main.')
 const dirty=(await gitRaw('status','--porcelain','--untracked-files=no')).split(/\r?\n/).filter(Boolean);
 if(dirty.some(line=>line.slice(3)!=='hiyuki/database/config.json'||line.slice(0,3)!==' M '))throw Error('Existem alterações locais rastreadas. Atualização cancelada para preservar seus arquivos.');
 // A configuração do cliente pode diferir; o merge do Git recusa sobrescrevê-la se houver conflito.
 await git('fetch','origin','main')
 const before=await git('rev-parse','HEAD')
 const remote=await git('rev-parse','FETCH_HEAD')
 const [ahead,behind]=(await git('rev-list','--left-right','--count',before+'...'+remote)).split(/\s+/).map(Number)
 if(ahead>0&&behind===0)return {version:before.slice(0,8),updated:false,ahead}
 if(ahead>0&&behind>0)return {error:'A main local e a remota têm commits próprios. Integre a divergência manualmente antes de usar .push; nenhum reset foi executado.'}
 if(ahead===0&&behind===0)return {version:before.slice(0,8),updated:false,ahead:0}
 await git('merge','--ff-only','FETCH_HEAD')
 const after=await git('rev-parse','HEAD')
 const args=['install','--no-save','--package-lock=false','--no-audit','--no-fund','qrcode','node-webpmux']
 if(process.platform==='win32')await exec(process.env.ComSpec||'cmd.exe',['/d','/s','/c','npm '+args.join(' ')],{cwd:root,env,timeout:300000,windowsHide:true})
 else await exec('npm',args,{cwd:root,env,timeout:300000})
 return {version:after.slice(0,8),updated:true,ahead:0}
}
function launch(){
 if(stopping||!desired||child)return
 child=spawn(process.execPath,[fileURLToPath(new URL('./bot.mjs',import.meta.url))],{cwd:root,env:{...process.env,BOT_SUPERVISED:'1'},stdio:['inherit','inherit','inherit','ipc']})
 const current=child
 workerState('connecting');sendPolicy(current)
 current.on('message',async m=>{
  if(m?.type?.startsWith('panel-')){if(child===current)panelReceive(m);return;}
  if(m?.type!=='bot-update'||typeof m.id!=='string')return
  const reply=data=>{if(current.connected)current.send({type:'bot-update-result',id:m.id,...data},()=>{})}
  if(busy)return reply({error:'Já existe uma atualização em andamento.'})
  busy=true
  try{reply(await update())}catch(e){console.error('Atualização:',e.message);reply({error:'Não foi possível atualizar com segurança. Confira o CMD (branch, conflitos, rede ou dependências). Nenhum reset foi executado.'})}finally{busy=false}
 })
 current.on('error',e=>console.error('Supervisor:',e.message))
 current.on('exit',(code,signal)=>{
  if(child===current)child=undefined;workerState('stopped');
  if(stopping){process.exitCode=0;return;}
  if(restartRequested||code===75){restartRequested=false;if(desired)setTimeout(launch,1200);return}
  if(panelEnabled){if(desired)setTimeout(launch,5000);return}
  console.log('Bot encerrado:',code,signal||'')
  process.exitCode=code||0
 })
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{if(stopping)return;stopping=true;desired=false;stopPanel?.();if(child&&!child.killed)child.kill();setTimeout(()=>{if(child&&!child.killed)child.kill('SIGKILL');process.exit(0)},5000).unref();})
launch()
stopPanel=startPanel({getChild:()=>child,apply:(running,restart)=>{
 if(stopping)return;
 desired=running;
 if(!running){restartRequested=false;if(child&&!child.killed)child.kill();return;}
 if(restart&&child&&!child.killed){restartRequested=true;child.kill();return;}
 if(!child)launch();
}})
