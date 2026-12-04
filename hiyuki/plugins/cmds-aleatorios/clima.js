const {json}=require('../../arquivos/js/utilweb')
module.exports={
 name:'clima',aliases:[],description:'Tempo atual: cidade. Previsão diária: hoje | cidade ou amanhã | cidade.',
 async execute(c){
  const query=String(c.q||'').trim()
  if(!query||query.length>100)return c.reply('Informe a cidade.')
  const period=/^(hoje|amanh[ãa])\s*\|\s*(.+)$/i.exec(query)
  const city=period?period[2]:query
  try{
   const places=await json('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:city,count:'5',language:'pt'}))
   const place=places.results?.find(x=>x.country_code==='BR')||places.results?.[0]
   if(!place)return c.reply('Cidade não encontrada.')
   const params=new URLSearchParams({latitude:place.latitude,longitude:place.longitude,timezone:'auto'})
   let body
   if(period){
    params.set('daily','temperature_2m_min,temperature_2m_max,precipitation_probability_max')
    params.set('forecast_days','2')
   }else params.set('current','temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m')
   const data=await json('https://api.open-meteo.com/v1/forecast?'+params)
   if(period){
    const i=period[1].toLowerCase()==='hoje'?0:1
    const min=data.daily?.temperature_2m_min?.[i],max=data.daily?.temperature_2m_max?.[i],rain=data.daily?.precipitation_probability_max?.[i]
    if(!Number.isFinite(min)||!Number.isFinite(max))throw Error('Previsão incompleta')
    body='Previsão para '+data.daily.time[i].split('-').reverse().join('/')+'\nMínima: '+min+' °C · Máxima: '+max+' °C'+(Number.isFinite(rain)?'\nChance de chuva: '+rain+'%':'')
   }else{
    const w=data.current
    body='Temperatura: '+w.temperature_2m+' °C\nSensação: '+w.apparent_temperature+' °C\nUmidade: '+w.relative_humidity_2m+'%\nVento: '+w.wind_speed_10m+' km/h'
   }
   return c.reply('🌤️ '+[place.name,place.admin1,place.country].filter(Boolean).join(' - ')+'\n'+body+'\nFonte: Open-Meteo')
  }catch{return c.reply('Clima indisponível.')}
 }
}
