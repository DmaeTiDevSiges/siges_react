# Rateio da disponibilidade na tela da unidade

## Objetivo

Mostrar na tela da unidade quanto cada posição vale no percentual do setor, e se os
rateios cadastrados no setor somam 100%. Hoje o rateio só aparece ao editar a posição.

## O que muda

**Selo no card da posição** (ao lado do selo de vazão/potência):

| Situação | Texto | Cor |
|---|---|---|
| Disponível, contando o rateio inteiro | `Rateio 33,33%` | verde |
| Contando menos que o rateio (indisponível) | `Rateio 0% de 33,33%` | vermelho |
| Rateio zero | `Rateio 0%` | cinza |

- Valor cadastrado: `asset_available_rate`. Valor que está contando:
  `last_asset_available_rate`. A cor vem desses valores, os mesmos do percentual do setor.
- Percentual com até 2 casas, vírgula decimal, sem zeros à direita.

**Total junto do título "Disponibilidade":** `Soma dos rateios: 100%`.

- Soma o rateio cadastrado das posições listadas no setor selecionado. Posições inativas
  entram, porque o percentual do card do setor também as considera.
- Diferença de até 0,1 ponto de 100% é tratada como 100% (ex.: 3 × 0,33333).
- Fora disso, quem pode editar setores (`canCreate('units_assets_tags')`) vê o total em
  destaque âmbar com o aviso "diferente de 100%". Os demais veem o total sem destaque.
- Não aparece durante o carregamento nem com a lista vazia.

## Fora do escopo

- Alterar o cadastro, o cálculo do percentual ou o banco (sem migration).
- Impedir salvar rateios que não somem 100%.
- Rateio nos relatórios PDF/XLS, no organograma e nos cards de setor.

## Abordagens consideradas

- **A) Selo com valor atual e cadastrado:** mostra o impacto de cada posição.
- **B) Só o valor cadastrado:** mais limpo, mas a perda fica implícita.
- **C) A mais total do setor:** também revela cadastro errado. **Escolhida.**

## Implementação

- Os dois valores já chegam em `item.originalData`, online e offline; nenhum serviço muda.
- Formatação e soma em funções puras, com teste; exibição em `UnitView.tsx`.
