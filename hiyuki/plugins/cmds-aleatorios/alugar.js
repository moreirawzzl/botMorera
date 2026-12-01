module.exports={name:'alugar',description:'Mostra os planos de aluguel e o teste gratuito do Paneleiro.',async execute(c){
 if(!c.isGroup)return;
 const text=['╭─ 💜 *ALUGUE O BOT PANELEIRO*','╰────────────────','',
 '👥 *PLANO GRUPO — R$ 20/mês*','• Bot hospedado para um grupo de WhatsApp.','• Painel Meu Paneleiro, comandos, jogos e figurinhas.','• Personalização, moderação e limites por membro.','',
 '🏘️ *PLANO COMUNIDADE — R$ 40/mês*','• Bot para os grupos da comunidade contratada.','• Configurações individuais por grupo e estatísticas.','',
 '🎁 *Teste gratuito de 5 dias*','Disponível mediante liberação da equipe.','',
 '🌐 Site: https://site-bot-kappa.vercel.app/','📲 Contratação: https://wa.me/5511978912732','',
 'Fale com nossa equipe para contratar ou solicitar o teste.'].join('\n');
 return c.reply(text);
}};
