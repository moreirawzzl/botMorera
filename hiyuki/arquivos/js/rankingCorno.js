const shared=require('./shared-store')
const fs = require('node:fs')
const {randomInt}=require('node:crypto')
const path = require('node:path')
const file = path.resolve(__dirname, '../../database/ranking-corno.json')

function load() {return shared.read(file,{},()=>{
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Ranking corno:', error.message)
    return {}
  }
})}

function save(data) {return shared.save(file,data,()=>{
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file + '.tmp', JSON.stringify(data))
  fs.renameSync(file + '.tmp', file)
})}

function add(groupId, ids, amount = 1) {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return { error: 'Informe uma quantidade inteira positiva de pontos.' }
  }

  const data = load()
  const scores = data[groupId] || (data[groupId] = {})
  const updated = []

  for (const id of new Set(ids)) {
    const current = Number.isSafeInteger(scores[id]) && scores[id] > 0 ? scores[id] : 0
    const score = current + amount
    if (!Number.isSafeInteger(score)) return { error: 'O total de pontos ultrapassaria o limite permitido.' }
    scores[id] = score
    updated.push({ id, score: scores[id] })
  }

  if (updated.length) save(data)
  return updated
}

function ranking(groupId, ids) {
  const scores = load()[groupId] || {}
  return [...new Set(ids)].map(id => ({
    id,
    score: Number.isSafeInteger(scores[id]) && scores[id] > 0 ? scores[id] : 0
  })).filter(person => person.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}

const cooldown=5*60*1000
function applyDuel(data,groupId,attacker,target,now,draw){
  const valid=id=>typeof id==='string'&&/^\d+@(lid|s\.whatsapp\.net)$/.test(id)
  if(!valid(attacker)||!valid(target)||attacker===target)return {error:'Marque outro participante do grupo.'}
  const scores=data[groupId]||(data[groupId]={})
  const times=scores.__cornoCooldowns||(scores.__cornoCooldowns={})
  const previous=times[attacker]
  if(Number.isFinite(previous)&&previous+cooldown>now)return {error:'cooldown',next:previous+cooldown}
  const success=draw===0
  const recipient=success?target:attacker
  const count=id=>Number.isSafeInteger(scores[id])&&scores[id]>0?scores[id]:0
  if(!Number.isSafeInteger(count(recipient)+1))return {error:'Limite de pontos atingido.'}
  scores[recipient]=count(recipient)+1
  for(const [id,t] of Object.entries(times))if(!Number.isFinite(t)||t+cooldown<=now)delete times[id]
  times[attacker]=now
  return {success,recipient,attacker:count(attacker),target:count(target),next:now+cooldown}
}
function duel(groupId,attacker,target,now=Date.now()){
  const data=load(),result=applyDuel(data,groupId,attacker,target,now,randomInt(2))
  if(!result.error)save(data)
  return result
}
// Only alter a single member's score in this group. Preserve the duel cooldown.
function applyRemove(data,groupId,id,amount){
  if(!Number.isSafeInteger(amount)||amount<1)return {error:'Informe uma quantidade inteira positiva de pontos.'}
  if(typeof groupId!=='string'||!/^\d+(?:-\d+)?@g\.us$/.test(groupId)||typeof id!=='string'||!/^\d+@(lid|s\.whatsapp\.net)$/.test(id))return {error:'Participante ou grupo inválido.'}
  const scores=data[groupId]||{}
  const current=Number.isSafeInteger(scores[id])&&scores[id]>0?scores[id]:0
  const removed=Math.min(amount,current),score=current-removed
  if(removed>0)scores[id]=score
  return {id,amount:removed,score}
}
function remove(groupId,id,amount){
  const data=load(),result=applyRemove(data,groupId,id,amount)
  if(!result.error&&result.amount>0)save(data)
  return result
}
module.exports = { add, ranking, duel, applyDuel, remove, applyRemove }

