# Plano — Sub posição de ativos (3º nível de tagueamento)

Data: 2026-11-27 · Situação: **desenho aprovado** · [plano de implementação](PLANO_SUB_POSICAO_ATIVOS_IMPLEMENTACAO.md)

## Objetivo

Informar **onde o ativo está dentro de uma posição**. Hoje o tagueamento vai até Setor / Posição; passa a aceitar um terceiro nível:

```
BOMBEAMENTO / GMB 01 / SUC
BOMBEAMENTO / GMB 01 / REC
```

A sub posição é uma informação **do ativo**, escolhida no cadastro e na movimentação feita durante a visita.

## Fora do escopo

- A sub posição não cria setores em `cfg_units_assets_tags`.
- Disponibilidade, rateio, medições, OS, solicitações, organograma e integrações continuam no nível Setor / Posição.
- Não há restrição de quais sub posições cada posição aceita.
- Não há preenchimento automático dos ativos existentes; começam sem sub posição.

## Alternativas consideradas

| | Caminho | A favor | Contra |
|---|---|---|---|
| **A (escolhida)** | Lista única em Configurações; campo opcional no ativo e na movimentação | Cadastra uma vez, padroniza, permite filtrar | A lista aparece inteira em qualquer posição |
| B | Lista filtrada por posição | Mostra só opções válidas | Manutenção repetida (GMB 01, GMB 02…) |
| C | Sugestões no campo "Localização Específica" | Quase sem mudança no banco | Grafias diferentes, filtro pouco confiável |

Se a lista crescer demais, dá para evoluir de A para B sem perder dados.

## Banco

Uma migration nova (e o `_DOWN`), aplicada manualmente no SQL Editor.

1. Tabela `cfg_assets_tags_subs_locations`, com as colunas de `cfg_assets_tags_subs`: `id` (identity), `company_id`, `code`, `description`, `is_available` (padrão `true`), `is_deleted` (padrão `false`). RLS e grants iguais aos da tabela de Posições.
2. `assets.tag_sub_position_id bigint` (nulo permitido, FK para a nova tabela, com índice).
3. `orders_visits_assets.before_tag_sub_position_id` e `after_tag_sub_position_id` (mesmas regras).
4. `v_assets`: acrescentar `tag_sub_position_id`, `tag_sub_position_code`, `tag_sub_position_description`.
5. `v_orders_visits_assets`: acrescentar o mesmo trio para `before_` e `after_`.

Nas views, usar `CREATE OR REPLACE VIEW` com as colunas novas **no final** (há funções `RETURNS SETOF v_assets`). Partir da definição do **banco vivo**, não do `schema.sql`.

Atenção ao nome: `tag_sub` já significa **Posição** no banco. Tudo que é novo usa `tag_sub_position`.

## Cadastro de sub posições

- Tela de lista e formulário no padrão de `views/Settings/Assets/AssetTagSubs/`, com entrada "Sub posições" ao lado de "Posições" em Configurações e as mesmas permissões.
- Campos: código (ex.: `SUC`), descrição (ex.: `Sucção`) e disponível.
- Como em Posições, a tela não tem botão de excluir: usa-se Ativo/Inativo (`is_deleted` fica para exclusão lógica no banco). Item inativo ou excluído some das opções, mas continua aparecendo nos ativos e no histórico que o usam.
- Serviço em `services/assets/assetTagsService.ts`, com proxy no `dataService`; leitura com `useQuery`.

## Cadastro do ativo (`views/Assets/AssetForm.tsx`)

```
Setor / Posição   [ BOMBEAMENTO - GMB 01  ▼ ]
Sub posição       [ SUC - Sucção          ▼ ]   (opcional)
Localização       [ texto livre             ]
```

- Opcional; habilitado só com Setor / Posição escolhido.
- Trocar cliente, unidade ou Setor / Posição limpa a sub posição.
- `assetsService` grava e lê o campo (incluir, alterar, listar, detalhe).
- Assistente de clonagem: o clone herda a sub posição junto com o Setor / Posição.

## Associação na visita

Na seção Movimentação (`AssetReportMovementSection`), campo opcional **Sub posição** abaixo de "Setor / Posição *"; a linha "Setor" de origem → destino passa a mostrar `GMB 01 / SUC`.

| Ponto | Mudança |
|---|---|
| Inclusão do ativo na visita (`visitsService`, os dois caminhos) | Preencher `before_` e `after_` com o valor do ativo |
| Importação IA (`manusIntegrationService`) | Idem |
| `useReportMovement` | Ligar a chave pré-preenche com a origem; trocar cliente, unidade ou Setor / Posição limpa; desligar descarta |
| `utils/assetReportRules` | Não é obrigatória; entra na comparação "destino igual à origem" |
| Gravação e "copiar relatório" | Incluir `after_tag_sub_position_id`. Na cópia, se a origem não trocou a sub posição e o destino fica no Setor / Posição atual do ativo, ele mantém a própria |
| Aplicação no ativo (`updateOrderVisitAssetProcessingStatus`, status 5) | Ver regra abaixo |

**Regra de aplicação.** Hoje os valores nulos são descartados antes de atualizar o ativo. A sub posição é exceção: se a movimentação está marcada e a sub posição de destino **difere da origem**, ou o **Setor / Posição de destino mudou**, grava o destino, inclusive vazio (ativo saiu de SUC para uma posição sem sub posição). Caso contrário, não toca no ativo. Assim, relatórios antigos que não mudam o setor não apagam nada.

Trocar apenas de SUC para REC conta como movimentação.

## Modo offline

- Leitura da lista de sub posições incluída no cache (`offlineLayer`) e no pacote de campo (`fieldPackageService`).
- `offlineFlowOps`: preencher origem e destino ao montar o relatório no aparelho.
- `offlineOps`: mapear `after_tag_sub_position_id`.

## Exibição

**Fase 1:** cartão, detalhe e visualização do ativo; cartões e relatório do ativo na visita; histórico de movimentações; PDF da visita, PDF de detalhes e de histórico do ativo. Formato: `Setor / Posição / SUC` (só o código); sem sub posição, fica como hoje.

**Fase 2 (depois de usar em campo):** filtro por sub posição na busca de ativos, busca textual, listas em PDF e Excel e demais relatórios.

## Implantação

1. Aplicar a migration (a versão atual do app ignora as colunas novas).
2. Publicar o app.
3. Cadastrar SUC, REC etc.

Limitação conhecida: um aparelho ainda na versão antiga pode mudar o Setor / Posição de um ativo sem limpar a sub posição. Corrige-se no cadastro; não justifica gatilho no banco.

## Verificação

- Testes: regras de movimentação, `useReportMovement`, aplicação no ativo (muda, limpa, não toca), operações offline.
- `npx tsc --noEmit && npm test && npm run lint:eslint`.
- Manual: cadastrar SUC/REC → associar a um ativo → mover de SUC para REC em uma visita → aprovar → conferir ativo e histórico; repetir sem internet.
