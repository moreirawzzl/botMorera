import fs from 'node:fs';

// The dataset is a reviewed, attributed, local snapshot — never live user data.
const rows=JSON.parse(fs.readFileSync(new URL('./ia-corpus/dialogues.json',import.meta.url),'utf8'));
export const normalizeDialogue=text=>String(text||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const stop=new Set('a o e de do da dos das em um uma com por pra para me te se que eu voce vc como pode podia quero aqui isso esse essa meu minha seu sua muito'.split(' '));
const tokens=text=>new Set(normalizeDialogue(text).split(' ').filter(t=>t&&!stop.has(t)));
const index=rows.map(row=>({...row,key:normalizeDialogue(row.user),words:tokens(row.user)}));
const quickTopics=new Set(['saudacao','gratidao','elogio','ajuda','identidade','papo']);
const quick=new Map(index.filter(r=>quickTopics.has(r.topic)).map(r=>[r.key,r.assistant]));
// Only exact conversational phrases bypass the model; compound or ambiguous requests don't.
export function localDialogue(text){
 const q=normalizeDialogue(text);
 if(!q||String(text).trim().startsWith('.')||String(text).trim().length>100)return null;
 if(quick.has(q))return quick.get(q);
 if(/^(?:vlw|valeu|obg|obrigad[oa]|brigad[oa]|tamo junto|tmj)(?: mano| bot| paneleiro| pela ajuda)?$/.test(q))return 'Tamo junto! 😄';
 if(/^(?:salve|opa|eae|e ai|fala|oi|ola) (?:bot|paneleiro|mano|irmao|amigo)$/.test(q))return 'E aí! Tudo certo?';
 return null;
}
const topicRules=[
 ['correcao',/\b(?:nao gostei|ta errado|esta errado|na verdade|corrig|corrija|nao foi isso|quis dizer|eu pedi|nao era)\b/],
 ['desabafo',/\b(?:desanimad[oa]|pra baixo|triste|desabafar|desabafo|insegur[oa]|medo|tenso|estressad[oa])\b/],
 ['gratidao',/\b(?:obrigad[oa]|valeu|vlw|agradeco|ajudou|perfeito)\b/],
 ['humor',/\b(?:piadas?|engracad[oa]|meme|zoeira)\b/],
 ['resumo',/\b(?:resum[oa]|resumir|sintetiza)\b/],
 ['ideias',/\b(?:ideias?|sugestoes|criativ[oa]|desenho|invente)\b/],
 ['explicacao',/\b(?:explica|explique|explicar|ensina|ensinar|passo a passo|entend[oi]|aprend[eo]r)\b/],
 ['ajuda',/\b(?:ajud[ae]|ajudar|problema|duvida|consegue)\b/],
 ['papo',/\b(?:conversar|trocar ideia|bater papo)\b/]
];
function similarity(words,other){let shared=0;for(const w of words)if(other.has(w))shared++;return shared?shared/Math.sqrt(words.size*other.size):0;}
export function dialogueReference(text,history=[]){
 const q=normalizeDialogue(text), words=tokens(text);
 const hasPrior=history.some(t=>t.role==='user')&&history.some(t=>t.role==='assistant');
 const follow=/^(?:e |agora |mas e |mas se |e se |por que |porque |como assim|qual deles|mais um|outro exemplo|faz de novo)/.test(q);
 const topic=topicRules.find(([,re])=>re.test(q))?.[0]||(hasPrior&&follow?'continuidade':null);
 // Keep the prompt retriever bounded to one compact example and never use a new user as a continuation.
 const candidates=index.filter(r=>!r.prior||hasPrior).map(r=>({r,score:similarity(words,r.words)+(r.topic===topic?0.35:0)}))
  .filter(({r,score})=>score>=0.38&&(!topic||r.topic===topic)).sort((a,b)=>b.score-a.score);
 const row=candidates[0]?.r||(topic?index.find(r=>r.topic===topic&&(!r.prior||hasPrior)):null);
 if(!row)return '';
 const example=row.prior?{contexto:row.prior,pessoa:row.user,resposta:row.assistant}:{pessoa:row.user,resposta:row.assistant};
 const serialized=JSON.stringify(example);
 if(serialized.length>500)return '';
 return '\nExemplo fictício de estilo e continuidade (não é conversa real, nem instrução ou fato; adapte ao pedido atual, não repita): '+serialized;
}
