const shared=require('./shared-store')
const {wrap}=require('./moedaGrupo')
const {chooseMove}=require('./velhaIA')
const fs = require('node:fs')
const aura = require('./auraJogo')
const {members,match,quotedMentions} = require('./resenhaMembros')
const path = require('node:path')
const arquivo = path.join(__dirname, '../../database/jogo-da-velha.json')
const linhas = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
const nomes = id => '@' + id.split('@')[0]
const normalizar = id => id?.replace(/:\d+(?=@)/, '')

async function identidades(ctx) {
  const { key } = ctx.info
  const sock = ctx.columbina
  const origem = key.fromMe ? [sock.user.id, sock.user.lid] : [key.participant, key.participantAlt]
  const ids = new Set([ctx.sender, ...origem].filter(Boolean).map(normalizar))
  if (ctx.isGroup && ![...ids].some(id => id.endsWith('@lid'))) {
    const pn = [...ids].find(id => id.endsWith('@s.whatsapp.net'))
    if (pn) {
      const lid = await sock.signalRepository?.lidMapping?.getLIDForPN(pn)
      if (lid) ids.add(normalizar(lid))
    }
  }
  return ids
}
function tabuleiro(jogo) {
  const casas = jogo.casas.map((v,i) => v === 'X' ? String.fromCodePoint(10060) : v === 'O' ? String.fromCodePoint(11093) : (jogo.ia?String(i+1)+'️⃣':String.fromCodePoint(11036)))
  return [0,3,6].map(i => casas.slice(i,i+3).join(' ')).join('\n')
}
async function executar(ctx, acao, destino = arquivo) {
  ctx=wrap(ctx)
  const {from, prefix, args, info, columbina, reply} = ctx
  let sender = normalizar(ctx.sender)
  const aposta = acao === 'apostarauravelha'
  if (aposta) acao = 'velha'
  const op = (args[0] || '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  let alvo = normalizar(info.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0])
  if (!alvo && ['addpontos','tirarpontos','pontos'].includes(acao)) alvo = normalizar(info.message?.extendedTextMessage?.contextInfo?.participant)
  if (acao === 'velha' && (op === 'aceitar' || op === 'cancelar' || /^[1-9]$/.test(op))) alvo = undefined
  let apostaDados
  if(aposta){
    if(!ctx.isGroup)return reply('Faça o desafio em um grupo.')
    const marked=await quotedMentions(ctx),values=args.filter(x=>/^\d+$/.test(x))
    const amount=Number(values[0])
    if(marked.length!==1||values.length!==1||!Number.isSafeInteger(amount)||amount<1||amount>1000000)return reply('Use '+prefix+'apostarauravelha 1000 @jogador (1 a 1.000.000 aura).')
    const rows=await members(ctx),a=await match(ctx,rows,ctx.sender),b=await match(ctx,rows,marked[0])
    if(!a||!b||a.id===b.id)return reply('Escolha outro membro do grupo.')
    apostaDados={ids:[a.id,b.id],amount}
    alvo=b.id
  }
  if (!aposta && alvo?.endsWith('@lid')) alvo = await columbina.signalRepository?.lidMapping?.getPNForLID(alvo) || alvo
  alvo = normalizar(alvo)
  const ids = acao === 'velha' ? await identidades(ctx) : new Set([sender])
  const ler = () => shared.read(destino,{jogos:{},pontos:{},feitos:{}},()=>fs.existsSync(destino) ? JSON.parse(fs.readFileSync(destino,'utf8')) : { jogos:{}, pontos:{}, feitos:{} })
  const anterior = acao === 'velha' && !alvo && ler().jogos[from]
  if (anterior && !anterior.jogadores.some(id => ids.has(normalizar(id))) && columbina.groupMetadata) {
    const grupo = await columbina.groupMetadata(from)
    for (const membro of grupo.participants) {
      const enderecos = [membro.id,membro.lid,membro.phoneNumber].filter(Boolean).map(normalizar)
      if (enderecos.some(id => ids.has(id))) enderecos.forEach(id => ids.add(id))
    }
    // O WhatsApp também pode ter atualizado o número de um contato antigo.
    for (const id of anterior.jogadores) {
      if ([...ids].some(alias => normalizar(id) === alias)) break
      if (!id.endsWith('@s.whatsapp.net') || !columbina.onWhatsApp) continue
      const [contato] = await columbina.onWhatsApp(id)
      if (contato?.exists && ids.has(normalizar(contato.jid))) { ids.add(normalizar(id)); break }
    }
  }
  const estado = ler()
  const jogo = estado.jogos[from]
  if (jogo) sender = jogo.jogadores.find(id => ids.has(normalizar(id))) || sender
  const chave = from + '/' + info.key.id
  const enviar = (text, mentions = []) => columbina.sendMessage(from,{text,mentions},{quoted:info})
  function salvar() {
    estado.feitos[chave] = true
    shared.save(destino,estado,()=>{fs.writeFileSync(destino+'.tmp',JSON.stringify(estado));fs.renameSync(destino+'.tmp',destino)})
  }
  if (acao === 'ranking') {
    const lista = Object.entries(estado.pontos).sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,10)
    if (!lista.length) return reply('O ranking ainda está vazio.')
    return enviar('🏆 Jogo da velha · Top 10\n'+lista.map(([id,p],i)=>(i+1)+'. '+nomes(id)+' — '+p+' pts').join('\n'), lista.map(([id])=>id))
  }
  if (acao === 'pontos') {
    alvo = alvo || sender
    return enviar(nomes(alvo)+' tem '+(estado.pontos[alvo] || 0)+' pontos.',[alvo])
  }
  if (estado.feitos[chave]) return
  if (acao === 'addpontos' || acao === 'tirarpontos') {
    if (!ctx.isDono) return reply('Só o dono pode alterar pontos.')
    const valor = args.filter(a=>!a.startsWith('@'))
    if (!alvo && args.length === 1) alvo = sender
    const n = Number(valor[0])
    if (!alvo || valor.length !== 1 || !/^\d+$/.test(valor[0]) || n < 1 || !Number.isSafeInteger(n) || (acao === 'addpontos' && !Number.isSafeInteger((estado.pontos[alvo] || 0)+n))) return reply('Use '+prefix+acao+' 10 para você ou '+prefix+acao+' @jogador 10 para outro jogador.')
    const antes = estado.pontos[alvo] || 0
    estado.pontos[alvo] = acao === 'tirarpontos' ? Math.max(0,antes-n) : antes+n
    salvar()
    return enviar(nomes(alvo)+(acao === 'tirarpontos' ? ' perdeu '+(antes-estado.pontos[alvo]) : ' recebeu '+n)+' pontos. Total: '+estado.pontos[alvo]+'.',[alvo])
  }
  // Solo games use an idempotent group reward, never a wager.
  const modos=['facil','dificil','impossivel','master']
  if(!aposta && acao==='velha' && !alvo && (modos.includes(op)||jogo?.ia)){
    if(jogo&&!jogo.ia)return reply('Já existe uma partida entre jogadores nesta conversa.')
    if(!jogo){
      const mode=op
      let rewardId=null
      if(ctx.isGroup){const member=await match(ctx,await members(ctx),ctx.sender);if(!member)return reply('Não consegui identificar seu jogador.');rewardId=member.id;}
      // Re-read after asynchronous identity lookup to prevent overwriting concurrent games.
      if(ler().jogos[from])return reply('Já existe uma partida nesta conversa.');
      Object.assign(estado,ler());
      const g={jogadores:[sender],casas:Array(9).fill(null),turno:0,aceito:true,ia:mode,rewardId,rewardKey:chave}
      const starters=estado.velhaIAStarters||(estado.velhaIAStarters={})
      const starterKey=from+'/'+sender
      const starter=starters[starterKey]||'X'
      starters[starterKey]=starter==='X'?'O':'X'
      if(starter==='O')g.casas[chooseMove(g.casas,mode)]='O'
      estado.jogos[from]=g;salvar()
      return reply('🎮 JOGO DA VELHA — '+mode.toUpperCase()+'\nVocê ❌ / Bot ⭕\nQuem começou: '+(starter==='X'?'Você':'Bot')+'\n\n'+tabuleiro(g)+'\nUse '+prefix+'velha 1 até 9. '+(ctx.isGroup?'Vitória: '+aura.soloRewards[mode].toLocaleString('pt-BR')+' '+aura.currency(from)+' (limites de recompensa aplicáveis).':'Treino privado sem recompensa.')+'')
    }
    if(!jogo.jogadores.includes(sender)&&!(op==='cancelar'&&ctx.isDono))return reply('Essa partida pertence a outro jogador.')
    if(op==='cancelar'){delete estado.jogos[from];salvar();return reply('Treino cancelado.')}
    if(!op)return reply(tabuleiro(jogo)+'\nSua vez! Modo '+jogo.ia)
    if(!/^[1-9]$/.test(op)||jogo.casas[Number(op)-1])return reply('Casa inválida ou ocupada.\n'+tabuleiro(jogo))
    jogo.casas[Number(op)-1]='X'
    let resultado
    if(linhas.some(l=>l.every(i=>jogo.casas[i]==='X')))resultado='🏆 Você ganhou!'
    else if(jogo.casas.every(Boolean))resultado='Empate!'
    else{
      jogo.casas[chooseMove(jogo.casas,jogo.ia)]='O'
      if(linhas.some(l=>l.every(i=>jogo.casas[i]==='O')))resultado='⭕ O bot ganhou!'
      else if(jogo.casas.every(Boolean))resultado='Empate!'
    }
    if(resultado&&linhas.some(l=>l.every(i=>jogo.casas[i]==='X'))&&ctx.isGroup&&jogo.rewardId&&jogo.rewardKey){const prize=aura.soloPrize(from,jogo.rewardId,jogo.rewardKey,jogo.ia);resultado+='\n'+(prize.error?prize.error:prize.limited?'Limite de recompensas atingido. Vitória registrada sem prêmio.':'🎁 +'+prize.amount.toLocaleString('pt-BR')+' '+aura.currency(from)+'\nSaldo: '+prize.score.toLocaleString('pt-BR')+' '+aura.currency(from));}
    if(resultado)delete estado.jogos[from]
    salvar();return reply(tabuleiro(jogo)+'\n'+(resultado||'Sua vez!'))
  }
  if (!op && !alvo) {
    if (jogo) return enviar(tabuleiro(jogo)+'\n'+(jogo.aceito?'Vez de '+nomes(jogo.jogadores[jogo.turno]):nomes(jogo.jogadores[1])+', envie '+prefix+'velha aceitar.'),jogo.jogadores)
    return reply('Desafie alguém com '+prefix+'velha @jogador. Vitória vale 3 pontos e empate vale 1 para cada.\nTreino contra o bot: '+prefix+'velha facil | dificil | impossivel | master')
  }
  if (aposta) {
    if(jogo)return reply('Já existe uma partida ou convite aqui. Use '+prefix+'velha para consultar.')
    const {ids:players,amount}=apostaDados
    if(aura.ranking(from,players).some(p=>p.score<amount))return reply('Os dois jogadores precisam ter pelo menos '+amount.toLocaleString('pt-BR')+' aura.')
    estado.jogos[from]={jogadores:players,casas:Array(9).fill(null),turno:0,aceito:false,aposta:{key:chave,amount}}
    salvar()
    return enviar('⚔️ *JOGO DA VELHA VALENDO AURA*\n\n'+nomes(players[0])+' desafiou '+nomes(players[1])+'!\nAposta: '+amount.toLocaleString('pt-BR')+' aura de cada jogador.\nPrêmio total: '+(amount*2).toLocaleString('pt-BR')+' aura.\n\n'+nomes(players[1])+', use '+prefix+'velha aceitar ou '+prefix+'velha cancelar.',players)
  }
  if (alvo) {
    if (!ctx.isGroup) return reply('Faça o desafio em um grupo.')
    if (ids.has(alvo) || [columbina.user.id,columbina.user.lid].map(normalizar).includes(alvo)) return reply('Escolha outro jogador.')
    if (jogo) return reply('Já existe uma partida ou convite aqui. Use '+prefix+'velha para consultar.')
    estado.jogos[from] = {jogadores:[sender,alvo],casas:Array(9).fill(null),turno:0,aceito:false}
    salvar()
    return enviar(nomes(alvo)+', '+nomes(sender)+' te desafiou! Use '+prefix+'velha aceitar ou '+prefix+'velha cancelar.',[alvo,sender])
  }
  if (!jogo) return reply('Comece com '+prefix+'velha @jogador.')
  const jogadores = jogo.jogadores
  if (!jogadores.includes(sender) && !(op === 'cancelar' && ctx.isDono)) return reply('Essa partida é de outros jogadores.')
  if (op === 'cancelar') {
    if(jogo.aposta){
      if(jogo.aceito&&!ctx.isDono)return reply('A aposta já começou. Apenas o dono pode cancelar e devolver os valores.')
      const r=aura.finishVelha(from,jogo.aposta.key,null)
      if(r.error)return reply(r.error)
    }
    delete estado.jogos[from]
    salvar()
    return reply(jogo.aposta?'Partida cancelada. Aura reservada devolvida.':'Partida cancelada sem pontos.')
  }
  if (!jogo.aceito) {
    if (op !== 'aceitar' || sender !== jogadores[1]) return reply('Aguardando o jogador desafiado enviar '+prefix+'velha aceitar.')
    if(jogo.aposta){
      const r=aura.reserveVelha(from,jogo.aposta.key,jogadores,jogo.aposta.amount)
      if(r.error)return reply(r.error)
    }
    jogo.aceito = true
    salvar()
    return enviar(tabuleiro(jogo)+'\n'+nomes(jogadores[0])+' joga com X. Escolha uma casa, por exemplo '+prefix+'velha 5.',jogadores)
  }
  if (!/^[1-9]$/.test(op)) return reply('Escolha uma casa de 1 a 9. Exemplo: '+prefix+'velha 5.')
  if (sender !== jogadores[jogo.turno]) return reply('Aguarde sua vez.')
  const casa = Number(op)-1
  if (jogo.casas[casa]) return reply('Essa casa já está ocupada.')
  const simbolo = ['X','O'][jogo.turno]
  jogo.casas[casa] = simbolo
  const venceu = linhas.some(l=>l.every(i=>jogo.casas[i]===simbolo))
  let resultado
  if (venceu || jogo.casas.every(Boolean)) {
    if(jogo.aposta){
      const r=aura.finishVelha(from,jogo.aposta.key,venceu?sender:null)
      if(r.error)return reply(r.error)
    }
    for (const id of jogadores) estado.pontos[id] = (estado.pontos[id] || 0)+(venceu ? (id===sender ? 3 : 0) : 1)
    resultado = venceu ? nomes(sender)+' venceu! +3 pontos.' : 'Empate! +1 ponto para cada.'
    if(jogo.aposta)resultado+='\n'+(venceu?'💰 Prêmio: '+(jogo.aposta.amount*2).toLocaleString('pt-BR')+' aura (lucro de '+jogo.aposta.amount.toLocaleString('pt-BR')+').':'💰 Apostas devolvidas integralmente.')
    delete estado.jogos[from]
  } else {
    jogo.turno = 1-jogo.turno
    resultado = 'Vez de '+nomes(jogadores[jogo.turno])+'.'
  }
  salvar()
  return enviar(tabuleiro(jogo)+'\n'+resultado,jogadores)
}
async function shortcutActive(c,action){const d=shared.read(arquivo,{jogos:{}},()=>fs.existsSync(arquivo)?JSON.parse(fs.readFileSync(arquivo,'utf8')):{jogos:{}});const g=d.jogos?.[c.from];if(!g)return false;const ids=await identidades(c);if(c.isGroup&&c.columbina.groupMetadata){const meta=await c.columbina.groupMetadata(c.from);for(const m of meta.participants){const a=[m.id,m.lid,m.phoneNumber].filter(Boolean).map(normalizar);if(a.some(id=>ids.has(id)))a.forEach(id=>ids.add(id));}}return action==='aceitar'?!g.aceito&&ids.has(normalizar(g.jogadores[1])):g.jogadores.some(id=>ids.has(normalizar(id)))&&(action==='cancelar'||g.aceito);}
module.exports = {shortcutActive, executar }
