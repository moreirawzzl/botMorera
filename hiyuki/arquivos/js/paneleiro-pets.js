const state=require('./paneleiro-novidades-state')
const H=3600000
const FOOD=48*H,WATER=24*H,BATH=72*H
const species={cachorro:'🐶',gato:'🐱',coelho:'🐰',hamster:'🐹',panda:'🐼',raposa:'🦊',tartaruga:'🐢',pato:'🦆'}
const clamp=n=>Math.max(0,Math.min(100,Math.round(n)))
function adopt(type,name,now){return {type,name,born:now,food:now,water:now,bath:now,play:0,affection:0,deadAt:null}}
function update(p,now=Date.now()){
 if(p.deadAt===null){const deadline=Math.min(p.food+FOOD,p.water+WATER);if(now>=deadline)p.deadAt=deadline}
 const at=p.deadAt??now,remaining=(last,limit)=>clamp(100*(1-Math.max(0,at-last)/limit))
 const food=remaining(p.food,FOOD),water=remaining(p.water,WATER),hygiene=remaining(p.bath,BATH)
 return {food,water,hygiene,health:p.deadAt!==null?0:Math.min(food,water),deadline:Math.min(p.food+FOOD,p.water+WATER)}
}
function care(p,action,now=Date.now()){
 const stats=update(p,now)
 if(p.deadAt!==null)return {error:'Seu pet morreu. Adote outro quando estiver pronto.',changed:true}
 const fields={feed:'food',drink:'water',bath:'bath',play:'play'},field=fields[action]
 if(!field)return {error:'Ação inválida.'}
 if(p[field]&&now-p[field]<H)return {error:'Espere 1 hora entre cuidados do mesmo tipo.'}
 p[field]=now;if(action==='play')p.affection=Math.min(100,p.affection+10)
 return {ok:true,stats:update(p,now)}
}
function duration(ms){const h=Math.max(0,Math.ceil(ms/60000));return Math.floor(h/60)+'h '+h%60+'min'}
const bar=n=>'🟩'.repeat(Math.ceil(n/20))+'⬛'.repeat(5-Math.ceil(n/20))+' '+n+'%'
function display(p,now,prefix){
 const s=update(p,now)
 if(p.deadAt!==null)return '🪦 *'+p.name+'* '+species[p.type]+'\nSeu pet faleceu por falta de comida ou água.\nUse '+prefix+'adotarpet para começar de novo.'
 return species[p.type]+' *'+p.name+' — '+p.type+'*\n\n🍖 Comida '+bar(s.food)+'\n💧 Água '+bar(s.water)+'\n🧼 Higiene '+bar(s.hygiene)+'\n❤️ Saúde '+bar(s.health)+'\n💜 Carinho '+p.affection+'%\n⏳ Prazo para cuidar: '+duration(s.deadline-now)+'\n\n'+prefix+'alimentarpet • '+prefix+'aguapet • '+prefix+'banhopet • '+prefix+'brincarpet'
}
async function execute(c,action){
 if(!c.isGroup)return c.reply('Use os comandos de pet dentro do grupo.')
 const q=String(c.q||'').trim(),now=Date.now()
 if(action==='adopt'&&!q)return c.reply('🐾 *ADOÇÃO DE PET*\n'+Object.entries(species).map(([k,v])=>v+' '+k).join(' • ')+'\n\n'+c.prefix+'adotarpet gato Luna\nComida: 48h | Água: 24h. Se faltar, ele morre mesmo com o bot desligado. Um pet por pessoa neste grupo.')
 const id=await state.player(c);if(!id)return c.reply('Não consegui identificar seu jogador.')
 const data=state.read(),g=state.group(data,c.from),pets=g.pets
 let p=pets[id]
 if(p)update(p,now)
 if(action==='adopt'){
  if(p&&p.deadAt===null){state.save(data);return c.reply('Você já adotou um pet! Use '+c.prefix+'meupet.')}
  const [raw,...rest]=q.split(/\s+/),type=state.norm(raw),name=rest.join(' ')
  if(!Object.hasOwn(species,type)||!name||[...name].length>24||! /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name))return c.reply('Use '+c.prefix+'adotarpet gato Luna (nome de 1 a 24 caracteres).')
  p=pets[id]=adopt(type,name,now);state.save(data);return c.reply('🎉 Pet adotado!\n\n'+display(p,now,c.prefix))
 }
 if(!p)return c.reply('Você não tem um pet. Use '+c.prefix+'adotarpet.')
 if(action==='view'){state.save(data);return c.reply(display(p,now,c.prefix))}
 const r=care(p,action,now);state.save(data)
 return c.reply(r.error||'✅ Cuidado realizado!\n\n'+display(p,now,c.prefix))
}
module.exports={execute,adopt,update,care,display,FOOD,WATER,BATH}
