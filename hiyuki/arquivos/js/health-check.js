function formatUptime(seconds){
 const value=Math.max(0,Math.floor(Number(seconds)||0))
 return Math.floor(value/3600)+'h '+Math.floor(value%3600/60)+'min '+value%60+'s'
}
function buildHealthReport({database,ffmpeg,version,uptime,memory}){
 const db=database?.ok
  ?database.mode==='shared'?'✅ compartilhado'+(Number.isSafeInteger(database.revision)?' (revisão '+database.revision+')':'')
   :'⚠️ local; saldos não sincronizados'
  :'❌ indisponível'
 const media=ffmpeg?.ok?'✅ disponível'+(ffmpeg.version?' ('+String(ffmpeg.version).slice(0,80)+')':''):'⚠️ não encontrado'
 const rss=Number(memory?.rss)||0
 const versionText=String(version||'Desconhecida').split(/\r?\n/,1)[0].slice(0,100)
 return [
  '🩺 *SAÚDE DO BOT*',
  '',
  'WhatsApp: ✅ conectado (respondeu a este comando)',
  'Banco de dados: '+db,
  'FFmpeg: '+media,
  'Versão: '+versionText,
  'Online: '+formatUptime(uptime),
  'Memória do bot: '+(rss/1048576).toFixed(1)+' MB'
 ].join('\n')
}
module.exports={buildHealthReport,formatUptime}
