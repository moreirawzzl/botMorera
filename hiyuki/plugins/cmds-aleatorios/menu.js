const fs=require('node:fs')
const path=require('node:path')
const mascoteMenu=fs.readFileSync(path.join(__dirname,'mascote-menu-spfc.png'))
const labels = {
 utilidades:'🧰 UTILIDADES', musicas:'🎵 MÚSICAS', fig:'🖼️ FIGURINHAS', jogos:'🎮 JOGOS E PONTOS', geral:'📌 COMANDOS GERAIS',
 admin:'🛡️ ADMINISTRAÇÃO', dono:'👑 DONO', resenha:'😂 RESENHA', premium:'💎 PREMIUM',
 downloads:'📥 DOWNLOADS', efeitos:'✨ EFEITOS', midias:'📷 MÍDIAS', rpg:'⚔️ RPG', menu:'📋 OUTROS MENUS'
}
const fig = new Set(['fig','sticker','s','figaudio','figfrase','togif','toimg','figu','figurinha','colecaofig','quote','frase'])
const musicas = new Set(['play','mp4','spotify','letra','shazam'])
const utilidades = new Set(['ping','cep','cotacao','clima','lembrete','traduzir','qrcode','pdf','zip','extrairpdf','lerqrcode','traduziraudio','resumiraudio','pesquisar','transcrever','resumo','noticias','dicionario','ddd','versao'])
const jogos = new Set(['apostarauravelha','velha','ranking','pontos','jogodavelha','addpontos','tirarpontos','corno','rankcorno','tribunal','missao','conquistas','adivinhepersonagem','desenho','adotarpet','meupet','alimentarpet','aguapet','banhopet','brincarpet'])
const ordem = Object.keys(labels)
const descriptions = {
  ping:'Mede o tempo de resposta, recorde, média e memória do bot.',
  play:'Pesquisa cinco vídeos por nome ou link. Use .play nome/mp3 ou nome/mp4; escolha pelo número.',
  mp4:'Pesquisa um vídeo por nome ou link e envia o arquivo MP4 quando permitido; escolha pelo número.',
  perfil:'Mostra pontos, aura, pontos de corno e atividade da pessoa. Ex.: .perfil @pessoa',
  regras:'Mostra as regras. Admins: .regras definir texto acrescenta; .regras editar texto substitui; .regras remover apaga todas.',
  pergunta:'Faz uma pergunta para iniciar conversa. Você também pode escrever a pergunta depois do comando.',
  desculpa:'Gera uma desculpa absurda para qualquer situação.',
  oraculo:'Responde perguntas com a sabedoria duvidosa do oráculo do caos.',
  tribunal:'Julga uma pessoa marcada por crimes completamente bobos. Ex.: .tribunal @pessoa',
  caos:'Sorteia um acontecimento absurdo para animar a conversa.',
  spotify:'Pesquisa até cinco faixas e envia o áudio via YouTube. Escolha com .spotify 1. Ex.: .spotify nome da música',
  limparmusicas:'Limpa pesquisas e arquivos locais de músicas.',
  "info": "Mostra informações do bot.",
  "provavel": "Sorteia uma porcentagem. Ex.: .provavel ganhar hoje",
  "enquete": "Cria enquete. Ex.: .enquete Pergunta | Sim | Não",
  "votarsugestao": "Publica uma ideia no grupo para votação. Ex.: .votarsugestao Adicionar um quiz de música",
  "colecaofig": "Salva figurinhas por tema. Responda a uma figurinha com .colecaofig salvar memes",
  "missao": "Mostra sua missão diária e a recompensa em estrelas.",
  "conquistas": "Mostra suas medalhas e estatísticas neste grupo.",
  "sticker": "Transforma foto, vídeo ou link público de vídeo em figurinha.",
  "fig": "Cria uma figurinha de mídia.",
  "figaudio": "Cria figurinha com som de um vídeo ou link: Instagram, Shorts, Facebook, TikTok, X, Reddit e Vimeo.",
  "figfrase": "Transforma texto marcado em figurinha quadrada. Ex.: .figfrase neon",
  "togif": "Converte figurinha em GIF.",
  "toimg": "Converte figurinha em imagem.",
  "frase": "Transforma mensagem marcada em imagem de citação.",
  "quote": "Cria imagem de citação.",
  "velha": "Desafia alguém ou joga uma casa de 1 a 9. Ex.: .velha @pessoa",
  "ranking": "Mostra a classificação dos jogadores.",
  "pontos": "Consulta saldo de pontos.",
  "add": "Adiciona membro ao grupo pelo número ou mensagem marcada.",
  "ban": "Remove membro do grupo.",
  "mute": "Bloqueia acesso aos comandos do bot. Ex.: .mute @pessoa 10m",
  "unmute": "Libera acesso ao bot.",
  "mutados": "Lista usuários bloqueados.",
  "promover": "Torna membro administrador.",
  "rebaixar": "Retira cargo de administrador.",
  "apagar": "Apaga a mensagem marcada, conforme permissões.",
  "marcar": "Marca membros do grupo.",
  "grupo": "Gerencia abertura e fechamento do grupo.",
  "bemvindo": "Configura mensagens de boas-vindas.",
  "modalert": "Ativa avisos aos administradores após infrações repetidas.",
  "addpontos": "Adiciona pontos. Ex.: .addpontos 100",
  "tirarpontos": "Retira pontos. Ex.: .tirarpontos 50",
  "limparfotos": "Remove fotos guardadas pelo bot.",
  "limparfigurinhas": "Remove figurinhas armazenadas na pasta de mídias.",
  "limparmidias": "Remove fotos e figurinhas armazenadas.",
  "limparpedidos": "Limpa pedidos pendentes de figurinha com áudio.",
  "agendar": "Programa envio de mensagem.",
  "botligar": "Reativa os comandos do bot.",
  "botdesligar": "Desativa os comandos para outros usuários.",
  "gerarlink": "Gera link de uma mídia.",
  "premium": "Gerencia acesso premium.",
  "resenha": "Ativa ou desativa modo resenha.",
  "setprefix": "Altera o prefixo do bot.",
  "setprefixgp": "Altera o prefixo do grupo.",
  "sair": "Faz o bot sair do grupo.",
  "getquoted": "Mostra informações da mensagem marcada.",
  "guardarfoto": "Guarda foto enviada por você.",
  "minhafoto": "Exibe sua foto guardada."
}
module.exports = {
 name:'menu', description:'Menu organizado por categorias',
 async execute(ctx) {
  const {prefix,reply,commandManager,isDono,isAdm} = ctx
  const grupos = new Map(ordem.map(k=>[k,[]]))
  for(const c of commandManager.ObterTodosComandos()){
   if((ctx.brand?.customization?.permissions?.[c.name]==='admins'&&!isAdm)||ctx.disabledCommands?.includes(c.name)||c.isAlias || c.name==='menu' || (typeof c.execute!=='function' && c.name!=='figaudio')) continue
   if(c.name==='ping'&&!isDono&&!ctx.canPing || c.category==='dono'&&!isDono || c.category==='admin'&&!isAdm) continue
   const cat = c.category==='cmds-aleatorios' ? (utilidades.has(c.name)?'utilidades':musicas.has(c.name)?'musicas':fig.has(c.name)?'fig':jogos.has(c.name)?'jogos':'geral') : c.category
   if(!grupos.has(cat)) grupos.set(cat,[])
   grupos.get(cat).push(c)
  }
  const aliases={musica:'musicas','música':'musicas','músicas':'musicas',figurinha:'fig',figurinhas:'fig',comandos:'geral',gerais:'geral',jogo:'jogos'}
  const arg=(ctx.args[0]||'').toLowerCase()
  const filtro=aliases[arg]||arg
  if(filtro&&!grupos.has(filtro)) return reply('Use '+prefix+'menu ou '+prefix+'menu figurinhas / geral / jogos / admin / dono / resenha')
  const sections=[]
  for(const [cat,commands] of grupos){
   if(!commands.length || filtro&&filtro!==cat) continue
   commands.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
   const lines=commands.flatMap(c=>{
    const desc=(descriptions[c.name]||c.description||'Comando do bot.').replace(/\.(?=[a-z]+\s)/g,prefix)
    const names=[...(Array.isArray(c.aliases)?c.aliases:[]),...(ctx.brand?.customization?.aliases||[]).filter(a=>a.target===c.name).map(a=>a.name)];const aliases=names.length?'\n│   Atalhos: '+names.map(a=>prefix+a).join(', '):''
    return ['│ *'+prefix+c.name+(c.name==='figfrase'?' [estilo]':'')+'*','│   '+desc+aliases,'│']
   })
   if(commands.some(c=>c.name==='figfrase')) lines.push('│   branco • preto • neon • gold','│   vidro • transparente • piscar','│   arcoiris • glitch • neon animado')
   sections.push('╭─ *'+(labels[cat]||cat.toUpperCase())+'*\n'+lines.join('\n')+'\n╰────────────')
  }
  await ctx.columbina.sendMessage(ctx.from,{
   image:ctx.brand?.image?Buffer.from(ctx.brand.image.split(',')[1],'base64'):mascoteMenu,
   caption:'*'+(ctx.brand?.name||'BOT PANELEIRO')+'*\n🟢 '+(ctx.brand?.description||'Online')+'  •  Prefixo: '+prefix
  },{quoted:ctx.info})
  const custom=ctx.brand?.customization||{};const own=(custom.custom||[]).filter(x=>!commandManager.ObterComando(x.name));if(!filtro&&own.length)sections.push('╭─ *COMANDOS PERSONALIZADOS*\n'+own.map(x=>'│ '+prefix+x.name).join('\n')+'\n╰────────────');return reply([custom.menuTitle||'📂 '+prefix+'menu figurinhas | musicas | utilidades | geral | jogos',...sections,custom.menuFooter,custom.signature,'Base Hiyuki • MisheruModz'].filter(Boolean).join('\n\n'))
 }
}
