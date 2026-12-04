const {json}=require('../../arquivos/js/utilweb')

module.exports={
 name:'dicionario',
 description:'Consulta definições em português no Dicionário Aberto.',
 async execute(c){
  const word=c.q.trim().normalize('NFC').toLowerCase()
  if(!word || word.length>80)return c.reply('Use '+c.prefix+'dicionario palavra.')
  try{
   const entries=await json('https://api.dicionario-aberto.net/word/'+encodeURIComponent(word))
   if(!Array.isArray(entries))throw Error('Formato inesperado')
   const definitions=[]
   for(const entry of entries){
    for(const match of String(entry.xml||'').matchAll(/<def\b[^>]*>([\s\S]*?)<\/def>/g)){
     const definition=match[1].replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
     if(definition)definitions.push(definition.slice(0,500))
     if(definitions.length===5)break
    }
    if(definitions.length===5)break
   }
   if(!definitions.length)return c.reply('Palavra não encontrada no Dicionário Aberto.')
   return c.reply('📖 *'+word+'*\n\n'+definitions.map((d,i)=>(i+1)+'. '+d).join('\n')+'\n\nFonte: Dicionário Aberto')
  }catch{return c.reply('Dicionário indisponível. Consulte https://pt.wiktionary.org/wiki/'+encodeURIComponent(word))}
 }
}
