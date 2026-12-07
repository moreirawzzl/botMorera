# Moderação de grupos

## Antilink

Ative ou consulte com `.antilink on/off`. Com a proteção ligada, links em mensagens comuns são apagados. A primeira e a segunda ocorrência recebem aviso; na terceira infração, a pessoa é removida. A contagem fica salva em `hiyuki/database/moderacao.json` e zera após 24 horas sem novos links.

Links em comandos reconhecidos que aceitam URLs compatíveis continuam disponíveis, como `.fig`/`.figaudio`, `.tt`, `.play`/`.youtube` e `.spotify`. O antilink continua ativo para links usados em comandos desconhecidos ou formatos que o comando não aceita. Antiflood e membros silenciados continuam valendo mesmo quando a mensagem contém um comando.

Após uma remoção feita pelo antilink, antiflood ou `.ban`, o bot tenta enviar uma mensagem privada com o motivo conhecido e orienta a pessoa a explicar o contexto usando `.feedback`. Esse comando envia a mensagem e o identificador ao responsável configurado pelo bot; se o WhatsApp bloquear a mensagem privada, a remoção no grupo continua concluída.

## Regras enviadas na entrada

Toda pessoa adicionada recebe no grupo as regras escritas em `.regras` e o estado atual de antilink, antiflood e antitodos. Se a mensagem personalizada de entrada estiver desligada, o bot envia apenas um aviso curto seguido das regras. A opção `.bemvindo` continua controlando o texto personalizado e as mensagens de saída.

- `.antiflood on/off`: remove quem atingir a sétima mensagem em até 8 segundos.
- `.antitodos on/off`: apaga mensagens que mencionam todos os membros.
- `.regras definir texto`: acrescenta uma regra escrita; `.regras editar texto` substitui o texto atual.
