async function translate(text,source,target){
 const endpoint=new URL(process.env.LIBRETRANSLATE_URL)
 if(!['https:','http:'].includes(endpoint.protocol))throw Error('URL inválida')
 endpoint.pathname=endpoint.pathname.replace(/\/+$/,'')
 if(!endpoint.pathname.endsWith('/translate'))endpoint.pathname=endpoint.pathname.replace(/\/$/,'')+'/translate'
 const response=await fetch(endpoint,{
  method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({q:text,source,target,format:'text',api_key:process.env.LIBRETRANSLATE_KEY||undefined}),
  signal:AbortSignal.timeout(30000)
 })
 if(!response.ok)throw Error('LibreTranslate HTTP '+response.status)
 const data=await response.json()
 if(typeof data.translatedText!=='string'||!data.translatedText.trim())throw Error('Tradução vazia')
 return data.translatedText
}
module.exports={translate}
