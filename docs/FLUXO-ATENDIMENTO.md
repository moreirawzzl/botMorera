# Fluxo de atendimento

O comando `.atendimento` (também `.suporte`) inicia uma conversa privada com opções de suporte, vendas, agendamento e perguntas frequentes. O fluxo só responde mensagens de texto em uma conversa que foi iniciada pelo comando; ele não escuta mensagens comuns em grupos nem libera outros comandos privados.

## Transferência para atendentes

Configure `BOT_HUMAN_SUPPORT_JID` no ambiente do bot com o JID do grupo de atendentes, por exemplo `120363000000000000-1234567890@g.us`. O grupo precisa existir e o bot precisa conseguir enviar mensagens nele. Sem um JID válido, o bot informa que a transferência não está disponível e não envia o resumo.

Antes de encaminhar, o bot mostra o resumo coletado e pede autorização explícita. Só a opção `1` envia ao grupo o número/contato disponível no WhatsApp, a categoria e o resumo. A opção `2` descarta os dados da conversa. O bot não salva o conteúdo em disco; a conversa ativa fica apenas na memória do processo por até 30 minutos. Depois da transferência, a conversa fica em silêncio por até 24 horas, ou até a pessoa iniciar `.atendimento` novamente.

Não peça nem encaminhe senhas, códigos de acesso ou dados de pagamento. O atendimento não confirma agendamentos: um atendente precisa responder e confirmar o horário.

## Perguntas frequentes

Edite `hiyuki/arquivos/json/atendimento-faq.json` com até 10 perguntas e respostas aprovadas pela equipe:

```json
[
  {
    "question": "Como faço para falar com a equipe?",
    "answer": "Escolha a opção 5 no menu de atendimento."
  }
]
```

Cada pergunta pode ter até 240 caracteres e cada resposta até 1000. Se o arquivo estiver vazio ou inválido, o bot avisa que a FAQ não foi configurada e oferece encaminhar a pergunta para atendentes, sempre pedindo consentimento antes de compartilhar.

## Comandos

- `.atendimento` ou `.suporte`: inicia ou reinicia o menu.
- `.atendimento cancelar`: encerra o fluxo ativo.
- Durante o fluxo, `menu` volta ao início e `cancelar` ou `0` encerra.
