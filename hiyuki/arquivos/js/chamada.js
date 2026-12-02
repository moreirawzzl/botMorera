const fs=require('node:fs'),path=require('node:path'),shared=require('./shared-store')
const {members,match,quotedMentions,tag}=require('./resenhaMembros')
const file=path.resolve(__dirname,'../../database/entretenimento.json')
const read=()=>shared.read(file,{},()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{})
const save=d=>shared.save(file,d,()=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(d));fs.renameSync(file+'.tmp',file)})
const labels={membro:'MEMBROS',admin:'ADMINS',dono:'DONOS'}
const category=s=>({membros:'membro',admins:'admin',donos:'dono'}[s]||s)
const validCategory=s=>Object.hasOwn(labels,s)
const clean=s=>String(s||'').trim().replace(/[\r\n\t]+/g,' ').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim()
function aliasFrom(raw,names,quoted=false){
 const s=String(raw||'').trim()
 if(!s)return ''
 if(!s.startsWith('@'))return quoted?clean(s):''
 const pipe=s.indexOf('|');if(pipe>=0)return clean(s.slice(pipe+1))
 const numeric=s.match(/^@\d+(?:\s+|$)/);if(numeric)return clean(s.slice(numeric[0].length))
 const body=s.replace(/^@~?/,'')
 for(const name of [...new Set(names.filter(Boolean))].sort((a,b)=>b.length-a.length)){if(body===name)return '';if(body.startsWith(name)&&/^\s/.test(body.slice(name.length)))return clean(body.slice(name.length))}
 const sep=body.match(/\s{2,}/);if(sep)return clean(body.slice(sep.index+sep[0].length))
 return ''
}
const heading=(c,k)=>'╭─ *'+(clean(c.brand?.name||'BOT PANELEIRO').slice(0,60)||'BOT PANELEIRO')+'*\n│ 📋 Chamada • '+labels[k]+'\n╰────────────'
function group(d,id){return d[id]||(d[id]={active:{},rank:{}})}
function entries(g){return g.chamada||(g.chamada={})}
function same(row,id){return row.id===id||row.aliases.includes(id)}
function usage(c){return c.prefix+'chamadaadd membro @pessoa Apelido\n'+c.prefix+'chamadaadd membro eu Apelido\n'+c.prefix+'chamada membro\n'+c.prefix+'chamadadel membro @pessoa\nCategorias: membro, admin, dono (somente rótulos da lista). Se o nome marcado tiver espaços, use @pessoa | Apelido.'}
async function target(c,rows){const ids=await quotedMentions(c);if(ids.length>1)return null;const quoted=!ids.length?(await c.quotedAuthor())?.id:null;const row=await match(c,rows,ids[0]||quoted);return row?{row,quoted:!!quoted}:null}
async function execute(c,op){
 if(!c.isGroup)return c.reply('❌ Este comando só funciona em grupos.')
 if(!c.isAdm&&!c.isDono)return c.reply('❌ Apenas administradores podem gerenciar ou realizar chamadas.')
 const raw=String(c.rawArgs||c.q||'').trim(), m=raw.match(/^(\S+)(?:\s+([\s\S]*))?$/),k=category((m?.[1]||'membro').toLowerCase()),rest=m?.[2]||''
 if(!validCategory(k))return c.reply(usage(c))
 const rows=await members(c)
 if(op==='list'){
  const d=read(),records=d[c.from]?.chamada||{}
  const list=Object.entries(records).filter(([,v])=>v.category===k).map(([id,v])=>({row:rows.find(r=>same(r,id)),alias:v.alias})).filter(x=>x.row).sort((a,b)=>a.alias.localeCompare(b.alias,'pt-BR'))
  const page=rest?Number(rest):1;if(!Number.isSafeInteger(page)||page<1||page>Math.max(1,Math.ceil(list.length/50)))return c.reply('Página inválida.')
  const slice=list.slice((page-1)*50,page*50)
  if(!slice.length)return c.reply('Nenhum integrante cadastrado nesta categoria.\n'+heading(c,k))
  return c.columbina.sendMessage(c.from,{text:heading(c,k)+'\n\n'+slice.map((v,i)=>'▸ '+(i+1+(page-1)*50)+'. *'+v.alias+'* — '+tag(v.row.id)).join('\n')+'\n\nTotal: '+list.length+' · Página '+page+'/'+Math.ceil(list.length/50),mentions:slice.map(v=>v.row.id)},{quoted:c.info})
 }
 if(!m)return c.reply(usage(c))
 const selected=await target(c,rows)
 if(!selected)return c.reply('Marque exatamente um membro do grupo ou responda à mensagem dele.\n'+usage(c))
 const {row,quoted}=selected
 let alias=''
 if(op==='add'){
  const name=await c.resolveName?.(row.id)
  alias=aliasFrom(rest,[name,...(c.groupMembers||[]).filter(p=>[p.id,p.lid,p.phoneNumber].some(x=>row.aliases.includes(x))).flatMap(p=>[p.name,p.notify])],quoted)
  if(!alias||[...alias].length>60||alias.includes('@'))return c.reply('Informe um apelido de até 60 caracteres. Use '+c.prefix+'chamadaadd '+k+' @pessoa | Apelido.')
 }
 const d=read(),g=group(d,c.from),records=entries(g),old=Object.keys(records).filter(id=>same(row,id))
 if(op==='del'){
  const keys=old.filter(id=>records[id].category===k)
  if(!keys.length)return c.reply('Este integrante não está cadastrado nessa categoria.')
  for(const id of keys)delete records[id]
  save(d);return c.columbina.sendMessage(c.from,{text:heading(c,k)+'\n\n🗑️ Registro removido\n▸ Integrante: '+tag(row.id),mentions:[row.id]},{quoted:c.info})
 }
 for(const id of old)delete records[id]
 records[row.id]={category:k,alias};save(d)
 return c.columbina.sendMessage(c.from,{text:heading(c,k)+'\n\n✅ '+(old.length?'Cadastro atualizado':'Cadastro realizado')+'\n▸ Integrante: '+tag(row.id)+'\n▸ Apelido: *'+alias+'*',mentions:[row.id]},{quoted:c.info})
}
const normalizeId=id=>typeof id==='string'?id.replace(/:\d+@/,'@'):''
const normalizeAlias=s=>clean(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ')
function nicknameFor(records,ids){
 const keys=[...new Set(ids.map(normalizeId).filter(Boolean))]
 const values=keys.map(id=>records?.[id]?.alias).filter(x=>typeof x==='string'&&clean(x))
 return values.length&&new Set(values.map(normalizeAlias)).size===1?clean(values[0]).slice(0,60):''
}
function recordsFor(c){
 if(!c.isGroup||!c.from?.endsWith('@g.us')||(shared.enabled&&!shared.inScope()))return {}
 return read()[c.from]?.chamada||{}
}
function nickname(c,ids){return nicknameFor(recordsFor(c),ids)}
function findNickname(records,rows,text){
 const q=normalizeAlias(text);if(!q)return {row:null}
 const matches=rows.filter(row=>[row.id,...row.aliases].some(id=>{const alias=records?.[normalizeId(id)]?.alias;return typeof alias==='string'&&normalizeAlias(alias)===q}))
 const unique=[...new Map(matches.map(row=>[row.id,row])).values()]
 return unique.length>1?{row:null,ambiguous:true}:{row:unique[0]||null}
}
async function resolveTarget(c,rows,marked,text){
 if(marked.length>1)return {row:null,error:'Marque apenas uma pessoa.'}
 if(marked.length===1)return {row:await match(c,rows,marked[0])}
 const found=findNickname(recordsFor(c),rows,text)
 return {...found,error:found.ambiguous?'Há mais de um membro com esse apelido. Use a menção @pessoa.':undefined}
}
module.exports={execute,aliasFrom,category,nickname,nicknameFor,findNickname,resolveTarget}
