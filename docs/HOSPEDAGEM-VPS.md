# Hospedagem contínua do Paneleiro — preparação
A configuração compose.vps.yaml é uma preparação para uma VPS Linux com Docker Compose. Não há VPS contratada, provisionada ou testada nesta etapa. O Supabase é banco, não host do processo Baileys.
 
## Antes de iniciar
- Faça backup privado das sessões e dos arquivos JSON. Não envie auth/, QR, .env ou credenciais pelo GitHub.
- Não rode a mesma sessão WhatsApp em dois hosts simultaneamente. Para transferência, pare a instância anterior antes de parear a nova; verifique os dispositivos vinculados no telefone.
- O armazenamento comercial continua local no código atual. NÃO ative o perfil second-session em produção antes de concluir a migração para banco compartilhado e validar o roteamento por grupo e idempotência. Os volumes são separados justamente para não sobrescrever arquivos concorrentes.
- A instância principal começa com volumes novos; não substitui a migração dos dados Moreira. Para preservar os dados antigos, prepare a importação antes de usar com clientes/grupos reais.
- O Dockerfile existente executa bot.mjs diretamente. Não inclui o supervisor de atualização por Git ou o agente de painel; atualize por rebuild controlado. Avalie funcionalidades dependentes de FFmpeg/outros binários antes de liberar.
 
## Preparação no servidor
Com Docker Engine e Compose instalados, clone o repositório e crie arquivos .env.moreira e .env.andrade a partir de .env.example, sem compartilhar chaves de sessão nem segredos. Limite a leitura dos arquivos ao administrador. Os envs são ignorados pelo Git.
 
```sh
cp .env.example .env.moreira
cp .env.example .env.andrade
chmod 600 .env.moreira .env.andrade
docker compose -f compose.vps.yaml config --quiet
docker compose -f compose.vps.yaml build
```
 
Em ambiente de teste, somente após backup e desligamento da instância anterior:
 
```sh
docker compose -f compose.vps.yaml up -d moreira
docker compose -f compose.vps.yaml logs -f --tail=100 moreira
```
 
O QR é informação sensível: visualize apenas no terminal privado e use o aparelho correto. O container reinicia em falhas, e os volumes persistem em reinícios. Se WhatsApp desvincular a sessão, será necessário novo pareamento; restart não garante disponibilidade absoluta. Não use comandos artificiais ou spam para manter processos ativos.
 
Para atualizar o código, faça backup, revise o diff, execute git pull --ff-only, rebuild e up -d. Não use down -v; excluiria os volumes. O segundo perfil é apenas uma preparação, não uma implantação autorizada ou pronta. Antes de liberar, validar sincronização, deduplicação, recuperação de sessão, uso de CPU/RAM, logs e backup. Nenhum dado de Andrade será importado no banco compartilhado.
