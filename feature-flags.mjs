export function featureEnabled(name,env=process.env){
 const value=String(env?.[name]??'').trim().toLowerCase();
 return value==='true'||value==='1'||value==='yes'||value==='on';
}
export function shouldDeliverAgendaItem(item,enabled){
 return item?.tipo==='gartic-finish'||Boolean(enabled);
}
