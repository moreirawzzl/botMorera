// The host may define its own official group.
delete process.env.BOT_OFFICIAL_GROUP_ID
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {publicPrivateCommand,createExitFeedback} from '../private-feedback.mjs'
import feedback from '../hiyuki/plugins/cmds-aleatorios/feedback.js'

test('regular private users can send feedback and link an account, but cannot run owner commands',()=>{
 for(const cmd of ['feedback','sugerir','vincular','rastreio','atendimento','suporte','hack'])assert.equal(publicPrivateCommand(cmd),true)
 for(const cmd of ['reiniciar','ban','figaudio'])assert.equal(publicPrivateCommand(cmd),false)
})
test('only a voluntary official group exit triggers a private invitation, even across reconnects',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pv-feedback-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const id='111@g.us',phone='551112345678@s.whatsapp.net',lid='1234@lid',sent=[]
 const sock={user:{id:'551234567899@s.whatsapp.net'},groupGetInviteInfo:async()=>({id}),sendMessage:async(...args)=>sent.push(args)}
 const make=()=>createExitFeedback({file:path.join(dir,'recent'),prefix:()=>'.',allowed:async()=>true})
 const event={id,action:'remove',author:lid,participants:[{id:lid,phoneNumber:phone}]}
 const handle=make()
 for(const change of [{action:'add'},{id:'222@g.us'},{author:sock.user.id},{author:undefined}])await handle(sock,{...event,...change})
 assert.equal(sent.length,0)
 await Promise.all([handle(sock,event),handle(sock,event)])
 await make()(sock,event)
 assert.equal(sent.length,1)
 assert.equal(sent[0][0],phone)
 assert.match(sent[0][1].text,/\.feedback/)
})
test('existing feedback sends the reason privately to the owner and acknowledges the sender',async()=>{
 const sent=[],replies=[]
 await feedback.execute({q:'Saí porque havia muitas mensagens',prefix:'.',sender:'55000000001@s.whatsapp.net',donoJid:'55000000002@s.whatsapp.net',isGroup:false,columbina:{sendMessage:async(...a)=>sent.push(a)},reply:t=>replies.push(t)})
 assert.equal(sent[0][0],'55000000002@s.whatsapp.net')
 assert.match(sent[0][1].text,/Origem: Privado/)
 assert.match(sent[0][1].text,/muitas mensagens/)
 assert.match(replies[0],/Feedback enviado/)
})
