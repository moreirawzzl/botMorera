# Datasets do Gartic

O BOT Paneleiro usa dois conjuntos de desenhos reais:

- **Gartic.io Dataset (vanflux):** imagens PNG reais e metadados em português. O instalador baixa a Release v2 e importa as imagens para `hiyuki/database/gartic-real/`.
- **Google Quick, Draw!:** desenhos vetoriais de 60 categorias. O instalador baixa amostras reconhecidas e guarda os traços; o bot renderiza cada desenho como PNG com `sharp`.

## Instalação

A primeira inicialização pelo `supervisor.mjs` tenta instalar os dados automaticamente. Também é possível executar manualmente:

```bash
npm run gartic:install
```

Os arquivos grandes são baixados no servidor e **não são versionados no Git**. O manifesto fica em `hiyuki/database/gartic-real/manifest.json`.

Se a instalação não concluir, o bot não volta aos desenhos SVG genéricos: o comando informa que os dados reais ainda não estão instalados.

## Licenças e atribuição

- O repositório Quick, Draw! declara licença **Creative Commons Attribution 4.0 (CC BY 4.0)**. Ao reutilizar os desenhos, mantenha a atribuição ao Google Quick, Draw! e à licença.
- O README do Gartic Dataset descreve o conjunto como destinado a pesquisa e educação, mas o repositório não apresenta uma licença explícita de reutilização. Antes de usar comercialmente ou redistribuir essas imagens, obtenha autorização do autor do dataset e verifique os direitos aplicáveis.

Repositórios originais:
- https://github.com/vanflux/gartic-dataset
- https://github.com/googlecreativelab/quickdraw-dataset
