const {json}=require('../../arquivos/js/utilweb')

module.exports={
 name:'cep',description:'Consulta endereço pelo CEP. Ex.: .cep 09921000',aliases:[],
 async execute(c){
  const cep=c.q.replace(/[-\s]/g,'')
  if(!/^\d{8}$/.test(cep))return c.reply('Informe um CEP de 8 dígitos.')
  let address
  try{
   const d=await json('https://viacep.com.br/ws/'+cep+'/json/')
   if(d.erro)return c.reply('CEP não encontrado.')
   if(d.localidade && d.uf)address=[d.logradouro,d.bairro,d.localidade+' - '+d.uf,d.cep]
  }catch{}
  if(!address){
   try{
    const d=await json('https://brasilapi.com.br/api/cep/v2/'+cep)
    if(!d.city || !d.state)throw Error('Resposta incompleta')
    address=[d.street,d.neighborhood,d.city+' - '+d.state,d.cep]
   }catch(error){return c.reply(error.status===404?'CEP não encontrado.':'Consulta de CEP indisponível.')}
  }
  return c.reply(address.filter(Boolean).join('\n'))
 }
}
