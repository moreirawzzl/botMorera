const {members,match,quotedMentions,tag}=require('../../arquivos/js/resenhaMembros')
const scores=require('../../arquivos/js/rankingCorno')

module.exports={
 name:'tirarpontocorno',
 aliases:['tirarcorno','tirarpontoscorno','removercorno'],
 description:'Retira pontos de corno (administradores). Ex.: .tirarcorno @pessoa 10 ou .tirarcorno 10 (você).',
 async execute(c){
  if(!c.isGroup)return c.reply('Use este comando dentro do grupo.')
  if(!c.isAdm&&!c.isDono)return c.reply('Somente administradores do grupo ou donos do bot podem retirar pontos de corno.')
  const args=(c.args||[]).filter(Boolean),usage='Use '+c.prefix+'tirarcorno @pessoa 10 ou '+c.prefix+'tirarcorno 10 (você).'
  const numbers=args.filter(a=>/^\d+$/.test(a))
  if(numbers.length!==1)return c.reply(usage)
  const amount=Number(numbers[0])
  if(!Number.isSafeInteger(amount)||amount<1)return c.reply('Informe uma quantidade inteira positiva de pontos.')
  const marked=await quotedMentions(c)
  if(marked.length>1)return c.reply('Marque apenas uma pessoa por vez.')
  let target
  if(marked.length===1)target=marked[0]
  else if(args.length===1||args.length===2&&args.some(a=>/^@?eu$/i.test(a)))target=c.sender
  else return c.reply(usage)
  const rows=await members(c),person=await match(c,rows,target)
  if(!person)return c.reply('Marque um participante atual deste grupo.')
  const r=scores.remove(c.from,person.id,amount)
  if(r.error)return c.reply(r.error)
  const fmt=n=>n.toLocaleString('pt-BR')
  const msg=r.amount
   ?'🐂 '+tag(person.id)+' perdeu *'+fmt(r.amount)+'* ponto'+(r.amount===1?'':'s')+' de corno.\nTotal atual: *'+fmt(r.score)+'*.'
   :'🐂 '+tag(person.id)+' já está com *0 pontos de corno*.'
  return c.columbina.sendMessage(c.from,{text:msg,mentions:[person.id]},{quoted:c.info})
 }
}
