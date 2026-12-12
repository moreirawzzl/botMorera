# AUDITORIA.md — BOT Paneleiro

Data da auditoria: 2026-12-12  
Repositório: `moreirawzzl/botMorera`  
Branch auditada: `main`  
Escopo: leitura estática do código versionado, com foco no runtime Baileys, supervisor, fluxo de mensagens, figaudio, eventos de grupo e configuração. Esta auditoria precede qualquer alteração de código.

> Limitação: a leitura foi feita pela API do GitHub. Não foi possível executar `npm audit`, instalar dependências, iniciar o bot ou simular eventos nesta etapa. Portanto, vulnerabilidades transitivas, comportamento real da hospedagem e estado da sessão em produção permanecem não verificados. Os números de linha abaixo correspondem à revisão auditada e podem mudar após alterações.

## 1. Dependências e Baileys

- `package.json:12-19` e `package-lock.json:6-20`: dependência fixada em `@whiskeysockets/baileys@7.0.0-rc14` (release candidate, não versão estável).
- O lockfile fixa a mesma versão.
- **npm audit: não executado**. Deve ser executado em ambiente com Node/npm e acesso ao registry antes de decidir atualizações.
- Não atualizar Baileys sem testar a API usada pelo projeto, especialmente `prepareWAMessageMedia`, `relayMessage`, eventos de conexão e o payload customizado de figaudio.

## 2. Pontos de envio e mensagens sem comando

### Runtime principal (`bot.mjs`)

- `154`: `responderTexto()` chama `sock.sendMessage`.
- `235`: envio automático de figurinha no caminho Auto Sticker.
- `314`: envio de figurinha com áudio via `sock.relayMessage`.
- `362-370`: wrappers de `sendMessage` e `relayMessage`; não são uma fila central, apenas verificam a sessão/grupo.
- `391`, `409`, `412`: respostas automáticas do processamento/fila figaudio.
- `526`: aviso automático no privado para mensagens que não são comandos.
- `542-543`: mensagens do fluxo de atendimento humano.
- `557`: aviso para comandos de troca de sessão antigos.
- `609`: exclusão de mensagem restrita (operação de moderação).
- `630`: tratamento de erro de comando com resposta ao usuário.
- `619`, `621`, `635`, `667`, `676`: avisos/respostas de política, comando e cooldown.
- `106`: `sock.groupLeave()` solicitado pelo painel; é uma ação de grupo, não envio de texto.
- `712`: evento de participantes delegado ao handler, que recebe `boasVindas`.

**Envios sem comando confirmados pelo código:**
- Auto Sticker: `bot.mjs:560-586` processa imagens/vídeos enviados em grupos e pode enviar figurinha sem comando, se habilitado no grupo.
- Aviso de privado: `bot.mjs:521-527` responde a mensagens comuns não reconhecidas em determinadas condições, com cooldown de cinco minutos.
- Atendimento: `bot.mjs:538-544` processa texto livre em conversa ativa e pode responder/encaminhar.
- IA: `bot.mjs:546-553` registra texto livre quando IA está habilitada; há respostas em contexto de conversa/menção e resposta a mensagem da IA em `589-600`.
- Mensagens de boas-vindas/despedida: o handler de participantes recebe a função `boasVindas` em `bot.mjs:706-712`; `welcome-service.mjs:60-68` implementa envio em eventos de entrada/saída. O envio é condicionado às configurações, mas existe.
- Agenda: `bot.mjs:126` chama `agenda.entregar(ativo)` a cada 15 segundos; o que é enviado depende da implementação e dos dados da agenda.

### Outros pontos a auditar na implementação

- O projeto tem módulos/plugins adicionais e chamadas de envio fora de `bot.mjs`. A lista acima é a enumeração dos pontos encontrados nos arquivos centrais lidos nesta primeira passada, não uma garantia de inventário exaustivo de todos os plugins.
- Não foi identificado `groupAcceptInvite` nem `updateProfile*` nos trechos centrais examinados.
- A futura migração para outbox precisa cobrir também os módulos e plugins, não apenas substituir as chamadas de `bot.mjs`.

## 3. Timers e loops

- `bot.mjs:84`: status do painel a cada 15 s.
- `bot.mjs:92`: atualização de inventário do painel a cada 30 s.
- `bot.mjs:126`: verificação/entrega da agenda a cada 15 s.
- `bot.mjs:348`: timer de reconexão.
- `bot.mjs:49`: launcher mantém processo vivo com timer longo.
- `bot.mjs:188`: timeout de leitura/validação de mídia.
- `bot.mjs:178`: espera de 1,2 s em retry de transferência de mídia.
- `supervisor.mjs:50`: timeout de verificação pós-atualização; `39` e `94` timers de encerramento/kill.
- A existência de timer não significa necessariamente spam, mas a agenda pode produzir envios automáticos e precisa ser avaliada separadamente.

## 4. Conexão e reconexão

- `bot.mjs:355-358`: cria socket usando `useMultiFileAuthState` (ou cloud auth) e `makeWASocket`.
- Não foram encontrados, na criação do socket (`358`), ajustes explícitos para `markOnlineOnConnect: false`, `syncFullHistory: false`, `cachedGroupMetadata` ou `getMessage`.
- `bot.mjs:424-475`: trata `connection.update`.
- `457-460`: `connectionReplaced` e `loggedOut` não agendam reconexão automática — comportamento correto já existente.
- `462-471`: erro 405 recebe uma tentativa especial; demais códigos usam atraso exponencial limitado a cinco minutos. O contador zera após conexão estável por dez minutos (`453`).
- Falta política explícita para `badSession`, `multideviceMismatch`, `restartRequired`, desconhecidos e pausa longa após N falhas.
- Log atual registra código (`455-456`), mas não persiste motivo completo/últimos eventos.
- `bot.mjs:495-500`: aceita `notify` e também pode aceitar evento diferente de `notify` se timestamp/conexão permitirem; isso é mais amplo que o requisito de apenas `notify`.
- `694-695`: processa `messages.upsert` e também `messaging-history.set`; histórico pode ser encaminhado ao processador e precisa ser isolado de comandos para evitar backlog.
- O filtro de mensagem antiga usa janela de 45 s em `494` para `timestampRecente`, mas `notify` é tratado como evento ao vivo independentemente de timestamp em `497-498`. Assim, não há garantia geral de descartar todo backlog acima de 60 s.

## 5. Sessão e instância única

- Sessão local em `auth/` (`bot.mjs:56-67`); pode usar subpastas `aparelho-*` quando há novo pareamento.
- Alternativa de autenticação em nuvem: `cloudAuth` quando habilitada (`bot.mjs:345-356`).
- `creds.update` chama `saveCreds()` (`420`).
- Não foi encontrado lock file/PID para impedir duas instâncias locais com a mesma sessão.
- `.gitignore:1-6` ignora `auth/`, logs e `.env`; não há regra explícita para diretório `backups/`.
- Não foi identificada rotina de backup rotativo da pasta de autenticação.
- A seleção de sessão é gravada por arquivo temporário + rename em `bot.mjs:427-430`; isso não prova que todos os arquivos de credenciais sejam gravados atomicamente pela implementação de auth.

## 6. Supervisor e inicialização

- `package.json:7`: `npm start` inicia `supervisor.mjs`.
- `bot.mjs:47-50`: se iniciado diretamente sem `BOT_SUPERVISED=1`, importa o supervisor e mantém o launcher vivo.
- `supervisor.mjs:42-47`: inicia worker filho.
- `supervisor.mjs:73-90`: em determinadas condições reinicia após 1,2 s ou 5 s; não há janela de crash-loop geral nem pausa de 15 min.
- `supervisor.mjs:94`: trata SIGINT/SIGTERM e encerra filho.
- Não foram encontrados handlers explícitos de `uncaughtException` e `unhandledRejection` no supervisor.
- O lançador Astral está em `astral/supervisor.mjs`; mantém o caminho externo `/home/container/supervisor.mjs` apontando para `bot-paneleiro/supervisor.mjs` e faz atualização fast-forward da branch `main`. Não alterar esse contrato de inicialização.

## 7. Grupos e metadados

- `bot.mjs:697-712`: escuta `groups.update`, `groups.upsert` e `group-participants.update`.
- `groups.update` invalida cache de moderação, mas não registra um histórico próprio de saída/remoção do bot.
- O evento de participantes passa pelo handler de grupo; não há inventário persistente completo de último evento por grupo no runtime examinado.
- `paneleiro.mjs` chama `sock.groupMetadata(from)` para validar permissões e obter participantes em diversos fluxos; exemplos em `groupCommandAllowed` e `comandoBase`. Não foi encontrado `cachedGroupMetadata` na configuração do socket.
- Não foi encontrada allowlist `ALLOWED_GROUPS` nem limite global de grupos no socket principal.
- Não foi encontrada tentativa automática de reentrar em grupo no código central lido; a saída via painel é explícita (`bot.mjs:96-109`).

## 8. FFmpeg, filas e temporários

- `bot.mjs:127`: existe fila de processamento `fila`, mas ela também agrega Auto Sticker e figaudio; não há configuração explícita de concorrência/timeout global para jobs.
- `bot.mjs:373-417`: fila serial para pedidos figaudio.
- `bot.mjs:209-321`: cria pasta temporária por processamento e remove no `finally` (`319-321`).
- `bot.mjs:560-586`: Auto Sticker tem limite de pendências por grupo/processamento (`autoPending<3`) e cooldown de 4 s por grupo, mas executa sem comando.
- `paneleiro.mjs` também cria pasta temporária e remove em `finally` no fluxo de mídia.
- O limite de figaudio por pessoa está em `figaudio-limit.mjs`; a mensagem em `bot.mjs:676` informa um pedido por pessoa a cada dois minutos. É necessário preservar essa funcionalidade durante qualquer mudança.
- Não foi verificado limite completo de bytes/duração em todos os caminhos de mídia nem timeout de cada processo ffmpeg.

## 9. Logs e observabilidade

- O logger Pino do Baileys está configurado como `silent` em `bot.mjs:73`.
- Existem logs de conexão, erro e processamento, mas não health file estruturado nem resumo de envios por hora/dia.
- `bot.mjs:455-456` registra código de desconexão, sem motivo persistente detalhado.
- Há integração de status/inventário do painel, mas não substitui health/telemetria de conexão.
- Não foi encontrado comando de dono `!status` com fila, uptime, contadores e histórico de desconexões.

## Hipóteses prováveis para o ban e para a queda dos 2 grupos

1. **Mensagens automáticas fora de comando — confirmada pelo código.** Auto Sticker, aviso no privado, atendimento, IA e boas-vindas podem gerar respostas sem comando explícito, conforme configurações e contexto.
2. **Volume de mensagens sem uma outbox global — confirmada pelo código.** Há diversos caminhos diretos de envio e relay; não existe limite global unificado de frequência.
3. **Uso de Baileys não oficial — confirmada pelo código.** O pacote é uma implementação não oficial da API WhatsApp Web; não há garantia de estabilidade/aceitação pela plataforma.
4. **Duas instâncias usando a mesma sessão — suposição.** Não há lock local; a possibilidade existe, mas não há log de produção que confirme que ocorreu.
5. **Rate limit por chamadas repetidas a metadados de grupo — confirmada pelo código quanto à ausência de cache no socket; impacto no incidente é suposição.** Há chamadas a `groupMetadata` em fluxos de permissão.
6. **Reconexão/backlog ou repetição de ações após instabilidade — suposição.** Há processamento de histórico e aceitação de alguns eventos que não são `notify`; não há evidência de que isso tenha ocorrido nos dois grupos.
7. **Remoção por administrador, denúncia ou saída do grupo — suposição.** O repositório não contém logs do WhatsApp/administradores que permitam identificar a causa real dos dois grupos.

## Próximas ações antes da implementação

1. Executar `npm ci`, `npm audit` e a suíte `npm test` em ambiente de execução.
2. Fazer inventário exaustivo das chamadas de envio em todos os plugins e módulos antes de centralizá-las.
3. Implementar em mudanças pequenas, preservando o fluxo/qualidade/limite de 10 s do `!figaudio` e o caminho do supervisor Astral.
4. Testar em ambiente controlado antes de atualizar/reiniciar a instância de produção.


## Atualização da Etapa 1 — branch hardening-anti-queda

- O recebimento foi restringido a eventos `messages.upsert` do tipo `notify`, com timestamp obrigatório dentro de `IGNORE_OLDER_THAN_SEC` (padrão 60 s). Eventos `append` e `messaging-history.set` não entram no processador de comandos; o evento de histórico pode atualizar contatos, sem executar comandos nem enviar mensagens.
- O socket desativa presença automática e sincronização completa do histórico. `getMessage` retorna `undefined`, pois o runtime auditado não mantém um armazenamento geral de mensagens para recuperação de payload citado; não foi inventado um histórico local.
- Metadados de grupo passam por cache TTL compartilhado pelo método `sock.groupMetadata` (incluindo o uso em `paneleiro.mjs`) e pela opção `cachedGroupMetadata` do Baileys. Eventos de atualização/participantes invalidam a entrada correspondente.
- Desconexões são registradas em `data/health.json`, com código, motivo e até dez eventos. Há decisões explícitas para loggedOut, connectionReplaced, badSession, multideviceMismatch e restartRequired, backoff com jitter e pausa após falhas consecutivas.
- Uma trava local com PID impede segunda instância usando o diretório de dados. Sessões Cloud continuam também protegidas pelo lock distribuído já existente.
- `.gitignore` ignora `data/` e `backups/`.

**Validação:** o GitHub Actions executou a suíte em Windows e Ubuntu. Os seis testes novos da Etapa 1 passaram em ambos os sistemas. A suíte geral teve 1 falha preexistente e não relacionada em `test/paneleiro-novidades.test.cjs:50` (o teste acessa `draw.bank`, que não é exportado por `paneleiro-desenho.js`); os demais testes passaram: Windows 252 aprovados, 1 falha e 5 ignorados; Ubuntu 254 aprovados, 1 falha e 3 ignorados. A etapa não deve ser considerada integralmente verde até essa falha de baseline ser resolvida ou formalmente isolada. O FFmpeg não estava disponível nos runners, então os testes reais de mídia foram ignorados.


## Agenda automática e preservação do encerramento do Gartic (12/12/2026)

A agenda possui dois tipos de entrega distintos:

- **Lembretes de texto (`.agendar`)**: o comando grava a conversa/JID de origem, horário de Brasília e texto. Quando vence, o bot envia o texto somente para a mesma conversa que solicitou o agendamento (grupo ou privado), e remove o item após a entrega confirmada.
- **Evento interno `gartic-finish`**: o torneio Gartic agenda esse evento para o grupo que iniciou a partida e para o prazo da rodada/partida. Ao vencer, `finishScheduled` confere novamente ID, estado e deadline do jogo e publica o encerramento no grupo original: campeão, pontuação, prêmio e ranking final; se ninguém pontuou, publica o encerramento sem vencedor. O pagamento é creditado ao vencedor antes da mensagem final.

`AGENDA_ENABLED=false` suspende apenas lembretes comuns e mantém os itens pendentes no arquivo, sem apagá-los. O evento interno `gartic-finish` é uma exceção deliberada: continua sendo executado mesmo com a agenda geral desligada, para não deixar torneios ativos sem encerramento nem prêmio. Outros tipos internos não são executados enquanto a flag estiver desligada até receberem uma exceção documentada e testada.


## Etapa 2 — inventário de envios e centralização (12/12/2026)

### Inventário estático

A busca de referências `sendMessage` retornou 68 arquivos (incluindo testes e documentação); `relayMessage` retornou 5 arquivos. Os caminhos de runtime/plugin encontrados incluem:

- Runtime e integrações: `bot.mjs`, `commercial.mjs`, `player-bridge.mjs`, `admin-direct-message.mjs`, `private-feedback.mjs`, `extras.mjs`, `paneleiro.mjs`, `command-reactions.mjs`, `call-guard.mjs`, `welcome-service.mjs`.
- Módulos Hiyuki: `hiyuki/arquivos/js/foto.js`, `moderacao.js`, `chamada.js`, `feedbackDono.js`, `paneleiro-desenho.js`, `arquivosProdutivos.js`, `agenda.js`, `trucoPaulista.js`, `auraDesafios.js`, `musicas.js`, `velha.js`, `blackjack.js`.
- Plugins admin: `admin.js`, `addaura.js`, `marcar.js`, `apagar.js`, `hidetag.js`, `tiraraura.js`, `addpontocorno.js`, `tirarpontocorno.js`, `promover.js`, `bemvindo.js`, `rebaixar.js`, `amigosecreto.js`.
- Plugins dono: `addaura.js`, `tiraraura.js`, `distribuiraura.js`, `premium.js`.
- Plugins de mídia: `tomp3.js`, `roubar.js`, `tt.js`.
- Plugins de resenha/jogos: `ship.js`, `casal.js`, `rankaura.js`, `roubaraura.js`, `quemprovavel.js`, `corno.js`, `trucoPaulista.js`, `velha.js`, `blackjack.js`, `figfrase.js`, `menu.js`, `perfil.js`, `pergunta.js`, `tribunal.js`, `provavel.js`, `rankcorno.js`, `votarideia.js`, `colecaofig.js`.
- Outros módulos/plugins: `statusgrupo.js` (relay), `chamada.js`, `agenda.js`, `welcome-service.mjs`.

A busca também encontrou chamadas nos testes de `welcome`, `shared-db`, `commercial`, `private-feedback`, `command-reactions`, `admin-direct-message`, `corno-remove`, `moderation-calls`, `owner-command-plugins`, `amigosecreto`, `blackjack-split` e `paneleiro-novidades`; esses mocks não são transporte de produção. O arquivo de backup `velha.js.bak` também aparece na busca, mas não é carregado pelo runtime.

### Política da outbox

O socket recebe uma outbox única por instância. Os métodos públicos compatíveis `sock.sendMessage` e `sock.relayMessage` delegam para a mesma fila serial; o transporte nativo é capturado uma única vez na inicialização e passado à outbox. Isso permite que os módulos/plugins legados mantenham a assinatura Baileys, sem contornar a fila. O limite de sessão/grupo e a transformação de figurinhas de marca continuam aplicados no adaptador.

- Concorrência: 1 envio por socket.
- Intervalo: jitter de 250–650 ms entre envios, configurável.
- Limites por JID: 120 envios/hora e 500/dia, configuráveis.
- Rate-overlimit/HTTP 429: pausa global da fila por 15 min por padrão, ou pelo Retry-After válido.
- Cache: até 500 mensagens enviadas, TTL 10 min, indexadas por JID + ID; o callback Baileys `getMessage` consulta esse cache.
- A fila rejeita explicitamente mensagens quando o limite por conversa é excedido; não descarta silenciosamente.
- A fila e o cache são em memória e reiniciam junto com o processo.

**Preservação:** o Auto Sticker e `figaudio` continuam usando o mesmo fluxo de mídia e a fila central; o conteúdo do sticker ainda passa pela marca. A moderação e o atendimento continuam com os mesmos métodos/assinaturas, agora delegados ao adaptador. O `relayMessage` do caminho de figurinha sonora também passa pela outbox.

**Limite da verificação estática:** os módulos ainda chamam a API compatível `sock.sendMessage`/ `sock.relayMessage`; em runtime esses métodos são adaptadores da outbox, não transportes nativos. O teste estático deve proteger o ponto único de captura/chamada do transporte nativo e a configuração de `getMessage`. Para uma futura migração de cada plugin para uma API explícita `sock.outbox.sendMessage`, será necessário ajustar os mocks dos testes de unidade junto com os chamadores.


Inventário completo de referências a `sendMessage`/`relayMessage` e categorias de envio: [`docs/INVENTARIO-ENVIOS.md`](./docs/INVENTARIO-ENVIOS.md).
