const fs=require('node:fs'),path=require('node:path')
const {execFile}=require('node:child_process'),{promisify}=require('node:util')
const runDefault=promisify(execFile)
const root=path.resolve(__dirname,'../../../')
function candidates(platform,env){
 return [...(env.WHISPER_PYTHON?[[env.WHISPER_PYTHON,[]]]:[]),...(platform==='win32'?[['py',['-3.12']],['py',['-3']]]:[]),['python3',[]],['python',[]]]
}
function createEngine({run=runDefault,platform=process.platform,env=process.env,dir=path.join(root,'auth','whisper-runtime'),mkdir=fs.mkdirSync}={}){
 const paths=platform==='win32'?path.win32:path.posix
 const python=paths.join(dir,platform==='win32'?'Scripts/python.exe':'bin/python')
 const cache=paths.join(dir,'models')
 const opts={windowsHide:true,maxBuffer:2*1024*1024,env:{...env,PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',HF_HOME:cache,OMP_NUM_THREADS:'2'}}
 const call=(exe,args,timeout=90000)=>run(exe,args,{...opts,timeout})
 const check=()=>call(python,['-c','from faster_whisper import WhisperModel'])
 let setup
 async function install(){
  try{await check();return python}catch{}
  mkdir(dir,{recursive:true})
  let found=false,last
  for(const [exe,args] of candidates(platform,env)){
   try{await call(exe,[...args,'-m','venv',dir],180000);found=true;break}catch(e){last=e}
  }
  if(!found)throw Object.assign(new Error('Python 3 com venv indisponível no servidor.'),{stage:'python',cause:last})
  try{
   await call(python,['-m','pip','install','--disable-pip-version-check','--no-cache-dir','--only-binary=:all:','faster-whisper==1.2.1'],600000)
   await check()
  }catch(e){throw Object.assign(new Error('Falha na instalação do Faster Whisper.'),{stage:'install',cause:e})}
  return python
 }
 async function prepare(){if(!setup)setup=install().catch(e=>{setup=null;throw e});return setup}
 async function transcribe(input,output,language){
  const exe=await prepare()
  const script=paths.join(__dirname,'whisper-worker.py')
  try{await call(exe,[script,input,output,language,cache],600000)}
  catch(e){throw Object.assign(new Error('Falha ao carregar o modelo ou transcrever.'),{stage:'inference',cause:e})}
 }
 return {prepare,transcribe}
}
const engine=createEngine()
module.exports={createEngine,candidates,engine}
