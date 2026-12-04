module.exports={name:'figurinhachamada',aliases:['figchamada','setfigchamada'],description:'Define a figurinha enviada ao recusar chamadas.',async execute(c){
 if(!c.isDono)return c.reply('Somente o dono do bot pode definir a figurinha de chamadas.')
 const {setCallSticker,clearCallSticker,getCallSticker}=await import('../../../call-guard.mjs')
 const op=(c.args?.[0]||'').toLowerCase()
 if(op==='status')return c.reply(getCallSticker()?'Figurinha de chamadas configurada.':'Nenhuma figurinha de chamadas configurada.')
 if(op==='remover'){clearCallSticker();return c.reply('Figurinha removida. O bot continuará recusando chamadas.')}
 try{
  const {loadCallSticker,loadCallStickerFile,mediaFailure}=await import('../../../call-sticker-media.mjs')
  const {bytes,audio,audioWarning}=await (op==='arquivo'?loadCallStickerFile():loadCallSticker(c))
  try{setCallSticker(bytes,audio)}catch(e){if(/^(Figurinha WebP|Arquivo acima)/.test(e.message||''))throw e;throw mediaFailure(e,'Gravação da figurinha')}
  return c.reply('✅ Figurinha de chamada salva'+(audio?' com áudio':'')+'! O bot vai enviá-la no privado após recusar uma ligação.'+(audioWarning?'\n⚠️ O áudio original não pôde ser recuperado ('+audioWarning+'). Para manter o som, marque o vídeo original.':''))
 }catch(e){console.warn('Figurinha de chamada:',e?.stage||e?.name||'erro',e?.statusCode||e?.code||'');const detail=/^(Marque|Não identifiquei|Mídia sem|Arquivo acima|Use um vídeo|Figurinha WebP|Mídia vazia|Integridade|Arquivo não encontrado|Download|Conversão|Gravação|Não consegui recuperar)/.test(e?.message||'')?e.message:'Falha ao preparar a figurinha ('+String(e?.code||e?.name||'erro').replace(/[^a-zA-Z0-9_]/g,'').slice(0,40)+').';return c.reply('❌ '+detail)}
}}
