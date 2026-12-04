module.exports={name:'figurinhachamada',aliases:['figchamada','setfigchamada'],description:'Define a figurinha enviada ao recusar chamadas.',async execute(c){
 if(!c.isDono)return c.reply('Somente o dono do bot pode definir a figurinha de chamadas.')
 const {setCallSticker,clearCallSticker,getCallSticker}=await import('../../../call-guard.mjs')
 const op=(c.args?.[0]||'').toLowerCase()
 if(op==='status')return c.reply(getCallSticker()?'Figurinha de chamadas configurada.':'Nenhuma figurinha de chamadas configurada.')
 if(op==='remover'){clearCallSticker();return c.reply('Figurinha removida. O bot continuará recusando chamadas.')}
 try{
  const {loadCallSticker}=await import('../../../call-sticker-media.mjs')
  const {bytes,audio}=await loadCallSticker(c)
  setCallSticker(bytes,audio)
  return c.reply('✅ Figurinha de chamada salva! O bot vai enviá-la no privado após recusar uma ligação.')
 }catch(e){console.warn('Figurinha de chamada:',e?.name||'erro',e?.code||'');const detail=/^(Marque|Não identifiquei|Mídia sem|Arquivo acima|Use um vídeo|Figurinha WebP|Mídia vazia)/.test(e?.message||'')?e.message:'Não consegui baixar ou salvar a mídia. Reenvie a figurinha original e marque a nova mensagem.';return c.reply('❌ '+detail)}
}}
