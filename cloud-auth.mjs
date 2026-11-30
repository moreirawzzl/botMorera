import {randomBytes,randomUUID,createCipheriv,createDecipheriv} from 'node:crypto';
import shared from './hiyuki/arquivos/js/shared-store.js';
export const cloudAuthEnabled=process.env.BOT_CLOUD_AUTH==='1';
export function codec(key,role,json){
 if(!/^[a-f0-9]{64}$/i.test(key||''))throw Error('BOT_AUTH_ENCRYPTION_KEY deve ter 64 caracteres hexadecimais');
 if(!['moreira','andrade'].includes(role))throw Error('BOT_CLOUD_INSTANCE inválida');
 const secret=Buffer.from(key,'hex'),aad=entry=>Buffer.from('paneleiro-auth-v1:'+role+':'+entry);
 return {
 seal(entry,value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);cipher.setAAD(aad(entry));const data=Buffer.concat([cipher.update(JSON.stringify(value,json.replacer),'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64')},
 open(entry,encoded){const data=Buffer.from(encoded,'base64');if(data.length<29)throw Error('Credencial criptografada inválida');const decipher=createDecipheriv('aes-256-gcm',secret,data.subarray(0,12));decipher.setAAD(aad(entry));decipher.setAuthTag(data.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8'),json.reviver)}
 };
}
export async function cloudAuth(B,{rpc=shared.rpc,request=shared.request,role=process.env.BOT_CLOUD_INSTANCE,key=process.env.BOT_AUTH_ENCRYPTION_KEY,fatal=()=>{console.error('Sessão cloud: armazenamento indisponível; encerrando para evitar perda de chaves.');process.exit(1)}}={}){
 if(!shared.enabled)throw Error('Cloud auth exige BOT_SHARED_DB=1');
 const crypt=codec(key,role,B.BufferJSON),token=randomUUID();
 const membership=await request('/rest/v1/paneleiro_sync_members?select=instance');
 if(membership.length!==1||membership[0].instance!==role)throw Error('Conta Supabase não corresponde à sessão cloud');
 if(await rpc('paneleiro_wa_acquire',{p_token:token})!==true)throw Error('Outra instância possui a sessão cloud; desligue-a e aguarde a trava expirar');
 let closed=false,queue=Promise.resolve();
 const fail=()=>{if(!closed){closed=true;clearInterval(timer);fatal()}};
 const serial=fn=>{const next=queue.then(()=>{if(closed)throw Error('Sessão encerrada');return fn()});queue=next.catch(()=>{fail()});return next};
 const timer=setInterval(()=>{serial(async()=>{if(await rpc('paneleiro_wa_renew',{p_token:token})!==true)throw Error('Trava perdida')}).catch(()=>{})},30000);timer.unref();
 const get=async(entries)=>{const result=await rpc('paneleiro_wa_get',{p_token:token,p_entries:entries});return Object.fromEntries(Object.entries(result).map(([entry,value])=>[entry,crypt.open(entry,value)]))};
 const set=async(entries)=>{const encrypted=Object.fromEntries(Object.entries(entries).map(([entry,value])=>[entry,value==null?null:crypt.seal(entry,value)]));if(await rpc('paneleiro_wa_set',{p_token:token,p_entries:encrypted})!==true)throw Error('Gravação não confirmada')};
 try{
 const stored=await serial(()=>get(['creds'])),creds=stored.creds||B.initAuthCreds();
 if(!stored.creds)await serial(()=>set({creds}));
 const name=(type,id)=>'key:'+type+':'+id;
 const state={creds,keys:{
 get(type,ids){return serial(async()=>{const rows=await get(ids.map(id=>name(type,id)));return Object.fromEntries(ids.filter(id=>Object.hasOwn(rows,name(type,id))).map(id=>{let value=rows[name(type,id)];if(type==='app-state-sync-key'&&value)value=B.proto.Message.AppStateSyncKeyData.fromObject(value);return [id,value]}))})},
 set(data){return serial(()=>set(Object.fromEntries(Object.entries(data).flatMap(([type,ids])=>Object.entries(ids).map(([id,value])=>[name(type,id),value])))))}
 }};
 return {state,saveCreds:()=>serial(()=>set({creds})),close(){closed=true;clearInterval(timer)}};
 }catch(e){fail();throw e}
}
