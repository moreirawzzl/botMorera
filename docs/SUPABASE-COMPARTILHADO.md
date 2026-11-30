# Banco compartilhado (Moreira + Andrade)
Projeto existente: https://supabase.com/dashboard/project/dwpuetfbyuypkvhemozt. Migração cloud paneleiro_shared_database_v1 aplicada. Não cria outro projeto e não contrata plano. O modo local continua padrão até importação explícita.
 
## Passo único de migração
1. Pare **ambos** os bots (inclusive outras instâncias e o BAT). Faça backup local. No CMD do Moreira, na pasta do bot, execute git pull --ff-only origin main e npm run db:shared:import. Não execute importador no PC do Andrade.
2. Dashboard Supabase > Project Settings > API Keys: copie a publishable key (ou anon legada) e a service_role legada somente para o prompt local. A service_role não deve ser compartilhada ou gravada no .env. Caso o dashboard não disponibilize a chave legada, interrompa e adapte o fluxo administrativo em vez de trocar por uma chave desconhecida.
3. O importador verifica os quatro JSONs obrigatórios e inclui, se presentes, blackjack, desafios e entretenimento, cria cópia fora do repositório, cria duas contas técnicas distintas e importa uma única vez. Não apaga nem soma o banco Andrade. A configuração .env do Moreira recebe as variáveis compartilhadas, e .env.andrade-shared contém apenas as cinco variáveis de Andrade. Transfira-o por meio privado; Andrade deve atualizar a própria .env (preservando configurações do painel). Não usar a conta de Moreira nas duas instalações. Guarde as credenciais privadas, e não poste arquivos ou QR codes.
4. Em ambos, execute npm run db:shared:check. Só então reinicie os BATs. Não rode uma instância antiga que ainda use o armazenamento local. Não apague os arquivos originais até validar; eles deixam de ser fonte para os módulos migrados.
 
## Teste
- Consulte .rankaura, .ranking, .rankcorno e .rankgrupo nas duas sessões.
- Execute uma alteração pequena de aura em um grupo de teste, confira a mesma pontuação pela outra sessão e devolva a alteração.
- Teste uma mensagem recebida em ambas: o ranking deve contar apenas uma vez. Comandos de módulos compartilhados são deduplicados; o modo ambos não garante duas respostas desses comandos.
- Desconecte a internet do banco e confira que o comando compartilhado não grava em arquivos locais.
- Teste partidas em andamento e apostas virtuais (sem valor financeiro). Há estado de jogos adicional que permanece local; não trate esta versão como sincronização completa de todos os módulos.
 
## Limites e segurança
A sincronização usa HTTPS, usuários técnicos autenticados, RLS com allowlist, lease com fencing e commit atômico. As duas contas são operadores confiáveis com acesso compartilhado aos dados, não usuários finais. O lease é global e expira em 90s; comandos demorados ou indisponibilidade podem falhar sem confirmação. Mensagens de resposta são enfileiradas e enviadas após commit; falha de entrega não desfaz estado. O ranking de mensagens usa deduplicação no PostgreSQL; falhas de rede durante contagem podem perder uma observação, não há fila de recuperação nesta versão. Dados de roteamento por grupo, credenciais WhatsApp, permissões locais, outros jogos e configurações não foram migrados. Não habilitar modo produção sem testes reais nos dois PCs. As tabelas de recibos precisam de política de retenção e os snapshots globais podem ficar grandes: monitorar tamanho, latência e quota gratuita. Não usar Supabase para executar Baileys continuamente.
 
Se o importador falhar após criar .env.*-shared, NÃO execute novamente nem apague contas/tabelas automaticamente: confirme a flag imported no painel e recupere as configurações já geradas. Não use service_role em execução normal.
