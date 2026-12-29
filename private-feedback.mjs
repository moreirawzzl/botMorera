import fs from 'node:fs'
import {GROUP_URL} from './sticker-brand.mjs'
import {idsFor} from './player-bridge.mjs'

const publicCommands = new Set(['feedback','sugestao','sugestão','sugerir','rastreio','rastrear','encomenda','vincular','vincullar','atendimento','suporte','hack','confirmar'])
export const publicPrivateCommand = name => publicCommands.has(name)

export function createExitFeedback({file, allowed, prefix, officialId=process.env.BOT_OFFICIAL_GROUP_ID}) {
  let lookup, retryAt=0
  async function official(sock) {
    if (officialId) return officialId
    if (Date.now()<retryAt) return
    lookup ??= sock.groupGetInviteInfo(new URL(GROUP_URL).pathname.slice(1)).then(group=>group.id).catch(error=>{
      lookup=undefined
      retryAt=Date.now()+60000
      throw error
    })
    return lookup
  }
  return async (sock,event)=>{
    if(event.action!=='remove'||!event.author||event.participants?.length!==1)return
    if(event.id!==await official(sock))return
    const person=event.participants[0]
    const raw=typeof person==='string'?[person]:[person?.phoneNumber,person?.id,person?.jid,person?.lid]
    const valid=raw.filter(x=>typeof x==='string'&&/^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(x))
    if(!valid.length)return
    const key={remoteJid:valid[0],remoteJidAlt:valid[1]}
    const aliases=await idsFor(sock,key)
    const normalize=x=>String(x||'').replace(/:\d+@/,'@')
    for(const id of valid)aliases.add(normalize(id))
    if(![event.author,event.authorPn].some(id=>aliases.has(normalize(id))))return
    if([sock.user?.id,sock.user?.lid].some(id=>aliases.has(normalize(id)))||!await allowed(sock,key))return
    const jid=[...aliases].find(id=>id.endsWith('@s.whatsapp.net'))||normalize(valid[0])
    const now=Date.now()
    const recent=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{}
    for(const [id,at] of Object.entries(recent))if(now-at>=86400000)delete recent[id]
    if([...aliases].some(id=>recent[id]))return
    for(const id of aliases)recent[id]=now
    fs.writeFileSync(file+'.tmp',JSON.stringify(recent),{mode:0o600})
    fs.renameSync(file+'.tmp',file)
    await sock.sendMessage(jid,{text:'Oi! Aqui é o Paneleiro. Vi que você saiu do nosso grupo oficial. Se quiser contar o motivo ou sugerir uma melhoria, mande '+prefix(jid)+'feedback seguido da sua mensagem. Só o dono do bot recebe seu feedback junto com seu identificador. Valeu por ter participado!'})
  }
}
