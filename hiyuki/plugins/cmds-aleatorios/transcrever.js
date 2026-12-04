const {translate}=require('../../arquivos/js/traducao')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {engine}=require('../../arquivos/js/whisper-engine')
let busy=false
module.exports={name:'transcrever',description:'Transcreve áudio marcado com Whisper local (instalação opcional).',async execute(c,mode='transcrever'){
 const langs=mode==='traduziraudio'?(c.q||'pt en').trim().split(/\s+/):['auto'];if(mode==='traduziraudio'&&(langs.length!==2||!langs.every(x=>/^[a-z]{2,3}$/.test(x))))return c.reply('Marque um áudio e use .traduziraudio pt en.')
 const max=mode==='resumiraudio'?300:120;
 if(busy)return c.reply('Já existe uma transcrição em andamento.')
 const B=await import('@whiskeysockets/baileys')
 const m=B.normalizeMessageContent(c.info.message),q=B.normalizeMessageContent(m?.extendedTextMessage?.contextInfo?.quotedMessage)
 const a=q?.audioMessage
 if(!a||a.viewOnce||!Number.isFinite(Number(a.seconds))||Number(a.seconds)>max||Number(a.seconds)<=0)return c.reply('Marque um áudio comum de até '+(max/60)+' minutos.')
 busy=true;let dir
 try{
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-transcrever-'))
 const chunks=[];let size=0
 for await(const x of await B.downloadContentFromMessage(a,'audio')){size+=x.length;if(size>8*1024*1024)throw Error('Áudio grande');chunks.push(x)}
 const input=path.join(dir,'audio.ogg');fs.writeFileSync(input,Buffer.concat(chunks))
 await c.reply('🎙️ Transcrevendo áudio... Na primeira utilização, pode ser necessário baixar o modelo local.')
 await engine.transcribe(input,path.join(dir,'audio.txt'),langs[0])
 const result=fs.readFileSync(path.join(dir,'audio.txt'),'utf8').trim()
 if(!result)return c.reply('Nenhuma fala identificada.')
 if(mode==='resumiraudio')return require('./resumo.js').execute({...c,info:{message:{}},q:result.slice(0,30000)})
 if(mode==='traduziraudio'){
  const base=process.env.LIBRETRANSLATE_URL
  if(!base)return c.reply('Configure LIBRETRANSLATE_URL.')
  const chunks=result.match(/[\s\S]{1,1800}(?:\s|$)|[\s\S]{1,1800}/g)||[result]
  const translations=[]
  for(const chunk of chunks.slice(0,10)){
   try{translations.push(await translate(chunk,langs[0],langs[1]))}
   catch{return c.reply('O áudio foi transcrito, mas o serviço de tradução está indisponível.')}
  }
  return c.reply('🌐 *TRADUÇÃO DO ÁUDIO ('+langs.join(' → ')+')*\n\n'+translations.join(' ').slice(0,8000))
 }
 return c.reply('🎙️ *TRANSCRIÇÃO*\n\n'+result.slice(0,8000))
 }catch(e){console.error('[whisper]',e.stage||'audio',e.message,String(e.cause?.stderr||e.cause?.message||'').slice(-2000));return c.reply(e.stage==='python'?'A hospedagem não disponibilizou Python 3 com venv. O responsável deve conferir o console da hospedagem.':e.stage==='install'?'Não consegui instalar o transcritor nesta hospedagem. O responsável deve conferir o console.':e.stage==='inference'?'Não consegui concluir a transcrição local. O responsável deve conferir o console da hospedagem.':'Não consegui baixar ou processar esse áudio. Reenvie e tente novamente.')}
 finally{busy=false;if(dir)fs.rmSync(dir,{recursive:true,force:true})}
}}