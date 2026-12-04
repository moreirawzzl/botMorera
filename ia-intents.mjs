// Small supervised classifier for choosing a tool. Examples label requests, never answers.
const examples={
 clima:'previsão do tempo|vai chover hoje|como tá o clima aí|levo guarda-chuva|quantos graus está fazendo|temperatura máxima e mínima|chance de chuva amanhã|como fica o tempo em minha cidade|vai esfriar à noite|preciso de casaco com esse frio|qual temperatura agora|previsão de chuva|calor hoje na cidade',
 cotacao:'cotação do dólar|quanto vale um euro em reais|preço da libra hoje|câmbio do dólar agora|converte USD pra BRL|valor do iene|cotação moeda estrangeira',
 fipe:'tabela fipe da moto|consulta código fipe|preço médio do carro na fipe|valor fipe desse veículo|consulta a tabela de veículos',
 cep:'pesquisa esse cep|qual endereço desse código postal|busca logradouro pelo cep|consulta cep do endereço|de onde é o cep',
 ddd:'de onde é o ddd|qual cidade usa esse ddd|consulta o prefixo telefônico|cidades com ddd|qual estado desse ddd',
 play:'toca essa música|bota esse som pra tocar|quero ouvir uma faixa|manda áudio da música|procura música no youtube|coloca a música na roda|baixa essa canção',
 spotify:'procura no spotify|música pelo spotify|toca o link do spotify|artista no spotify|quero ouvir pelo spotify',
 dicionario:'significado dessa palavra|o que significa o termo|definição no dicionário|define a palavra|qual sentido dessa expressão',
 wiki:'pesquise na wikipédia|verbete da enciclopédia|artigo na wikipedia|quero fonte enciclopédica|procura na wiki',
 responder:'como foi seu dia|qual seu nome|tô nervoso com a prova|me ajuda a estudar história|não entendi a piada|tô sem ideia pro jantar|o clima ficou pesado entre nós|a letra dessa música me lembra dela|como funciona a previsão do tempo|por que o dólar sobe|conte uma história|só queria conversar|obrigado pela ajuda|o que você acha|tava pensando no que você falou|me explica como funciona|fiquei sem graça|tô com saudade|me ensina frações|me dá um conselho'
}
const labels=Object.keys(examples)
function words(text){
 return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/\bhj\b/g,'hoje').match(/[a-z]+/g)||[]
}
const stop=new Set('a o e de do da em na no para pra por pelo pela sobre um uma esse essa desse dessa que qual se com quero pode me ai ta bot panela aqui favor ajuda hj hoje seu minha como'.split(' '))
function features(text){
 const tokens=words(text).filter(word=>!stop.has(word))
 return [...new Set([...tokens,...tokens.slice(1).map((word,i)=>tokens[i]+' '+word)])]
}
// Fit a deterministic multinomial logistic regression once at startup.
const weights=new Map()
const training=labels.flatMap((name,index)=>examples[name].split('|').map(text=>({index,features:features(text)})))
const counts=new Map()
for(const row of training)for(const key of row.features){
 if(!counts.has(key))counts.set(key,new Uint16Array(labels.length))
 counts.get(key)[row.index]++
}
for(let epoch=0;epoch<55;epoch++){
 for(const row of training){
  const vectors=row.features.map(key=>{
   if(!weights.has(key))weights.set(key,new Float64Array(labels.length))
   return weights.get(key)
  })
  const scores=labels.map((_,j)=>vectors.reduce((n,v)=>n+v[j],0))
  const probs=scores.map(n=>Math.exp(n-Math.max(...scores)))
  const total=probs.reduce((a,b)=>a+b,0)
  for(const v of vectors)for(let j=0;j<labels.length;j++)v[j]+=0.09*((j===row.index?1:0)-probs[j]/total)
 }
}
export function predictIntent(text){
 const keys=features(text), scores=labels.map((label,j)=>({label,score:keys.reduce((n,key)=>n+(weights.get(key)?.[j]||0)*(1+Math.log1p(counts.get(key)?.[j]||0)),0)})).sort((a,b)=>b.score-a.score)
 const [best,second]=scores
 return best.score>=1.3&&best.score-second.score>=0.85?best.label:null
}
export function selectActions(text,actions){
 const label=predictIntent(text)
 if(label==='responder')return []
 if(label && actions.some(a=>a.name===label))return actions.filter(a=>a.name===label)
 const tokens=new Set(features(text))
 const matches=actions.filter(a=>features(a.name+' '+(a.description||'')).some(k=>k.length>=4 && tokens.has(k)))
 return matches
}

// Parse arguments for the weather provider only after classifying a weather request.
export function weatherQuery(question,turns,intent){
 const previous=turns.findLast(t=>t.role==='assistant')?.content.match(/^clima (.+?) — /u)?.[1]
 const normalized=words(question).join(' ')
 const follow=previous && /^(?:e |pra |para )?(?:hoje|amanha|agora)(?: entao)?$/.test(normalized)
 if(intent!=='clima' && !follow)return null
 if(/\b(?:ontem|semana|mes|domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.test(normalized)||normalized.includes('depois de amanha'))return null
 const match=question.trim().match(/\b(?:em|pra|para)\s+([\p{L}][\p{L} .'-]{1,80})[?!.]*$/iu)
 const city=match?.[1].replace(/(?:\s+(?:hj|hoje|amanhã|amanha|agora|por favor|pfv))+[?!. ]*$/iu,'').replace(/[.!? ]+$/,'').trim()||previous?.split('|').at(-1).trim()
 if(!city || /^(?:mim|saber|hoje|amanhã|agora)$/i.test(city))return null
 const period=normalized.includes('amanha')?'amanhã':normalized.includes('hoje')?'hoje':''
 return period?period+' | '+city:city
}
