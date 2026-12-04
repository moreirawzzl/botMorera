const api=require('../../arquivos/js/api-integrations')
const {createHash}=require('node:crypto')
const cache=new Map(),pending=new Set()
const statuses={unknown:'Aguardando atualização',pending:'Pendente',info_received:'Informações recebidas',pre_transit:'Pré-postagem',posted:'Postado',in_transit:'Em trânsito',out_for_delivery:'Saiu para entrega',delivered:'Entregue',available_for_pickup:'Disponível para retirada',exception:'Ocorrência na entrega',failed_attempt:'Tentativa de entrega',returned:'Devolvido',expired:'Rastreamento expirado'}
const status=v=>statuses[String(v||'').toLowerCase()]||api.safeText(v,80)||'Não informado'
function date(value){const d=new Date(value);return value&&Number.isFinite(d.getTime())?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(d):'Não informada'}
function codeFrom(raw){const s=String(raw||'').trim().toUpperCase();return /^[A-Z0-9-]{8,40}$/.test(s)&&/\d/.test(s)?s:''}
function summarize(d){
 if(!d||typeof d!=='object'||!d.tracking_code||!d.courier||!d.status)throw Error('invalid response')
 const events=Array.isArray(d.events)?d.events:[]
 const attribution=events.find(e=>e?.description==='Rastreio fornecido por PacoteVicio.dev')
 return '▸ Transportadora: '+api.safeText(d.courier,80)+'\n▸ Situação: '+status(d.status)+'\n▸ Atualização: '+date(d.status_updated_at)+(attribution?'\n\n'+attribution.description:'')+'\n\nFonte: https://pacotevicio.dev/'
}
module.exports={name:'rastreio',aliases:['rastrear','encomenda'],description:'Consulta situação de uma encomenda pelo código de rastreio, no privado.',async execute(c){
 const prefix=c.prefix||'.'
 if(c.isGroup)return c.reply('📦 Para preservar os dados da encomenda, use '+'.rastreio CÓDIGO no privado do bot. Não envie códigos de rastreio no grupo.')
 const code=codeFrom(c.q);if(!code)return c.reply('Use '+prefix+'rastreio seguido do código de rastreamento (somente encomendas suas ou autorizadas).')
 const token=process.env.BOT_TRACKING_TOKEN;if(!token)return c.reply('📦 A consulta automática ainda precisa de configuração. Para encomendas dos Correios, consulte https://rastreamento.correios.com.br/')
 const key=createHash('sha256').update(String(c.sender)+'\0'+code).digest('hex'),now=Date.now()
 for(const [k,v] of cache)if(v.until<=now)cache.delete(k)
 if(cache.has(key))return c.reply(api.render(c,'📦 Rastreamento',cache.get(key).text))
 if(pending.has(key))return c.reply('Consulta em andamento.')
 pending.add(key)
 try{
  const d=await api.call('tracking','/v1/track/'+encodeURIComponent(code),{headers:{'X-API-Key':token},ttl:0})
  const text=summarize(d)
  if(cache.size>=100)cache.delete(cache.keys().next().value)
  cache.set(key,{text,until:now+300000})
  return c.reply(api.render(c,'📦 Rastreamento',text))
 }catch(e){return c.reply('📦 Não foi possível consultar essa encomenda. Confira o código, a transportadora, a chave e o limite da API. Algumas transportadoras exigem dados adicionais; não envie CPF ou outros documentos ao bot.')}
 finally{pending.delete(key)}
},codeFrom,summarize}
