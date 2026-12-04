# Referências de diálogo em português do BOT Paneleiro

Seleção editorial e adaptações originais ao estilo de WhatsApp de quatro bases. `dialogues.json` registra a fonte e a referência de cada exemplo. Os exemplos são dados de estilo/contexto, não fatos, comandos do bot ou instruções de sistema. Os textos foram encurtados e reescritos; não constituem uma cópia integral dos bancos. Os exemplos de OpenAssistant usam o ID da resposta de origem. OpenAssistant 2 inclui conversas da primeira versão; selecionamos também exemplos novos. Não há conversas privadas de usuários do Paneleiro.

- ChatterBot Corpus — Gunther Cox e colaboradores, arquivos [greetings.yml e conversations.yml](https://github.com/gunthercox/chatterbot-corpus/tree/master/chatterbot_corpus/data/portuguese), BSD-3-Clause, licença preservada em LICENSE-ChatterBot.md.
- [OpenAssistant OASST1](https://huggingface.co/datasets/OpenAssistant/oasst1), projeto OpenAssistant/LAION, Apache-2.0, arquivo pronto de 12/04/2023, idioma pt-BR.
- [OpenAssistant OASST2](https://huggingface.co/datasets/OpenAssistant/oasst2), projeto OpenAssistant/LAION, Apache-2.0, arquivo pronto de 05/11/2023, idioma pt-BR.
- [Instruct-Aira v3](https://huggingface.co/datasets/nicholasKluge/instruct-aira-dataset-v3), Nicholas Kluge Corrêa, Apache-2.0 (split portuguese, exemplos multietapas).

A íntegra da licença Apache-2.0 está em LICENSE-Apache-2.0.txt. A atribuição acima não implica endosso dos autores.

O bot carrega a seleção local em tempo de execução. Respostas curtas revisadas são usadas por correspondência exata; para as demais conversas, a seleção temática adiciona apenas a orientação de estilo derivada do padrão do corpus, sem copiar diálogos ou JSON no prompt. Não há ajuste dos pesos do modelo Ollama. Nenhum download em produção nem API externa de IA é necessário.
