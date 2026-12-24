# Filtros compactos nas telas de Gestão: design

Data: 23/12/2026 · Complementa o [topo estilo Nubank](2026-12-23-topo-estilo-nubank-design.md)

## Por quê

A barra de filtros ocupa espaço demais. No computador, até 17 filtros ficam em rolagem horizontal, quase todos
mostrando só "Todos"; em Visitas, SS's e OS's por período há ainda uma segunda linha só para o período.
No celular, o botão de filtros mostra uma quantidade, mas não diz o que está filtrado.

## Objetivos

- Uma linha de cerca de 52 px, mostrando só o que está em uso.
- Todos os filtros de hoje continuam disponíveis, a um toque.
- Deixar claro o que está aplicado na lista.

## Fora do escopo

- Regras, consultas e permissões dos filtros; banco.
- Filtros próprios de Orçamentos, Unidades, Ativos, Calendário e demais telas (próxima etapa).
- Salvar conjuntos de filtros favoritos.

## Abordagens consideradas

| Abordagem | Troca | Decisão |
|---|---|---|
| Manter a barra, só mais baixa | Pouco ganho; os filtros continuam escondidos na rolagem | Recusada |
| Só o botão "Filtros" | Ocupa menos, mas esconde o que está filtrado | Recusada |
| Botão + etiquetas dos filtros em uso | Um clique a mais no computador para filtro sem uso | **Escolhida pelo usuário** |

## Onde vale

Telas que já usam a mesma barra: OS's (em aberto e por período), Visitas, SS's e Cronograma.
Só no estilo **Novo** (admin super). No estilo Atual, nada muda.

## Como fica

### 1. A linha
Nesta ordem: **Filtros** (com o número de filtros em uso), período, etiquetas e lupa.
- **Período:** etiqueta com as datas, onde ele existe hoje. Toque abre a escolha de datas atual. Não tem ✕.
- **Etiquetas:** "Nome: valor" com um item ("Tipo OS: Corretiva"), "Nome: quantidade" com vários ("Contrato: 2").
  Tocar no nome edita aquele filtro; o ✕ o remove.
- **Contrato:** sempre visível onde é obrigatório, sem ✕; com todos marcados mostra "Contrato: Todos" e não entra no número.
- **Sem espaço:** as que não cabem viram "+N", que abre o painel. A linha não rola nem quebra.
- **Lupa:** onde há busca hoje, ela se abre sobre a linha; fechar volta às etiquetas.
- Os botões próprios da tela (em aberto/período, líderes) continuam na linha, só com ícone. No Cronograma, o ano fica onde está.

### 2. O painel
- Celular: folha de baixo para cima. Computador: painel lateral à direita, de cerca de 400 px.
- Grupos: **Contrato e equipe** (contrato, equipe responsável, equipe solicitante); **Local** (sistema, sub-sistema, tipo e
  sub-tipo de unidade, unidades, setores, posições); **Ordem de serviço** (tipo e sub-tipo de OS, finalidade, causa, plano,
  PMP, documento). Grupo sem filtros na tela não aparece.
- Cada linha mostra nome e valor e abre a escolha de itens que já existe.
- "Aplicar filtros" fica fixo no rodapé. "Limpar" volta tudo a "Todos", mantém contrato e período, e só vale ao aplicar.

### 3. Quando o filtro vale
- As etiquetas mostram o que está **aplicado** na lista, não o que ainda está sendo escolhido.
- No painel, nada muda na lista até "Aplicar filtros", inclusive o contrato em Visitas, que hoje muda na hora.
  Fechar sem aplicar descarta as escolhas.
- Editar ou remover por uma etiqueta aplica na hora. Remover um filtro que tem dependentes remove também os dependentes
  (ex.: tirar Sistema tira Sub-sistema), como a barra faz hoje.
- Sem contrato onde ele é obrigatório: "Aplicar" mostra o aviso atual e o painel continua aberto.
- Filtros mudados por outros caminhos da tela (clicar em um setor ou em um item dos cards) também atualizam as etiquetas.

### 4. Ao rolar
A linha se recolhe junto com o topo. No topo encolhido, um botão de filtro com o número aparece ao lado do sino e abre o painel.
Ele só existe nas telas com filtro e some ao sair delas.

### 5. Aparência e acesso
Etiquetas arredondadas, na fonte e nas cores do estilo Novo, com modo escuro. Sem caixa alta; textos a partir de 12 px;
toque mínimo de 44 px. Nomes acessíveis ("Remover filtro Tipo OS"). Esc e o voltar do Android fecham o painel.

## A cargo de quem constrói

- Descrever os filtros em uma única lista (chave, nome, grupo, opções), usada pelas etiquetas e pelo painel.
  A barra atual não é reescrita; testes garantem os mesmos filtros nas duas versões para cada tela.
- Como avisar o topo de que a tela tem filtro, sem acoplar os dois.
- Ao descartar escolhas, restaurar também as listas dependentes (sub-sistemas, posições, sub-tipos).

## Como validar

- Testes: etiquetas, número, "+N", contrato obrigatório, aplicar, descartar, remover com dependentes, filtros ocultos
  por tela e pelo modo prestadora, botão no topo encolhido e estilo Atual inalterado.
- Conferência visual em 320, 360, 390 e 1200 px, claro e escuro, e uso real pelo usuário.
