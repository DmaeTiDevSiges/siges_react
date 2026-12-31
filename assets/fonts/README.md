# Fontes do app

Ficam no projeto para o app funcionar sem internet. Declaradas em [fonts.css](../../fonts.css).

| Arquivo | Origem | Licença |
|---|---|---|
| `inter-latin.woff2`, `inter-latin-ext.woff2` | Inter variável (pesos 400 a 700), Google Fonts | SIL OFL 1.1 (`Inter-OFL.txt`) |
| `material-symbols-subset.woff2` | **A que o app usa**: só os ícones citados no projeto, gerada da fonte completa abaixo | Apache 2.0 |
| `material-symbols-outlined.woff2` | Material Symbols Outlined v391 (pesos 300 a 700, FILL 0 a 1), Google Fonts | Apache 2.0 |

**Usou um ícone novo?** Rode `npm run icons:subset` (precisa de `pip install fonttools brotli`) e inclua no commit
a fonte e o `icon-names.json`. O teste `tests/app/iconsSubset.test.ts` falha se um ícone do código ficar de fora.
A fonte completa não vai para o app; serve só de origem.

**Ícone gravado direto no banco** (avisos, dicas, status, rotas) que não aparece no código nem nos SQLs do projeto:
acrescente o nome em `icons-extra.txt` e gere de novo.

**Ícone ainda aparece como palavra?** Ele foi criado depois desta versão. Baixe o arquivo atual com a URL abaixo
(abra no Chrome e siga o endereço `.woff2`) e substitua `material-symbols-outlined.woff2`, depois gere a reduzida:

`https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@300..700,0..1`
