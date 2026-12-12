# Inventário de envios WhatsApp — BOT Paneleiro

Data: 2026-12-12
Branch: hardening-anti-queda

A busca por `sendMessage` retornou 68 arquivos no repositório; a busca por `relayMessage` retornou 5. A lista abaixo inclui os arquivos de produção, os testes com sockets simulados e a documentação que também contém o termo. Arquivos de teste/documentação não representam envio de produção.

## Arquivos com referência a sendMessage

- `bot.mjs`
- `commercial.mjs`
- `player-bridge.mjs`
- `admin-direct-message.mjs`
- `hiyuki/arquivos/js/foto.js`
- `private-feedback.mjs`
- `hiyuki/plugins/admin/admin.js`
- `hiyuki/plugins/dono/addaura.js`
- `hiyuki/plugins/admin/marcar.js`
- `hiyuki/plugins/midias/tomp3.js`
- `hiyuki/plugins/admin/apagar.js`
- `hiyuki/plugins/resenha/ship.js`
- `hiyuki/plugins/resenha/casal.js`
- `hiyuki/plugins/admin/hidetag.js`
- `hiyuki/arquivos/js/moderacao.js`
- `hiyuki/plugins/dono/tiraraura.js`
- `hiyuki/arquivos/js/chamada.js`
- `hiyuki/plugins/resenha/rankaura.js`
- `AUDITORIA.md`
- `hiyuki/arquivos/js/feedbackDono.js`
- `hiyuki/plugins/resenha/roubaraura.js`
- `command-reactions.mjs`
- `hiyuki/plugins/midias/roubar.js`
- `hiyuki/plugins/dono/distribuiraura.js`
- `hiyuki/plugins/admin/addpontocorno.js`
- `hiyuki/plugins/resenha/quemprovavel.js`
- `paneleiro.mjs`
- `hiyuki/plugins/admin/tirarpontocorno.js`
- `hiyuki/arquivos/js/paneleiro-desenho.js`
- `hiyuki/plugins/cmds-aleatorios/corno.js`
- `hiyuki/plugins/admin/promover.js`
- `hiyuki/arquivos/js/arquivosProdutivos.js`
- `call-guard.mjs`
- `hiyuki/plugins/cmds-aleatorios/pergunta.js`
- `hiyuki/plugins/cmds-aleatorios/tribunal.js`
- `hiyuki/plugins/cmds-aleatorios/provavel.js`
- `hiyuki/arquivos/js/agenda.js`
- `hiyuki/plugins/cmds-aleatorios/rankcorno.js`
- `hiyuki/plugins/cmds-aleatorios/votarideia.js`
- `hiyuki/plugins/admin/bemvindo.js`
- `hiyuki/plugins/admin/rebaixar.js`
- `extras.mjs`
- `hiyuki/plugins/dono/premium.js`
- `hiyuki/arquivos/js/trucoPaulista.js`
- `welcome-service.mjs`
- `hiyuki/plugins/downloads/tt.js`
- `hiyuki/plugins/cmds-aleatorios/perfil.js`
- `hiyuki/arquivos/js/auraDesafios.js`
- `hiyuki/arquivos/js/velha.js.bak`
- `hiyuki/arquivos/js/musicas.js`
- `hiyuki/arquivos/js/velha.js`
- `hiyuki/plugins/cmds-aleatorios/figfrase.js`
- `hiyuki/arquivos/js/blackjack.js`
- `hiyuki/plugins/cmds-aleatorios/menu.js`
- `hiyuki/plugins/admin/amigosecreto.js`
- `hiyuki/plugins/cmds-aleatorios/colecaofig.js`
- `test/welcome.test.mjs`
- `test/shared-db.test.mjs`
- `test/commercial.test.mjs`
- `test/private-feedback.test.mjs`
- `test/command-reactions.test.mjs`
- `test/admin-direct-message.test.mjs`
- `test/corno-remove.test.mjs`
- `test/moderation-calls.test.mjs`
- `test/owner-command-plugins.test.mjs`
- `test/amigosecreto.test.mjs`
- `test/blackjack-split.test.mjs`
- `test/paneleiro-novidades.test.cjs`

## Arquivos com referência a relayMessage

- `bot.mjs`
- `hiyuki/plugins/midias/roubar.js`
- `call-guard.mjs`
- `hiyuki/plugins/admin/statusgrupo.js`
- `AUDITORIA.md`

## Categorias funcionais identificadas

- **Runtime e respostas:** respostas de comandos, avisos privados, atendimento, feedback, IA, reações, respostas de erro e operações do painel.
- **Moderação e grupo:** avisos/remoções, chamadas, status do grupo, boas-vindas e despedidas.
- **Agenda:** lembretes de texto e evento interno `gartic-finish`.
- **Mídia:** Auto Sticker, `figaudio`, sticker/roubar, downloads, transcodificação e envio de mídia.
- **Jogos e economia:** Gartic, Truco, Velha, Blackjack, desafios Aura, ranking e plugins de resenha.
- **Plugins administrativos/dono:** marcação, hidetag, apagar, promoção/rebaixamento, operações Aura, sorteios e campanhas.

## Caminho de transporte

O runtime captura os métodos nativos do socket uma única vez e entrega as funções à outbox. O socket expõe adaptadores compatíveis para que os módulos Hiyuki/plugins existentes não precisem mudar suas assinaturas. Portanto, as chamadas legadas `sock.sendMessage` e `sock.relayMessage` passam pela fila serializada em runtime; os métodos nativos não são invocados diretamente por esses módulos.

O teste estático em `test/outbox-static.test.mjs` protege a ligação entre transporte nativo, outbox e `getMessage`, falhando se o runtime passar a chamar os transportes nativos fora do adaptador. Os testes de `outbox.mjs` cobrem concorrência 1, jitter, limites por conversa, pausa em 429, cache de 500 mensagens/10 minutos e transformação de sticker.
