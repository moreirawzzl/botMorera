const fs=require('node:fs'),path=require('node:path'),shared=require('./shared-store')
// Reuse an already authorized shared document, under a separate namespace.
const file=path.resolve(__dirname,'../../database/entretenimento.json')
function read(){return shared.read(file,{},()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){if(e.code==='ENOENT')return {};throw e}})}
function save(data){return shared.save(file,data,()=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600});fs.renameSync(file+'.tmp',file)})}
function group(data,id){const g=data[id]||(data[id]={active:{},rank:{}});return g.paneleiroNovidades||(g.paneleiroNovidades={pets:{},characters:{},drawing:null,tagAt:0})}
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ')
async function player(c){
 const k=c.info?.key||{},ids=[k.participant,k.participantAlt,c.sender].filter(Boolean).map(x=>String(x).replace(/:\d+@/,'@')).filter(x=>/^\d+@(lid|s\.whatsapp\.net)$/.test(x))
 const lid=ids.find(x=>x.endsWith('@lid'));if(lid)return lid
 const pn=ids[0];if(!pn)return null
 if(shared.enabled){try{const mapped=String(await c.columbina.signalRepository?.lidMapping?.getLIDForPN?.(pn)||'').replace(/:\d+@/,'@');if(/^\d+@lid$/.test(mapped))return mapped}catch{}}
 return pn
}
module.exports={read,save,group,norm,player}
