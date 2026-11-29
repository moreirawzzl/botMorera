import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const site='https://site-bot-kappa.vercel.app';
const plans={
 grupo:{title:'Aluguel para um grupo',price:'R$ 20 por mês',description:'Bot hospedado por nós para um grupo de WhatsApp. Portal Meu Paneleiro, configuração de nome e foto do menu, prefixo, moeda, comandos, moderação e mensagens de entrada/saída. Teste gratuito de 5 dias, mediante liberação.'},
 comunidade:{title:'Aluguel para comunidade',price:'R$ 40 por mês',description:'Bot para uma comunidade de WhatsApp, sem limite de grupos dentro da comunidade contratada. Configurações individuais por grupo, portal e estatísticas. Teste gratuito de 5 dias, mediante liberação.'},
 arquivo:{title:'Compra do arquivo',price:'R$ 300 — pagamento único',description:'Arquivos do bot para instalação e execução por conta do comprador. Necessita computador ou servidor compatível, Node.js e dependências. Hospedagem não incluída. Não inclui autorização de revenda.'},
 revenda:{title:'Arquivo com licença comercial',price:'R$ 400 — pagamento único',description:'Arquivos para execução própria e proposta de contrato de licença comercial para revenda, sujeita à assinatura e aos direitos das dependências e código de terceiros. Hospedagem não incluída.'}
};
const catalog=Object.values(plans).map((p,i)=>'╭─ *'+(i+1)+'. '+p.title+'*\n│ '+p.price+'\n╰ '+p.description).join('\n\n');
const choices='*O que você deseja?*\n\n1️⃣ Comprar arquivo — .comprararquivo\n2️⃣ Revender arquivo — .revenderarquivo\n3️⃣ Colocar no meu grupo — .grupo\n4️⃣ Colocar na minha comunidade — .comunidade\n\nDigite o número ou comando.\n.cancelar encerra o atendimento.';
const sources='*Como você conheceu o Paneleiro?*\n\n1️⃣ TikTok — .tiktok\n2️⃣ Instagram — .instagram\n3️⃣ Outros — .outros\n\nResponda com o número ou comando.';
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/^\./,'');
const sourceMap={'1':'TikTok',tiktok:'TikTok','2':'Instagram',instagram:'Instagram','3':'Outros',outros:'Outros'};
const planMap={'1':'arquivo',comprararquivo:'arquivo','comprar arquivo':'arquivo','2':'revenda',revenderarquivo:'revenda','revender arquivo':'revenda','3':'grupo',grupo:'grupo','por no meu grupo':'grupo','colocar no meu grupo':'grupo','4':'comunidade',comunidade:'comunidade','por na minha comunidade':'comunidade','colocar na minha comunidade':'comunidade'};
const locks=new Map();
function load(file){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT')return {};throw e;}}
function save(file,d){const temp=file+'.'+randomUUID()+'.tmp';fs.writeFileSync(temp,JSON.stringify(d,null,2),{mode:0o600});fs.renameSync(temp,file);}
const ttl=24*60*60*1000;
export async function commercial(sock,m,text,{owner,authDir}){
 const jid=m.key.remoteJid,k=norm(text);
 if(!jid||!/@(?:s\.whatsapp\.net|lid)$/.test(jid)||(m.key.fromMe&&!/^(?:iniciar|inciar|tiktok|instagram|outros|comprararquivo|revenderarquivo|grupo|comunidade|contratar|teste|voltar|cancelar|[1-4])$/.test(k)))return false;
 const prev=locks.get(jid)||Promise.resolve();let resolve;const next=new Promise(r=>resolve=r);locks.set(jid,next);await prev;
 try{
 const file=path.join(authDir,'commercial-sessions.json'),sessions=load(file),now=Date.now();
 let s=sessions[jid];if(s&&now-s.updated>ttl)s=null;
 const send=message=>sock.sendMessage(jid,{text:message});
 function persist(value){const current=load(file);for(const [id,v] of Object.entries(current))if(now-v.updated>ttl)delete current[id];if(value){value.updated=Date.now();value.lastMessage=m.key.id;current[jid]=value;}else delete current[jid];save(file,current);}
 if(s?.lastMessage===m.key.id)return true;
 if(k==='iniciar'||k==='inciar'){
 console.log('[Comercial] Atendimento iniciado');
 await send('👋 *Bem-vindo ao BOT Paneleiro!*\n\nSeu grupo em outro nível. Sou o atendimento comercial automático e vou ajudar você a escolher a melhor opção.\n\n'+sources+'\n\n.cancelar para encerrar.');persist({stage:'source'});return true;}
 if(!s)return false;
 if(k==='cancelar'){await send('Atendimento encerrado. Digite .iniciar quando quiser voltar.');persist(null);return true;}
 if(k==='voltar'){if(!s.source){await send(sources);persist({...s,stage:'source'});}else{await send(choices);persist({...s,stage:'plan'});}return true;}
 if(s.stage==='source'){if(!sourceMap[k]){await send(sources);persist(s);return true;}await send('Obrigado! 😊\n\n'+choices);persist({...s,source:sourceMap[k],stage:'plan'});return true;}
 if(s.stage==='plan'){
 const choice=planMap[k];if(!choice){await send(choices);persist(s);return true;}
 const p=plans[choice];
 await send('✅ *Você escolheu: '+p.title+'*\n\n'+p.price+'\n'+p.description+'\n\n📋 *CATÁLOGO COMPLETO*\n\n'+catalog);
 await send('🌐 *Conheça nossa plataforma*\n'+site+'\n\n*Meu Paneleiro:* '+site+'/cliente\n\nO portal permite personalizar o bot do próprio grupo sem reiniciar o processo. Para acessar, entre com Google e aguarde a vinculação pelo responsável. O chat de demonstração está em '+site+'/converse.html.');
 const dir=path.join(authDir,'commercial-media');let count=0;
 for(const [name,caption] of [['painel-cliente.jpg','Meu Paneleiro — portal do cliente'],['identidade.jpg','Personalização do menu, nome, prefixo e moeda'],['moderacao.jpg','Controles de moderação e comandos']]){
 const img=path.join(dir,name);if(fs.existsSync(img)&&fs.statSync(img).size<=5*1024*1024){try{await sock.sendMessage(jid,{image:fs.readFileSync(img),caption});count++;}catch(e){console.error('Catálogo mídia:',e.message);}}}
 if(!count)await send('Veja a demonstração do site pelo link acima. As capturas do painel podem ser enviadas pelo responsável no atendimento.');
 await send('📌 *Próximo passo*\n\n'+(['grupo','comunidade'].includes(choice)?'Solicite o teste gratuito de 5 dias ou a contratação.':'Solicite informações sobre a entrega e instalação dos arquivos.')+'\n\n.contratar — falar com responsável\n'+(['grupo','comunidade'].includes(choice)?'.teste — solicitar teste gratuito\n':'')+'.voltar — escolher outro plano\n.cancelar — encerrar.');
 persist({...s,choice,stage:'decision'});return true;
 }
 if(s.stage==='decision'){
 if(!['contratar','teste'].includes(k)||k==='teste'&&!['grupo','comunidade'].includes(s.choice)){await send('Digite .contratar para solicitar atendimento, .voltar para trocar de plano ou .cancelar para encerrar.');persist(s);return true;}
 const intent=k==='teste'?'Teste gratuito':'Contratação';const leadId=randomUUID().slice(0,8);
 const leadFile=path.join(authDir,'commercial-leads.json');const leads=load(leadFile);
 leads[leadId]={id:leadId,jid,source:s.source,plan:s.choice,intent,createdAt:new Date().toISOString()};save(leadFile,leads);
 let notified=false;try{await sock.sendMessage(owner,{text:'📥 *NOVO CONTATO COMERCIAL*\nID: '+leadId+'\nOrigem: '+s.source+'\nPlano: '+plans[s.choice].title+'\nInteresse: '+intent+'\nContato: '+jid+'\nValor: '+plans[s.choice].price+'\n\nResponda ao cliente diretamente.'});notified=true;}catch(e){console.error('Comercial: lead salvo, aviso não enviado:',e.message);}
 await send(notified?'✅ Solicitação enviada ao responsável! Ele dará continuidade ao atendimento. Seu protocolo: '+leadId+'.':'✅ Solicitação registrada. Seu protocolo: '+leadId+'. O aviso automático está indisponível; se necessário, fale com o responsável pelo site.');
 persist(null);return true;
 }
 return false;
 }catch(e){console.error('[Comercial] Falha:',e.stack||e.message);try{await sock.sendMessage(jid,{text:'Não consegui iniciar ou continuar o atendimento. Tente .iniciar novamente.'});}catch{}return true;}finally{resolve();if(locks.get(jid)===next)locks.delete(jid);}
}
