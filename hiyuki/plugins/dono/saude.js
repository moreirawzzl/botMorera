const shared=require('../../arquivos/js/shared-store.js')
const {buildHealthReport}=require('../../arquivos/js/health-check.js')
let busy=false
async function probeFfmpeg(){
 try{
  const {verificarFfmpeg}=await import('../../../lib.mjs')
  return {ok:await verificarFfmpeg(),version:''}
 }catch{return {ok:false,version:''}}
}
module.exports={name:'saude',aliases:['statusbot','health'],description:'Mostra o estado do WhatsApp, banco, FFmpeg e processo.',async execute(c){
 if(!c.isDono)return c.reply('Comando exclusivo do dono do bot.')
 if(c.from?.endsWith('@g.us'))return c.reply('Por segurança, consulte a saúde do bot em uma conversa privada.')
 if(busy)return c.reply('Já estou preparando o diagnóstico.')
 busy=true
 try{
  const report=buildHealthReport({database:shared.status(),ffmpeg:await probeFfmpeg(),version:global.botRuntimeVersion,uptime:process.uptime(),memory:process.memoryUsage()})
  return c.reply(report)
 }catch(error){console.error('Falha no comando saude',error.message);return c.reply('Não consegui montar o diagnóstico. Confira o CMD.')}
 finally{busy=false}
}}
