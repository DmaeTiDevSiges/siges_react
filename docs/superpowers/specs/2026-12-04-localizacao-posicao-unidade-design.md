# Localização geográfica das posições da unidade

## Intenção
Registrar onde cada posição (linha de `cfg_units_assets_tags`: Setor + Posição numa unidade) está localizada.
É um dado fixo de cadastro, diferente do GPS gravado na leitura de disponibilidade.

## Objetivos
- Marcar, ajustar e remover latitude/longitude no formulário do setor.
- Abrir a posição no mapa a partir da lista de posições da unidade.
- No mapa de disponibilidade, ao clicar numa unidade, mostrar as posições localizadas do setor selecionado, com a disponibilidade atual.

## Fora do escopo
- Cálculo de distância do informe de disponibilidade (continua medindo até a unidade).
- Captura das coordenadas sem internet.
- Preenchimento das posições existentes e herança da coordenada da unidade.
- Mapa com as posições de todos os setores ao mesmo tempo.

## Abordagens consideradas
- **A. Cadastro com mapa (escolhida):** mapa com marcador arrastável e GPS. Permite marcar em campo ou no escritório. Esforço médio.
- **B. Só GPS e digitação:** mais rápida, mas ajustar o ponto à distância é difícil.
- **C. A + mapa das posições da unidade:** maior; só compensa se for preciso ver as posições juntas.

## Desenho

### Banco
- Migration com `latitude` e `longitude` (`double precision`, opcionais) em `cfg_units_assets_tags`, com `_DOWN`.
- Restrições: as duas preenchidas ou as duas nulas; latitude entre -90 e 90; longitude entre -180 e 180.
- Aplicação manual no SQL Editor, antes de publicar o app. Conferir as colunas no banco vivo.

### Serviço
- `createUnitAssetTag` e `updateUnitAssetTag` passam a aceitar `latitude` e `longitude`; `null` remove a localização.
- A lista de posições já lê a tabela com `select('*')`; as views não precisam mudar.

### Formulário (`UnitAssetTagForm`)
- Seção "Localização" com mapa, marcador arrastável (e toque no mapa), "Usar minha localização" e "Limpar".
- A seção fica logo abaixo das grandezas (vazão, potência, pressão). O mapa começa recolhido; à direita do título, "Marcar no mapa" (sem localização) ou "Ver no mapa" (com localização). "Usar minha localização" só aparece com o mapa aberto. Abaixo do mapa, um campo de endereço (OpenStreetMap, priorizando a região da unidade) move o marcador para o resultado, que o usuário confere. "Limpar" apaga o ponto, o endereço digitado e o aviso; o mapa continua aberto. O botão só aparece com o mapa aberto. O mapa tem botões de zoom e o modal se ajusta à web e ao celular.
- Sem leitura precisa (tempo esgotado ou indisponível), tenta com precisão menor e avisa a margem. O motivo de uma falha fica escrito na tela.
- Posição sem coordenada: nada é gravado até o usuário marcar um ponto. O mapa só se centraliza na unidade, se ela tiver coordenada.
- GPS negado ou indisponível: aviso, mantendo o que já estava marcado.

### Componente de mapa
- Componente reutilizável em `components/units/`, baseado no mapa Leaflet do `UnitForm`.
- O `UnitForm` não é migrado nesta entrega (decisão de projeto, para não alterar o cadastro de unidade).

### Lista de posições (`UnitView`)
- Botão "abrir no mapa" apenas nas posições com coordenada, abrindo o mapa externo.
- Permissão: a mesma que hoje libera ver a lista e editar o setor.

### Mapa de disponibilidade (`DashboardUnitsAssetsTags` / `UnitsAvailabilityMap`)
- Ao clicar numa unidade, cada posição ativa do setor selecionado que tenha coordenada ganha um marcador: polegar para cima (verde) se disponível, para baixo (vermelho) se não, seguindo o mesmo critério dos cards.
- O marcador identifica a posição pelo nome. Tocar nele abre o mesmo detalhe que o card da posição abre.
- O mapa se enquadra na unidade e nas posições. Sem posições localizadas, o comportamento atual se mantém.
- Clicar de novo na unidade selecionada recolhe: some o cartão e os marcadores das posições dela. Fechar o cartão faz o mesmo.
- Escolher outra unidade recolhe a anterior e expande a nova. Trocar o setor atualiza os marcadores.
- Botão no mapa "Mostrar todas as posições" / "Esconder todas": mostra as posições localizadas do setor selecionado em todas as unidades visíveis no mapa (respeitando os filtros) e enquadra o conjunto. "Esconder todas" remove todos os marcadores de posição, inclusive os da unidade expandida.
- Com "todas" ligado, clicar numa unidade abre ou fecha o cartão sem esconder marcadores.
- O botão só aparece se houver ao menos uma posição localizada. A escolha não é guardada: o mapa abre com as posições escondidas.
- Atualizações em tempo real trocam o polegar sem afastar o zoom da unidade selecionada.
- Vale para o mapa embutido e o de tela cheia.
- Dados: `getUnitsAssetsTagsDashboard` busca as coordenadas direto em `cfg_units_assets_tags` e junta pelo id, sem alterar a view `v_units_assets_tags`. Falha nessa busca não derruba o painel.
- Alternativa descartada: acrescentar as colunas à view. Evita uma consulta, mas mexe numa view compartilhada cuja definição no banco vivo pode diferir do `schema.sql`.

### Endereço
- Coluna `address` (`text`, opcional, migration 20261224), preenchida pelo campo abaixo do mapa, que também serve à busca. Independe das coordenadas; vazio grava `null`.
- "Usar minha localização" preenche o endereço automaticamente (falha não impede a localização). Com o mapa fechado e localização informada, o endereço aparece como texto.

### Busca por coordenadas
- A lupa (ou Enter) aceita também coordenadas ("lat, long", com ponto ou vírgula decimal): marca o ponto sem busca e preenche o endereço quando houver internet.

## Testes
- Serviço: gravação, atualização e remoção das coordenadas.
- Formulário: salvar sem localização, marcar por GPS, remover.
- Lista: o botão aparece só com coordenada.
- Mapa: segundo clique recolhe; o botão mostra e esconde todas.
- Painel: as coordenadas chegam às linhas de posição; o mapa marca só posições ativas, localizadas, do setor e da unidade selecionados, com o polegar correto.

## A critério da implementação
Layout da seção, zoom inicial e formato do link do mapa.
