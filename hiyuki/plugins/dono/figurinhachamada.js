const {media}=require('../../arquivos/js/imagemComando')
module.exports={name:'figurinhachamada',aliases:['figchamada','setfigchamada'],description:'Define a figurinha enviada ao recusar chamadas.',async execute(c){
 if(!c.isDono)return c.reply('Somente o dono do bot pode definir a figurinha de chamadas.')
 const {setCallSticker,clearCallSticker,getCallSticker}=await import('../../../call-guard.mjs')
 const op=(c.args?.[0]||'').toLowerCase()
 if(op==='status')return c.reply(getCallSticker()?'Figurinha de chamadas configurada.':'Nenhuma figurinha de chamadas configurada.')
 if(op==='remover'){clearCallSticker();return c.reply('Figurinha removida. O bot continuará recusando chamadas.')}
 try{
  const sticker=await media(c,'sticker',900*1024)
  setCallSticker(sticker)
  return c.reply('✅ Figurinha de chamada salva! O bot vai enviá-la no privado após recusar uma ligação.')
 }catch{return c.reply('Responda a uma figurinha com '+c.prefix+'figurinhachamada. Use uma figurinha de até 900 KB.')}
}}
