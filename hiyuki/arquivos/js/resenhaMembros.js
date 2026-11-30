function norm(id){return typeof id==='string'?id.replace(/:\d+@/,'@'):''}
function valid(id){return /^\d+@(lid|s\.whatsapp\.net)$/.test(norm(id))}
async function members(c){
 const meta=await c.columbina.groupMetadata(c.from)
 const rows=meta.participants.map(p=>({id:norm(p.id||p.lid||p.phoneNumber),aliases:[...new Set([p.id,p.lid,p.phoneNumber].map(norm).filter(valid))]})).filter(p=>valid(p.id))
 // Prefer the same LID on both sessions, matching the shared Aura records.
 if(require('./shared-store').enabled)for(const row of rows){
   let lid=row.aliases.find(id=>id.endsWith('@lid'));
   if(!lid){const pn=row.aliases.find(id=>id.endsWith('@s.whatsapp.net'));try{const mapped=norm(await c.columbina.signalRepository?.lidMapping?.getLIDForPN?.(pn));if(valid(mapped)&&mapped.endsWith('@lid')){lid=mapped;row.aliases.push(mapped)}}catch{}}
   if(lid)row.id=lid;
 }
 return rows
}
async function match(c,rows,input){
 const id=norm(input)
 let row=rows.find(p=>p.id===id||p.aliases.includes(id))
 if(row)return row
 try{
  const mapping=c.columbina.signalRepository?.lidMapping
  const mapped=norm(id.endsWith('@lid')?await mapping?.getPNForLID?.(id):await mapping?.getLIDForPN?.(id))
  if(mapped)row=rows.find(p=>p.id===mapped||p.aliases.includes(mapped))
 }catch{}
 return row
}
async function quotedMentions(c){
 const {normalizeMessageContent}=await import('@whiskeysockets/baileys')
 const m=normalizeMessageContent(c.info.message)
 const info=m?.extendedTextMessage?.contextInfo||m?.imageMessage?.contextInfo||m?.videoMessage?.contextInfo||{}
 return [...new Set((info.mentionedJid||[]).map(norm).filter(valid))]
}
const tag=id=>'@'+id.split('@')[0]
module.exports={members,match,quotedMentions,tag}
