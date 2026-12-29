// Every accepted live command gets one persistent, thematic acknowledgement.
// Plugin-specific reactions can refine it. Never remove the acknowledgement at completion.
const groups=[
 ['🎵','play youtube mp4 spotify shazam identificarmusica letra tomp3 musica limparmusicas'],
 ['🎨','figaudio fig sticker s figurinha figu figfrase frase quote toimg togif roubar brat emojimix autosticker auto-sticker stickerauto gartic desenho'],
 ['🐂','corno rankcorno addpontocorno addcorno tirarpontocorno tirarcorno tirarpontoscorno removercorno'],
 ['🐾','adotarpet meupet alimentarpet aguapet daraguapet beberpet banhopet brincarpet'],
 ['🧠','akinator adivinhepersonagem quiz termo anagrama forca charada enigma adivinhe'],
 ['🎮','velha jogodavelha blackjack truco detetive uno stop memoria cacapalavras bandeira jogar investigar pista interrogar acusar comprar dobrar separar parar aceitar cancelar correr aumentar pedir desistir'],
 ['💰','aura addaura doaraura tiraraura removeraura retiraraura daily roubaura roubaraura rankaura rankgrupos distribuiaraura distribuirAura pontos ranking saldo banco moeda'],
 ['🛡️','ban kick expulsar mute unmute mutados calar descalar antilink antiflood promover rebaixar hidetag marcarsilencioso marcar tagall todos grupo bemvindo regras advertir botsair sair modalert'],
 ['🌦️','clima tempo temperatura'],
 ['📦','rastreio rastrear encomenda'],
 ['🔧','push reiniciar dependencias ping saude statusbot health versao limpar limparmidias'],
 ['📋','menu ajuda comandos info perfil chamada chamadaadd chamadadel'],
 ['💬','ia feedback sugestao atendimento suporte abracar beijar cutucar'],
 ['🔎','pesquisar wiki cep ddd fipe cotacao onibus traduZir traduzir dicionario noticias'],
 ['🛒','hack confirmar'],
 ['📥','tt tiktok instagram ig download']
]
const emojiMap=new Map(groups.flatMap(([emoji,names])=>names.toLowerCase().split(' ').map(name=>[name,emoji])))
export const reactionFor=command=>emojiMap.get(String(command||'').toLowerCase())||'🤖'
const queues=new WeakMap()
export function sendCommandReaction(sock,key,text){
 if(!sock||!key?.remoteJid||!key.id||!text)return Promise.resolve()
 let queue=queues.get(sock);if(!queue){queue=new Map();queues.set(sock,queue)}
 const id=key.remoteJid+'/'+key.id
 const previous=queue.get(id)||Promise.resolve()
 const pending=previous.then(()=>sock.sendMessage(key.remoteJid,{react:{text,key}})).catch(()=>{})
 queue.set(id,pending)
 void pending.then(()=>{if(queue.get(id)===pending)queue.delete(id)})
 return pending
}
export function startCommandReaction(sock,message,command){
 if(!command)return ()=>Promise.resolve()
 const first=sendCommandReaction(sock,message.key,reactionFor(command))
 let finished=false
 return (failed=false)=>{
  if(finished)return first
  finished=true
  // This is an acknowledgement, not a success marker. Keep the original reaction.
  return failed===true?sendCommandReaction(sock,message.key,'❌'):first
 }
}

