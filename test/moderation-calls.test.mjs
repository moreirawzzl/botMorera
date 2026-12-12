import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createCallGuard} from '../call-guard.mjs'
import {isLinkCommandAllowed,isStickerLinkCommand} from '../sticker-link-policy.mjs'
const {createModeration,hasLink}=createRequire(import.meta.url)('../hiyuki/arquivos/js/moderacao.js')
const group='123@g.us',bot='999@s.whatsapp.net',user='111@s.whatsapp.net',lid='11101@lid',admin='222@s.whatsapp.net'
function setup(){
 let time=10000,db={},queries=0,removeStatus='200'
 const actions=[],replies=[],participants=[{id:bot,admin:'admin'},{id:user,lid,admin:null},{id:admin,admin:'admin'}]
 const sock={user:{id:bot},groupMetadata:async()=>{queries++;return {participants}},sendMessage:async(j,p)=>{actions.push(p)},groupParticipantsUpdate:async(j,ids,action)=>{actions.push({kick:ids,action});return [{status:removeStatus}]}}
 const mod=createModeration({load:()=>db,write:d=>{db=structuredClone(d)},now:()=>time})
 const ctx={from:group,isGroup:true,isAdm:true,isBotAdm:true,botNumber:bot,groupMembers:participants,columbina:sock,prefix:'.',args:['on'],info:{message:{extendedTextMessage:{contextInfo:{mentionedJid:[user]}}}},reply:async t=>{replies.push(t);return t}}
 const inspect=(id,i,text='',brand=null,alt,protectedIds=[],prefix='.',onRemoved)=>mod.inspect(sock,{key:{remoteJid:group,participant:id,participantAlt:alt,id:'m'+i}},text,brand,protectedIds,isLinkCommandAllowed(text,prefix),onRemoved)
 return {mod,ctx,sock,inspect,actions,replies,participants,advance:ms=>{time+=ms},now:()=>time,getDB:()=>db,queries:()=>queries,deletes:()=>actions.filter(a=>a.delete),kicks:()=>actions.filter(a=>a.kick),failRemoval:()=>{removeStatus='403'}}
}
test('local antilink on takes effect even if panel previously said off; respects subsequent panel change',async()=>{
 const x=setup();x.ctx.brand={antilink:false}
 await x.mod.configure(x.ctx,'antilink')
 assert.equal(await x.inspect(user,1,'example.com',x.ctx.brand),true)
 assert.equal(await x.inspect(admin,2,'https://x.com',x.ctx.brand),false)
 await x.mod.configure({...x.ctx,args:['off']},'antilink')
 assert.equal(await x.inspect(user,3,'https://x.com',x.ctx.brand),false)
 assert.equal(await x.inspect(user,4,'https://x.com',{antilink:true}),true)
 assert.equal(x.deletes().length,2);assert.equal(x.kicks().length,0)
 assert.match(x.actions.filter(a=>a.text).at(-1).text,/Tentativa 2\/3/)
})
test('recognizes links but not ordinary text',()=>{
 for(const link of ['https://google.com','www.google.com','chat.whatsapp.com/xyz','example.com.br','https://exa\u200bmple.com'])assert.ok(hasLink(link),link)
 for(const text of ['oi tudo bem','eu comprei','aula de matemática','3.50'])assert.equal(hasLink(text),false)
})
test('antiflood expels at seventh message, counts alternate IDs as one, warns once',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antiflood')
 for(let i=0;i<8;i++)await x.inspect(i%2?lid:user,i,'oi',null,i%2?user:lid)
 assert.equal(x.deletes().length,1);assert.equal(x.kicks().length,1);assert.equal(x.actions.filter(a=>a.text).length,1);assert.equal(x.queries(),1)
 await x.advance(9000);assert.equal(await x.inspect(user,20),false)
})
test('calar deletes text or media silently; descalar restores messages; admins protected',async()=>{
 const x=setup();await x.mod.silence(x.ctx,true)
 assert.equal(await x.inspect(lid,1,'',null,user),true);assert.equal(await x.inspect(user,2,'oi'),true)
 assert.equal(x.actions.filter(a=>a.text).length,0);assert.equal(x.kicks().length,0)
 await x.mod.silence(x.ctx,false);assert.equal(await x.inspect(user,3,'oi'),false)
 const a={...x.ctx,info:{message:{extendedTextMessage:{contextInfo:{mentionedJid:[admin]}}}}}
 assert.match(await x.mod.silence(a,true),/administradores/)
})
test('metadata invalidation protects newly promoted admin and bot without admin',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink');assert.equal(await x.inspect(user,1,'https://x.com'),true)
 assert.equal(x.kicks().length,0)
 x.participants[1].admin='admin';x.mod.invalidate(group);assert.equal(await x.inspect(user,2,'https://x.com'),false)
 x.participants[1].admin=null;x.participants[0].admin=null;x.mod.invalidate(group);assert.equal(await x.inspect(user,3,'https://x.com'),true)
})
test('failed removal never claims success; duplicate message is not punished twice',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink');x.failRemoval()
 for(let i=1;i<=3;i++)assert.equal(await x.inspect(user,i,'https://x.com'),true)
 assert.equal(await x.inspect(user,3,'https://x.com'),true)
 assert.equal(x.kicks().length,1);assert.equal(x.deletes().length,3)
 const text=x.actions.filter(a=>a.text).at(-1).text
 assert.match(text,/Não consegui remover/);assert.doesNotMatch(text,/foi removido/)
})
test('owner is protected even as a regular member; fresh metadata protects newly promoted admin',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink')
 assert.equal(await x.inspect(lid,1,'https://x.com',null,user,[user]),false)
 assert.equal(x.kicks().length,0)
 x.participants[1].admin='admin'
 assert.equal(await x.inspect(user,2,'https://x.com'),false)
 assert.equal(x.kicks().length,0)
})
test('call guard rejects offers, sends one selected sticker to direct caller, skips repeats and offline events',async()=>{
 let time=10000;const outcomes=[],sticker=Buffer.from('sticker')
 const sock={user:{id:bot},rejectCall:async(id,from)=>outcomes.push(['reject',id,from]),sendMessage:async(jid,p)=>outcomes.push(['send',jid,p.sticker])}
 const handle=createCallGuard({getSticker:()=>sticker,now:()=>time})
 const call={id:'1',from:user,status:'offer'}
 await handle(sock,[call,call,{...call,id:'2'}, {...call,id:'3',offline:true},{...call,id:'4',status:'reject'}])
 assert.deepEqual(outcomes,[['reject','1',user],['send',user,sticker],['reject','2',user]])
 time+=60001;await handle(sock,[{...call,id:'5',from:lid,callerPn:user}])
 assert.deepEqual(outcomes.at(-1),['send',user,sticker])
})
test('reject failure sends no sticker; group offers do not send sticker to a group',async()=>{
 const events=[],handle=createCallGuard({getSticker:()=>Buffer.from('sticker')})
 const sock={rejectCall:async id=>{events.push(id);if(id==='fail')throw Error('closed')},sendMessage:async()=>events.push('sent')}
 await handle(sock,[{id:'fail',from:user,status:'offer'},{id:'group',from:user,status:'offer',isGroup:true}])
 assert.deepEqual(events,['fail','group'])
})


test('sticker video commands bypass antilink, not ordinary links or disguised invites',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink')
 const allowed=['.figaudio https://vm.tiktok.com/Ab12/','.figaudio https://youtube.com/shorts/H58vbez_m4E 00:25','.fig https://www.instagram.com/reel/A_b1/','.sticker https://x.com/test/status/123','.s https://vimeo.com/123','!figaudio https://fb.watch/abcd/ 25']
 for(let i=0;i<allowed.length;i++)assert.equal(await x.inspect(user,i,allowed[i],null,undefined,[],allowed[i].startsWith('!')?'!':'.'),false)
 assert.equal(x.kicks().length,0);assert.equal(x.deletes().length,0)
 const blocked=['https://vm.tiktok.com/Ab12/','.figaudio https://chat.whatsapp.com/abc']
 for(let i=0;i<blocked.length;i++)assert.equal(await x.inspect(user,i+20,blocked[i]),true)
 assert.equal(x.kicks().length,0);assert.equal(x.deletes().length,blocked.length)
 await x.inspect(user,40,'.fig https://x.com/home')
 assert.equal(x.kicks().length,1)
})
test('sticker links remain subject to antiflood and silence',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink');await x.mod.configure(x.ctx,'antiflood')
 const cmd='.figaudio https://vm.tiktok.com/Ab12/'
 for(let i=0;i<6;i++)assert.equal(await x.inspect(user,i,cmd),false)
 assert.equal(await x.inspect(user,6,cmd),true);assert.equal(x.kicks().length,1)
 const y=setup();await y.mod.configure(y.ctx,'antilink');await y.mod.silence(y.ctx,true)
 assert.equal(await y.inspect(user,1,cmd),true);assert.equal(y.deletes().length,1);assert.equal(y.kicks().length,0)
})

test('only supported media links in link-aware commands bypass antilink',()=>{
 assert.equal(isStickerLinkCommand('.figaudio https://youtube.com/shorts/H58vbez_m4E 00:25','.'),true)
 assert.equal(isLinkCommandAllowed('.tt fig https://vm.tiktok.com/Ab12/','.'),true)
 assert.equal(isLinkCommandAllowed('.play https://youtu.be/H58vbez_m4E','.'),true)
 assert.equal(isLinkCommandAllowed('.play direto https://youtu.be/H58vbez_m4E/video','.'),true)
 assert.equal(isLinkCommandAllowed('.spotify https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC','.'),true)
 assert.equal(isLinkCommandAllowed('.menu https://example.com','.'),false)
 assert.equal(isLinkCommandAllowed('.play https://example.com','.'),false)
 assert.equal(isLinkCommandAllowed('https://example.com','.'),false)
})

test('third deleted link attempt removes the member and triggers a private follow-up',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink');const notifications=[]
 for(let i=1;i<=2;i++)assert.equal(await x.inspect(user,i,'https://example.com',null,undefined,[],'.',event=>notifications.push(event)),true)
 assert.equal(x.kicks().length,0);assert.equal(notifications.length,0)
 assert.equal(await x.inspect(user,3,'https://example.com',null,undefined,[],'.',event=>notifications.push(event)),true)
 assert.equal(x.kicks().length,1);assert.equal(notifications.length,1)
 assert.equal(notifications[0].target,user)
 assert.match(notifications[0].reason,/duas mensagens apagadas/)
})

test('link strikes persist across bot restarts',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink')
 assert.equal(await x.inspect(user,1,'https://example.com'),true)
 let saved=x.getDB()
 const restarted=createModeration({load:()=>structuredClone(saved),write:next=>{saved=structuredClone(next)},now:x.now})
 const key=i=>({key:{remoteJid:group,participant:user,participantAlt:lid,id:'restart-'+i}})
 assert.equal(await restarted.inspect(x.sock,key(2),'https://example.com',null,[],false),true)
 assert.equal(x.kicks().length,0)
 assert.equal(await restarted.inspect(x.sock,key(3),'https://example.com',null,[],false),true)
 assert.equal(x.kicks().length,1)
})

test('supported command links continue through command handling without link strikes',async()=>{
 const x=setup();await x.mod.configure(x.ctx,'antilink')
 const commands=['.figaudio https://youtube.com/shorts/H58vbez_m4E 00:25','.tt https://vm.tiktok.com/Ab12/','.play https://youtu.be/H58vbez_m4E','.spotify https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC']
 for(let i=0;i<commands.length;i++)assert.equal(await x.inspect(user,i,commands[i]),false)
 assert.equal(x.deletes().length,0);assert.equal(x.kicks().length,0)
})

test('removal follow-up identifies the member and points to the feedback command',async()=>{
 const x=setup(),sent=[]
 x.sock.signalRepository={lidMapping:{getPNForLID:async()=>user}}
 x.sock.sendMessage=async(jid,payload)=>sent.push({jid,...payload})
 assert.equal(await x.mod.notifyRemoval(x.sock,group,lid,'envio de links após dois avisos','!'),true)
 assert.equal(sent.length,1);assert.equal(sent[0].jid,user)
 assert.match(sent[0].text,/envio de links após dois avisos/)
 assert.match(sent[0].text,/O que você estava tentando fazer/)
 assert.match(sent[0].text,/!feedback sua explicação/)
 assert.match(sent[0].text,/identificador serão enviados ao responsável/)
})


test('antilink and antiflood settings survive a fresh moderation instance',async()=>{
 let db={};
 const make=()=>createModeration({load:()=>structuredClone(db),write:next=>{db=structuredClone(next)}});
 const base={from:group,isGroup:true,isAdm:true,isBotAdm:true,brand:{antilink:false,antiflood:false},prefix:'.',reply:async()=>{}};
 let mod=make();
 await mod.configure({...base,args:['on']},'antilink');
 await mod.configure({...base,args:['on']},'antiflood');
 mod=make();
 assert.deepEqual(mod.rules(group,base.brand),{antilink:true,antiflood:true,antitodos:false});
 await mod.configure({...base,args:['off']},'antilink');
 await mod.configure({...base,args:['off']},'antiflood');
 mod=make();
 assert.deepEqual(mod.rules(group,base.brand),{antilink:false,antiflood:false,antitodos:false});
});
