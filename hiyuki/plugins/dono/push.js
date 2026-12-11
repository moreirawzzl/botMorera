const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const exec=promisify(execFile)
const root=path.resolve(__dirname,'../../..')
let busy=false

async function git(...args){
 const {stdout}=await exec('git',args,{
  cwd:root,
  env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'},
  timeout:120000,
  maxBuffer:2*1024*1024,
  windowsHide:true
 })
 return String(stdout||'').trim()
}

module.exports={
 name:'push',
 description:'Publica alterações locais seguras da main no GitHub.',
 async execute(c){
  if(!c.isDono)return c.reply('Comando exclusivo do dono do bot.')
  if(busy)return c.reply('Já existe um push em andamento.')
  busy=true
  try{
   await c.reply('📤 Verificando as alterações locais e a main do GitHub...')
   const {createGitPublisher}=await import(pathToFileURL(path.join(root,'git-push.mjs')).href)
   const result=await createGitPublisher({git,configFile:path.join(root,'hiyuki','database','config.json')})({message:c.q||'Atualização do BOT Paneleiro'})
   if(!result.ok){
    if(result.reason==='branch')return c.reply('O push só é permitido na branch main. Nenhum arquivo foi alterado.')
    if(result.reason==='behind')return c.reply('A main do GitHub tem '+result.behind+' commit(s) que ainda não estão neste servidor. Use .atualizar primeiro e depois tente .push novamente.')
    if(result.reason==='staged')return c.reply('Há arquivos já preparados para commit fora da lista segura. Nada foi enviado; não vou incluir configurações ou dados do servidor.')
    if(result.reason==='stash-conflict')return c.reply('As alterações locais guardadas não puderam ser aplicadas sem conflito. O backup continua no Git stash; nenhum arquivo foi apagado.')
    return c.reply('Não foi possível publicar as alterações com segurança.')
   }
   if(!result.pushed)return c.reply('✅ Não há alterações de código para enviar.'+(result.skippedConfig?' O config.json local foi mantido apenas no servidor.':''))
   return c.reply('✅ *PUSH CONCLUÍDO*\n\nCommit: '+result.commit+'\nArquivos: '+(result.files.join(', ')||'commits locais existentes')+(result.skippedConfig?'\n\n🔒 hiyuki/database/config.json não foi enviado.':'')+'\n\nA main do GitHub foi atualizada.')
  }catch(error){
   const detail=String(error?.stderr||error?.message||'')
   if(/authentication failed|permission denied|could not read username|write access|403/i.test(detail)){
    return c.reply('O GitHub recusou a autenticação de escrita. O código foi preservado no servidor; configure uma credencial com permissão de escrita no repositório para concluir o push.')
   }
   if(/non-fast-forward|fetch first|rejected/i.test(detail)){
    return c.reply('O GitHub recebeu outra atualização antes deste envio. Use .atualizar para sincronizar e depois tente .push novamente.')
   }
   console.error('Push GitHub:',error?.code||error?.name||'erro')
   return c.reply('Não consegui concluir o push. Nenhum envio forçado foi feito; confira a conexão e tente novamente.')
  }finally{busy=false}
 }
}
