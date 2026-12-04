const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const stop = new Set('a ao as o os e de da das do dos em na no pra para com um uma que qual como posso quero saber fazer usar funciona comando meu minha voce tem me eu ele isso essa esse'.split(' '));
const tokens = text => normalize(text).split(/[^a-z0-9_-]+/).filter(t => t && !stop.has(t));

const guides = {
  figaudio: 'Para fazer figurinha com som, responda a um vídeo com {p}figaudio ou escreva {p}figaudio na legenda do vídeo.',
  sticker: 'Para criar uma figurinha, envie ou marque uma foto ou um vídeo comum com {p}sticker. O vídeo pode ter até 13 segundos.',
  velha: 'Jogue contra alguém com {p}velha @jogador. A pessoa aceita com {p}velha aceitar. Contra o bot, use {p}velha facil, dificil, impossivel ou master. Escolha uma casa de 1 a 9, por exemplo {p}velha 5.',
  ia: 'Um administrador ativa a conversa no grupo com {p}ia on. Envie {p}ia e a pergunta. Responda à última mensagem da IA para continuar com o contexto recente. Use {p}ia status para consultar, {p}ia limpar para apagar o histórico e {p}ia off para desligar.',
  moeda: 'Para mudar o nome da moeda virtual, use {p}moeda moedas (troque moedas pelo nome desejado). {p}moeda consulta o nome; {p}moeda reset volta para Aura. A alteração é de administrador e preserva os saldos.',
  antilink: 'Use {p}antilink on para ativar ou {p}antilink off para desativar; é comando de administrador.',
  antiflood: 'Use {p}antiflood on para ativar ou {p}antiflood off para desativar; é comando de administrador.',
  calar: 'Marque um membro com {p}calar @pessoa para apagar as novas mensagens dele no grupo.',
  bemvindo: 'Use {p}bemvindo on/off para ativar ou desativar entradas e saídas. Use {p}bemvindo legenda seu texto para editar as boas-vindas e {p}bemvindo test para testar.',
  addaura: 'Use {p}addaura eu 500 ou {p}addaura @pessoa 500. É restrito ao dono ou responsável autorizado.',
  tiraraura: 'Use {p}tiraraura 500 para tirar de você ou {p}tiraraura @pessoa 500 para retirar de outra pessoa. É restrito ao dono ou responsável autorizado.',
  menu: 'Envie {p}menu no grupo para consultar a lista de comandos.'
};

export function botKnowledge(question, commands, prefix, previous = '') {
  const words = new Set(tokens(question));
  const prior = new Set(tokens(previous));
  const ranked = [];
  for (const cmd of commands) {
    const names = [cmd.name, ...(cmd.aliases || [])].map(normalize);
    const guide = guides[cmd.name] || '';
    const terms = new Set(tokens([cmd.description, cmd.category, guide].join(' ')));
    const score = names.some(n => words.has(n)) ? 100 : [...words].reduce((s,w) => s + Number(terms.has(w)), 0);
    const followup = names.some(n => prior.has(n)) ? 1 : 0;
    if (score || followup) ranked.push({cmd, guide, score: score * 2 + followup});
  }
  ranked.sort((a,b) => b.score - a.score);
  const entries = ranked.slice(0,3).map(({cmd,guide}) =>
    prefix + cmd.name + ' — ' + (guide || String(cmd.description || cmd.category)).replaceAll('{p}',prefix).slice(0,320));
  return ['Você é o BOT Paneleiro do WhatsApp. O prefixo deste grupo é '+prefix+'. Para ver os comandos, indique '+prefix+'menu. Use somente comandos confirmados abaixo para dar exemplos. Se faltar informação, indique o menu. Nunca afirme que executou uma ação pelo chat.', ...entries].join('\n');
}


// Resolve help from the *available* registry before the general chat model.
const normalized=text=>normalize(String(text||'')).replace(/[^a-z0-9_-]+/g,' ').trim();
const namesOf=cmd=>[cmd.name,...(cmd.aliases||[])].filter(Boolean).map(normalize);
const askingHelp=q=>/\b(?:como|qual comando|que comando|pra que serve|para que serve|me lembra|qual o comando|qual e o comando)\b/.test(q);
export function groupCurrencyHelp(text){
 const q=normalized(text);
 const group=/\b(?:grupo|gruo|gupo|grpo|gruop|grup|bot|jogo|jogos|virtual|aura|pontos)\b/.test(q);
 const currency=/\b(?:moeda|moedas|aura|nomemoeda|setmoeda)\b/.test(q);
 const change=/\b(?:mudo|mudar|mud[ae]|troco|trocar|altera[r]?|altero|renomear|renomeio|configur[ao]r?|nome|personalizar|reset|voltar)\b/.test(q);
 return currency&&(group||/\b(?:nomemoeda|setmoeda)\b/.test(q)||/\b(?:mudar|mudo|renomear|trocar|alterar) (?:o nome d[ae] )?(?:a )?moeda\b/.test(q))&&(change||askingHelp(q)||/\b(?:qual|consulta|consultar|ver|quanto)\b/.test(q));
}
export function directCommandHelp(question,commands,prefix){
 const q=normalized(question),available=(Array.isArray(commands)?commands:[]).filter(c=>c&&typeof c.name==='string');
 if(groupCurrencyHelp(question)){
  const command=available.find(c=>namesOf(c).includes('moeda'));
  if(!command)return 'A moeda virtual é configurada por um administrador. Esse comando não está disponível para você neste grupo; peça a um admin para conferir no menu.';
  return guides.moeda.replaceAll('{p}',prefix);
 }
 // Only answer ordinary how-to questions; do not execute the command or claim success.
 if(!askingHelp(q))return null;
 const terms=q.split(' ');
 const explicit=available.filter(c=>namesOf(c).some(n=>terms.includes(n)));
 if(explicit.length===1){
  const cmd=explicit[0],guide=guides[cmd.name];
  const clear=question.includes(prefix+cmd.name)||/\b(?:usar|uso|usa|utilizar|utilizo|comando|ativar|ativo|ativa|desativar|desativo|desativa|jogar|jogo|mudar|mudo|muda|configurar|configuro|funciona|faco|faz|serve)\b/.test(q);
  if(!clear)return null;
  if(guide)return guide.replaceAll('{p}',prefix);
  if(cmd.description)return prefix+cmd.name+' — '+String(cmd.description).replace(/(^|\s)\.([a-z][a-z0-9_-]*)/gi,'$1'+prefix+'$2')+'.';
 }
 // For natural wording, only use a unique, strongly matched description when the user
 // explicitly asks for a command. Short general questions are left to the chat model.
 if(!/\b(?:qual|que|como) (?:e o |o )?comando\b/.test(q))return null;
 const words=new Set(tokens(q));
 const ranks=available.map(cmd=>({cmd,score:[...words].filter(w=>tokens(cmd.description||'').includes(w)).length})).sort((a,b)=>b.score-a.score);
 if(ranks[0]?.score>=2&&ranks[0].score>(ranks[1]?.score||0)){
  const c=ranks[0].cmd,guide=guides[c.name];
  return guide?guide.replaceAll('{p}',prefix):prefix+c.name+' — '+String(c.description).replace(/(^|\s)\.([a-z][a-z0-9_-]*)/gi,'$1'+prefix+'$2');
 }
 return 'Não achei um comando específico para isso. Use '+prefix+'menu pra ver os comandos disponíveis.';
}
