const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const stop = new Set('a ao as o os e de da das do dos em na no pra para com um uma que qual como posso quero saber fazer usar funciona comando meu minha voce tem me eu ele isso essa esse'.split(' '));
const tokens = text => normalize(text).split(/[^a-z0-9_-]+/).filter(t => t && !stop.has(t));

const guides = {
  figaudio: 'Para fazer figurinha com som, responda a um vídeo com {p}figaudio ou escreva {p}figaudio na legenda do vídeo.',
  sticker: 'Para criar uma figurinha, envie ou marque uma foto ou um vídeo comum com {p}sticker. O vídeo pode ter até 13 segundos.',
  velha: 'Jogue contra alguém com {p}velha @jogador. A pessoa aceita com {p}velha aceitar. Contra o bot, use {p}velha facil, dificil, impossivel ou master. Escolha uma casa de 1 a 9, por exemplo {p}velha 5.',
  ia: 'Um administrador ativa a conversa no grupo com {p}ia on. Envie {p}ia e a pergunta. Responda à última mensagem da IA para continuar com o contexto recente. Use {p}ia status para consultar, {p}ia limpar para apagar o histórico e {p}ia off para desligar.',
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
