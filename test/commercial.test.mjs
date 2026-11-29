import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {commercial} from '../commercial.mjs';
test('atendimento privado recebido e teste pelo próprio número',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paneleiro-commercial-'));
 try{
 const sent=[];const sock={sendMessage:async(jid,payload)=>sent.push({jid,payload})};
 const opts={owner:'999@s.whatsapp.net',authDir:dir};
 let seq=0;const msg=(jid,fromMe=false)=>({key:{remoteJid:jid,fromMe,id:String(++seq)}});
 for(const [jid,fromMe] of [['111@s.whatsapp.net',false],['222@lid',true]]){
 assert.equal(await commercial(sock,msg(jid,fromMe),'.iniciar',opts),true);
 assert.match(sent.at(-1).payload.text,/TikTok/);
 await commercial(sock,msg(jid,fromMe),'.tiktok',opts);
 assert.match(sent.at(-1).payload.text,/comprararquivo/);
 await commercial(sock,msg(jid,fromMe),'.grupo',opts);
 assert.ok(sent.some(x=>x.jid===jid&&x.payload.text?.includes('R$ 400')));
 await commercial(sock,msg(jid,fromMe),'.teste',opts);
 assert.match(sent.at(-1).payload.text,/protocolo/i);
 }
 assert.equal(await commercial(sock,msg('333@g.us'),'.iniciar',opts),false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
