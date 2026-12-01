# Integrações do Paneleiro
28 comandos; prefixo configurável pelo grupo. As APIs gratuitas podem mudar limites, licença e disponibilidade. Nenhuma chave foi provisionada; CI simula respostas, não confirma chamadas reais.

- BrasilAPI: cnpj (sem sócios/contatos), fipe (código), feriados, banco, selic, isbn — https://brasilapi.com.br/docs
- Open Food Facts: produto (atribuição ODbL; sem copiar banco integral) — https://openfoodfacts.github.io/openfoodfacts-server/api/
- Open Library: livro — https://openlibrary.org/developers/api
- TVmaze: serie, episodio (atribuição CC BY-SA) — https://www.tvmaze.com/api
- GamerPower: jogosgratis, steamgratis, epicgratis — https://www.gamerpower.com/api-read (ofertas, não garantia)
- Wikipédia: wiki (links) — https://www.mediawiki.org/wiki/API:Search
- GitHub: github, repo públicos; commits, ci e deploy restritos a dono e repos conhecidos. Token opcional read-only, sem escrever em repos — https://docs.github.com/en/rest
- npm, statusapi, apistats, servidor (últimos três restritos a dono).
- Futebol: BOT_FOOTBALL_TOKEN em https://www.football-data.org/client/register; Série A, classificação, jogos/resultados de hoje e artilharia; depende de cobertura do plano.
- SPTrans: BOT_SPTRANS_TOKEN em https://www.sptrans.com.br/desenvolvedores/; autenticação por cookie; apenas HTTPS, falha fechada se provedor não suportar TLS.
- Vercel: BOT_VERCEL_TOKEN e IDs opcionais; apenas leitura. Sem token, usa status do GitHub. Não exponha tokens.
- Cache em memória limitado, deduplicação de requests, limites por provedor, timeout, tamanho de resposta e bloqueio de redirects. Contadores reiniciam ao reiniciar processo. Revisar termos e atribuição antes de vender o serviço. Não inclui alertas automáticos; precisam de agenda persistente e consentimento por grupo.
