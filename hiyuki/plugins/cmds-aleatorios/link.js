module.exports={name:'link',description:'Mostra o link de convite do grupo (todos os membros)',async execute(c){
 if(!c.isGroup)return c.reply('Use este comando dentro de um grupo.');
 try{
  const code=await c.columbina.groupInviteCode(c.from);
  if(typeof code!=='string'||!/^[A-Za-z0-9_-]{10,128}$/.test(code))return c.reply('Não consegui obter o link de convite.');
  return c.reply('🔗 *LINK DO GRUPO*\n\nhttps://chat.whatsapp.com/'+code+'\n\nCompartilhe com quem deseja convidar!');
 }catch{return c.reply('Não consegui obter o link. Verifique se o bot é administrador do grupo.');}
}};
