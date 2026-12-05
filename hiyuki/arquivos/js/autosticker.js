const fs=require('node:fs'),path=require('node:path');
const file=path.resolve(__dirname,'../../database/autosticker.json');
function read(){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;return {}}}
function enabled(jid){return read()[jid]===true}
async function configure(c){
 if(!c.isGroup||!c.isAdm)return c.reply('Somente administradores do grupo podem configurar o Auto Sticker.');
 const op=(c.args[0]||'').toLowerCase();
 if(!['on','off','ligar','desligar'].includes(op))return c.reply('Auto Sticker: '+(enabled(c.from)?'ligado':'desligado')+'. Use '+c.prefix+'autosticker on/off.');
 const active=['on','ligar'].includes(op),data=read();if(active)data[c.from]=true;else delete data[c.from];
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(data));fs.renameSync(file+'.tmp',file);
 return c.reply(active?'✅ Auto Sticker ligado! Fotos viram figurinhas; vídeos com áudio enviam figurinha sonora de até 10 segundos. Vídeos de até 32 MB são aceitos.':'❌ Auto Sticker desligado.');
}
module.exports={enabled,configure};
