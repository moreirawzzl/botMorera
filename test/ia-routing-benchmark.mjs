// Run with node test/ia-routing-benchmark.mjs. Count unique held-out inputs and abstentions separately.
import assert from 'node:assert/strict'
import {predictIntent} from '../ia-intents.mjs'
const cases={
 clima:['qual o clima hj em #','preciso do guarda-chuva em #','previsão pra amanhã em #','tá fazendo quantos graus em #','vai chover por #'],
 cep:['confere o cep #','endereço do código postal #','qual rua corresponde ao cep #','cep # é de onde','logradouro pra esse cep #'],
 fipe:['vê o preço na fipe de #','fipe do veículo #','busca na tabela fipe #','quanto a fipe paga em #','checa o código fipe #'],
 ddd:['ddd # fica onde','qual região tem o ddd #','me diz de onde vem o prefixo telefônico #','onde usam o ddd #','de qual cidade é o ddd #'],
 cotacao:['cotação atual do #','qual câmbio do #','quanto vale # em reais','preço de # na casa de câmbio','converte # pra BRL'],
 play:['toca a música #','quero ouvir o som #','baixa a música #','bota a faixa # pra tocar','me manda áudio da canção #'],
 spotify:['acha # no spotify','procura # pelo spotify','cadê # no spotify','abre o spotify e busca #','tem # no spotify'],
 wiki:['procure # na wikipédia','tem verbete sobre #','quero o artigo da wiki de #','consulta a enciclopédia sobre #','confere # na wikipedia'],
 dicionario:['que significa a palavra #','me explica o termo # no dicionário','preciso da definição de #','define pra mim a palavra #','qual o significado de #'],
 responder:['tô com saudade de #','me dá um conselho sobre #','fiquei sem graça falando de #','o clima ficou pesado quando falei de #','me explica como funciona #']
}
const places=['Diadema','São Bernardo','Suzano','Santos','Osasco','Recife','Natal','Curitiba','Belém','Rio Branco']
const topics=['história','amizade','férias','futebol','música','café','chuva','cinema','jogos','viagem']
const money=['USD','EUR','GBP','CAD','JPY','dólar','euro','libra','peso','iene']
const prefixes=['','ei, ','rapidinho: ','por favor, ','se puder, ','ô Panela, ','uma dúvida: ','me ajuda aqui: ','fala, bot! ','seguinte, ']
const endings=['?',' aí pfv']
const seen=new Set()
let total=0,correct=0,abstained=0
for(const [label,templates] of Object.entries(cases)){
 let hits=0,unknown=0
 for(const template of templates)for(let i=0;i<10;i++)for(const prefix of prefixes)for(const ending of endings){
  const slot=label==='clima'?places[i]:label==='cep'?String(9910000+i).padStart(8,'0'):label==='fipe'?'81113'+i+'-1':label==='ddd'?String(11+i):label==='cotacao'?money[i]:topics[i]
  const text=prefix+template.replace('#',slot)+ending
  assert.ok(!seen.has(text));seen.add(text)
  const predicted=predictIntent(text)
  if(predicted===label)hits++
  if(!predicted)unknown++
  total++
 }
 console.log(label,{correct:hits,abstained:unknown,wrong:1000-hits-unknown})
 correct+=hits;abstained+=unknown
}
assert.equal(total,10000)
console.log({total,correct,abstained,wrong:total-correct-abstained})
