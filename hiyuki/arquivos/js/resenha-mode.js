const fs=require('node:fs'),path=require('node:path')
const stateFile=path.resolve(__dirname,'../../../auth/resenha-mode.json')
const group=id=>typeof id==='string'&&id.endsWith('@g.us')
function createResenhaMode({
 load=()=>{try{return JSON.parse(fs.readFileSync(stateFile,'utf8'))}catch(e){if(e.code!=='ENOENT')console.error('Resenha:',e.message);return {}}},
 write=next=>{fs.mkdirSync(path.dirname(stateFile),{recursive:true});fs.writeFileSync(stateFile+'.tmp',JSON.stringify(next));fs.renameSync(stateFile+'.tmp',stateFile)}
}={}){
 let saved=new Map(Object.entries(load()||{}).filter(([id,row])=>group(id)&&typeof row?.value==='boolean'))
 let panel=new Map()
 function persist(next){write(Object.fromEntries(next));saved=next}
 function applyPolicies(policies){
  panel=new Map((Array.isArray(policies)?policies:[]).filter(p=>group(p?.jid)&&typeof p.brand?.resenha==='boolean').map(p=>[p.jid,p.brand.resenha]))
  const next=new Map(saved);let changed=false
  for(const [jid,value] of panel){
   const row=saved.get(jid)
   if(!row)continue
   // A repeated panel snapshot must not undo an explicit WhatsApp command.
   // A later actual change in the panel takes precedence.
   if(row.panel===value)continue
   next.set(jid,{value:typeof row.panel==='boolean'?value:row.value,panel:value});changed=true
  }
  if(changed){try{persist(next)}catch(e){saved=next;console.error('Resenha: falha ao salvar atualização do painel:',e.message)}}
 }
 function get(jid){return saved.get(jid)?.value??panel.get(jid)??false}
 function set(jid,value){
  if(!group(jid)||typeof value!=='boolean')throw Error('Modo resenha inválido.')
  const next=new Map(saved)
  next.set(jid,{value,panel:panel.get(jid)??saved.get(jid)?.panel??null})
  persist(next)
 }
 return {get,set,applyPolicies}
}
module.exports={createResenhaMode}
