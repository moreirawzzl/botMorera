module.exports={
 name:'bemvindo',description:'Edita e testa mensagens personalizadas de entrada e saída; as regras sempre são enviadas aos novos membros.',category:'admin',aliases:['welcome','boasvindas','w'],
 async execute(c){
 if(!c.isGroup)return c.reply('Este comando só pode ser usado em grupos.');
 if(!c.isAdm&&!c.isDono)return c.reply('Somente administradores podem editar as boas-vindas.');
 if(!c.welcomeSettings)return c.reply('Configuração de boas-vindas indisponível. Atualize o bot.');
 const cmd=c.prefix+'bemvindo',args=[...c.args],first=(args.shift()||'').toLowerCase();
 let part=first==='saida'||first==='saída'?'goodbye':first==='entrada'?'welcome':null;
 const op=part?(args.shift()||'status').toLowerCase():first;
 const field=part==='goodbye'?'goodbyeText':'welcomeText';
 try{
 let settings;
 if(['on','1','ativar','off','0','desativar'].includes(op)){
 const enable=['on','1','ativar'].includes(op);
 settings=await c.welcomeSettings.patch(c.from,part?{[part]:enable}:{welcome:enable,goodbye:enable});
 return c.reply('✅ '+(part==='goodbye'?'Saídas':part==='welcome'?'Entradas':'Entradas e saídas')+' '+(enable?'ativadas':'desativadas')+'.');
 }
 if(['legenda','set','definir'].includes(op)){
 const raw=typeof c.rawArgs==='string'?c.rawArgs.replace(/^\S+\s*/,''):'';
 const text=(part?raw.replace(/^\S+\s*/,''):raw)||args.join(' ');
 if(text.length>400)return c.reply('Máximo de 400 caracteres.');
 await c.welcomeSettings.patch(c.from,{[field]:text.trim()});
 return c.reply('✅ '+(text.trim()?'Mensagem salva: '+text.trim():'Mensagem padrão restaurada.')+'\nUse '+cmd+' '+(part==='goodbye'?'saida ':'')+'test para conferir.');
 }
 settings=await c.welcomeSettings.get(c.from);
 if(['test','testar'].includes(op)){
 const template=settings[field]||(part==='goodbye'?'Saiu do grupo.':'Bem-vindo(a) ao grupo!');
 const preview=await c.welcomePreview(c.sender,template,part!=='goodbye');
 return c.columbina.sendMessage(c.from,{...preview,text:'👋 *Prévia — '+(part==='goodbye'?'saída':'entrada')+'*\n\n'+preview.text});
 }
 return c.reply('👋 *BOAS-VINDAS E SAÍDAS*\nMensagem personalizada de entrada: '+(settings.welcome?'ATIVA':'DESATIVADA')+'\n'+(settings.welcomeText||'Mensagem padrão')+'\nSaída: '+(settings.goodbye?'ATIVA':'DESATIVADA')+'\n'+(settings.goodbyeText||'Mensagem padrão')+'\n\nAs regras vigentes sempre são enviadas a novos membros.\n\n'+cmd+' on/off — ambos\n'+cmd+' entrada on/off — somente entrada personalizada\n'+cmd+' legenda Olá {nome}, bem-vindo ao {grupo}!\n'+cmd+' test — prévia de entrada\n'+cmd+' saida on/off — somente saídas\n'+cmd+' saida legenda Até logo, {nome}!\n'+cmd+' saida test — prévia de saída\n'+cmd+' status — configurações');
 }catch(e){console.error('Boas-vindas:',e.message);return c.reply('Não foi possível consultar ou salvar as boas-vindas: '+e.message);}
 }
};

