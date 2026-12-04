# BOT Paneleiro — regra permanente de comandos

Ao criar ou alterar comandos do bot WhatsApp, mantenha a reação na mensagem que disparou o comando. A confirmação visual é obrigatória para todo comando aceito ao vivo, inclusive atalhos, comandos personalizados e novos plugins.

- O ingresso em `bot.mjs` usa `command-reactions.mjs` para escolher uma reação temática e mantê-la após a execução.
- Não limpe a reação ao terminar. Não envie reações automáticas para mensagens comuns, histórico, usuários bloqueados ou comandos não autorizados pelo ingresso.
- Se um novo comando tiver uma categoria temática, acrescente seu nome e aliases ao mapa de reações. O fallback é 🤖.
- Plugins podem atualizar a reação com `ctx.reagir(emoji)`; não precisam enviar uma segunda confirmação manual. Uma falha ao reagir nunca deve interromper a execução.
- Teste o comportamento quando modificar o fluxo de comandos. A reação padrão é confirmação de recebimento, não uma afirmação de sucesso.
