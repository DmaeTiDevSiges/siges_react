# Filtros compactos: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No estilo Novo, trocar a barra de filtros de OS's, Visitas, SS's e Cronograma por uma linha com botão "Filtros" e etiquetas do que está aplicado.

**Architecture:** Uma lista pura de campos (`filterFields.ts`) alimenta as etiquetas e o painel. `CompactFilterBar` usa o rascunho e os tratadores que cada tela já tem e compara com os filtros aplicados. O `Layout` oferece um contexto pelo qual a barra sabe se o topo encolheu e publica o botão de filtro do topo.

**Tech Stack:** React 19, TypeScript, Tailwind com tokens v2, TanStack Query, Jest e Testing Library.

**Spec:** [2026-12-23-filtros-compactos-design.md](../specs/2026-12-23-filtros-compactos-design.md)

## Pré-requisito

A pasta principal tem mudanças **sem commit** em `FilterBarResponsive.tsx`, `TreeFilterModal.tsx` e `hooks/useContractTeamOptions.ts` (equipes agrupadas por empresa do contrato). Este plano depende delas. Antes da Tarefa 1, elas precisam estar em commit, em uma branch que sirva de base. Sem isso, parar e perguntar ao usuário; não copiar nem commitar por conta própria.

## Global Constraints

- Só com `useUiVersion().isV2`. No estilo Atual, nada muda.
- Não editar `FilterBarResponsive.tsx`, `FilterSelect.tsx`, `TreeFilterSelect.tsx`, consultas, permissões ou banco.
- Linha de cerca de 52 px, sem rolagem e sem quebra; o que não cabe vira "+N".
- Etiquetas mostram o que está **aplicado**. O número conta filtros em uso, não itens.
- Contrato obrigatório: sempre visível, sem ✕; com todos marcados, "Contrato: Todos" e fora do número.
- Período: sempre visível onde existe, sem ✕, fora do número.
- Só tokens v2; sem caixa alta; textos a partir de 12 px; toque mínimo de 44 px; nomes acessíveis.
- Trabalhar em worktree própria, branch `feat/filtros-compactos`. Spec e plano entram no primeiro commit.
- Toda mensagem de commit termina com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **Rascunho antigo salvo no aparelho** (`advancedOrdersFilters` diferente do aplicado): tocar no ✕ de uma etiqueta não pode aplicar escolhas esquecidas (Tarefa 3).
2. **Trocar o contrato pela etiqueta:** a equipe responsável que não é do contrato novo sai também do que está aplicado (Tarefa 3).
3. **Visitas, trocar o contrato no painel e fechar sem aplicar:** nenhuma consulta e contrato antigo mantido (Tarefa 5).
4. **Opções ainda carregando** ou item que não existe mais: etiqueta mostra a quantidade, nunca o id nem "undefined" (Tarefa 1).
5. **Sair da tela com o topo encolhido:** o botão de filtro some do topo (Tarefa 4).

## Arquivos

| Arquivo (novos em `components/filters/`) | Papel |
|---|---|
| `filterFields.ts` | Campos, valores, etiquetas, "+N" |
| `FilterPanel.tsx` | Painel: folha no celular, lateral no computador |
| `FilterChipsRow.tsx` | A linha: botão, período, etiquetas, busca |
| `CompactFilterBar.tsx` | Une linha, painel, rascunho e aplicação |
| `contexts/HeaderFilterContext.tsx` | Ligação entre a barra e o topo |

---

### Task 1: Campos e etiquetas

**Files:**
- Create: `components/filters/filterFields.ts`
- Test: `components/filters/filterFields.test.ts`, `components/filters/filterFields.parity.test.tsx`

**Interfaces (Produces):**

```ts
export type FilterValues = Record<string, unknown>;
export type FilterGroup = 'contractTeam' | 'place' | 'order';
export const FILTER_GROUP_LABELS: Record<FilterGroup, string>; // Contrato e equipe | Local | Ordem de serviço
export interface FilterField {
  key: string; label: string; group: FilterGroup;
  kind: 'list' | 'tree' | 'text';
  options: TreeFilterOption[] | FilterOption[]; // [] em 'text'
  parentKey?: string; // só aparece com o pai preenchido
}
export interface FilterFieldsInput {
  filterSelectOptions: Record<string, any>;
  unitSubTypes: any[]; assetTagSubOptions: any[]; orderSubTypes: any[];
  responsibleTeamOptions: TreeFilterOption[];
  hiddenFilters?: string[]; showMaintenancePlanFilter?: boolean; showDocumentFilter?: boolean;
}
export function buildFilterFields(input: FilterFieldsInput, values: FilterValues): FilterField[]; // só os visíveis
export function toIds(value: unknown): string[]; // array, valor único, null, '' → string[]
export function isFieldInUse(field: FilterField, values: FilterValues): boolean;
export interface FilterChip { key: string; label: string; value: string; removable: boolean }
export function buildChips(fields: FilterField[], applied: FilterValues, requireContract: boolean): FilterChip[];
export function countInUse(fields: FilterField[], applied: FilterValues): number;
export function fitChips(widths: number[], available: number, moreWidth: number, gap: number): number;
```

Campos, na ordem de exibição (opções e rótulos dos itens iguais aos da barra atual):

| key | label | grupo | tipo | pai |
|---|---|---|---|---|
| contractId | Contrato | contractTeam | list | |
| responsibleTeamId | Eq. responsável | contractTeam | tree | |
| orderTeamId | Eq. solicitante | contractTeam | tree | |
| systemParentId | Sistema | place | list | |
| systemId | Sub-sistema | place | list | systemParentId |
| unitTypeParentId | Tipo unidade | place | list | |
| unitTypeId | Sub-tipo unidade | place | list | unitTypeParentId |
| unitId | Unidades | place | list | |
| assetTagId | Setores | place | list | |
| assetTagSubId | Posições | place | list | assetTagId |
| orderTypeId | Tipo OS | order | list | |
| orderTypeSubId | Sub-tipo OS | order | list | orderTypeId |
| orderObjectId | Finalidade | order | list | |
| causeReasonId | Causa | order | list | |
| orderPlanId | Plano | order | list | |
| maintenancePlanId | PMP | order | list | |
| requestedServicesDoc | Documento | order | text | |

Regras: todos os itens marcados = "Todos", fora de uso e sem etiqueta (em Visitas e SS's, limpar Sistema marca todos). `isGroup` não conta como item. Um item com nome conhecido mostra o nome; senão, a quantidade.

- [ ] **Step 1: Escrever os testes que falham**

```ts
const chips = (applied: FilterValues, requireContract = true) => buildChips(buildFilterFields(input, applied), applied, requireContract);
// input: contratos 1 e 2, tipos de OS 10 "Corretiva" e 11 "Preventiva", sistemas 5 e 6
it('um item mostra o nome; vários, a quantidade', () => {
  expect(chips({ contractId: ['1'], orderTypeId: ['10'] })).toContainEqual({ key: 'orderTypeId', label: 'Tipo OS', value: 'Corretiva', removable: true });
  expect(chips({ contractId: ['1'], unitId: ['1', '2'] })).toContainEqual(expect.objectContaining({ key: 'unitId', value: '2' }));
});
it('contrato obrigatório com todos marcados: visível, sem ✕, fora do número', () => {
  const applied = { contractId: ['1', '2'] };
  expect(chips(applied)).toEqual([{ key: 'contractId', label: 'Contrato', value: 'Todos', removable: false }]);
  expect(countInUse(buildFilterFields(input, applied), applied)).toBe(0);
});
it('contrato com um marcado conta no número e segue sem ✕', () => { /* value: nome; removable false; countInUse 1 */ });
it('todos os sistemas marcados = sem etiqueta', () => expect(chips({ contractId: ['1'], systemParentId: ['5', '6'] }).map(c => c.key)).toEqual(['contractId']));
it('item desconhecido mostra a quantidade', () => expect(chips({ contractId: ['1'], orderTypeId: ['999'] })[1].value).toBe('1'));
it('valor único fora de array também vale', () => expect(toIds(7)).toEqual(['7']));
it('documento mostra o texto', () => { /* showDocumentFilter, 'ABC' → value 'ABC' */ });
it('filho só aparece com o pai preenchido; hiddenFilters some', () => { /* systemId ausente sem systemParentId */ });
it.each([[[100, 100, 100], 320, 3], [[100, 100, 100], 319, 2], [[400], 300, 0], [[], 300, 0]])(
  'fitChips %o em %i → %i', (w, avail, n) => expect(fitChips(w, avail, 44, 10)).toBe(n)); // se todas cabem, não reserva "+N"
```

  Paridade: para as configurações de OS's, OS's modo prestadora, Visitas, SS's e Cronograma (`hiddenFilters`, `showDocumentFilter`, `showMaintenancePlanFilter`), renderizar `FilterBarResponsive` no modo computador com os quatro pais preenchidos. Conferir que os nomes exibidos correspondem aos de `buildFilterFields`, por um mapa explícito no teste (ex.: `'EQ.RESPONSAVEL' → 'responsibleTeamId'`).

- [ ] **Step 2: Rodar e ver falhar.** `npx jest --config jest.config.cjs components/filters` → FAIL, módulo inexistente.
- [ ] **Step 3: Implementar `filterFields.ts`.**
- [ ] **Step 4: Rodar de novo** → PASS.
- [ ] **Step 5: Commit** com spec e plano: `feat(filtros): lista única de campos e etiquetas`

---

### Task 2: Painel de filtros

**Files:**
- Create: `components/filters/FilterPanel.tsx`
- Test: `components/filters/FilterPanel.test.tsx`

**Interfaces:**
- Consumes: Tarefa 1; `BottomSheet`, `useMediaQuery`, `useBackToClose`, `useDialogA11y`.
- Produces:

```ts
FilterPanel: React.FC<{ isOpen: boolean; onClose: () => void; fields: FilterField[]; values: FilterValues;
  onEdit: (field: FilterField) => void; onClear: () => void; onApply: () => void; isApplying?: boolean }>
```

- [ ] **Step 1: Escrever os testes que falham**

  | Caso | Resultado esperado |
  |---|---|
  | Campos dos 3 grupos | diálogo "Filtros"; regiões "Contrato e equipe", "Local", "Ordem de serviço" |
  | Só campos de um grupo | os outros não aparecem |
  | Linha sem uso / um item / vários | "Todos" / nome / "2 itens" |
  | Tocar na linha "Tipo OS" | `onEdit` com o campo `orderTypeId` |
  | "Limpar", "Aplicar filtros", "Fechar", Esc | `onClear`, `onApply`, `onClose`, `onClose` |
  | `isApplying` | "Aplicar filtros" desabilitado |
  | Computador (`useMediaQuery` true) | mesmo diálogo e mesmas ações |

- [ ] **Step 2: Rodar e ver falhar** → FAIL.
- [ ] **Step 3: Implementar.** Celular: `BottomSheet` com `ariaLabel="Filtros"` e rodapé `sticky bottom-0`. Computador (≥ 768 px): portal, lateral direita de 400 px, altura total, fundo escurecido que fecha ao tocar. Linhas de 48 px. Confirmar no navegador que a escolha de itens (`Modal`) abre por cima do painel.
- [ ] **Step 4: Rodar de novo** → PASS.
- [ ] **Step 5: Commit:** `feat(filtros): painel de filtros por grupo`

---

### Task 3: Linha e barra compacta

**Files:**
- Create: `components/filters/FilterChipsRow.tsx`, `components/filters/CompactFilterBar.tsx`
- Test: `components/filters/CompactFilterBar.test.tsx`

**Interfaces:**
- Consumes: Tarefas 1 e 2; `FilterSelectionContent`, `TreeFilterModal`, `useContractTeamOptions`.
- Produces:

```ts
export interface CompactFilterBarProps {
  draft: FilterValues; setDraft: (update: (prev: any) => any) => void; applied: FilterValues;
  onApply: () => boolean | void;       // usa o rascunho atual; false = inválido, painel continua aberto
  filterSelectOptions: Record<string, any>; unitSubTypes: any[]; assetTagSubOptions: any[]; orderSubTypes: any[];
  handleSystemChange: (ids: string[]) => void; onClearSystem?: () => void;
  handleParentUnitTypeChange: (ids: string[]) => void; handleOrderTypeChange: (ids: string[]) => void;
  handleSectorChange: (ids: string[]) => void;
  hiddenFilters?: string[]; showMaintenancePlanFilter?: boolean; showDocumentFilter?: boolean; requireContract?: boolean;
  period?: { label: string; onClick: () => void };
  search?: { value: string; onChange: (v: string) => void; onSubmit: () => void; isBusy: boolean };
  leading?: React.ReactNode;   // em aberto/período, líderes
  below?: React.ReactNode;     // faixa de líderes
  isApplying?: boolean;
}
```

Comportamento que os tipos não determinam:
- **Sincronizar rascunho com o aplicado** (`syncDraft`): ao abrir o painel, antes de agir por uma etiqueta e ao fechar sem aplicar. Para cada campo pai (`systemParentId`, `unitTypeParentId`, `orderTypeId`, `assetTagId`) diferente, chamar o tratador da tela com o valor aplicado, para recarregar a lista dependente; em seguida, `setDraft` com todos os campos do aplicado. Se o contrato aplicado estiver vazio, manter o do rascunho.
- **Agir por etiqueta:** `syncDraft`, mudar o campo e aplicar **depois** que a tela renderizar com o rascunho novo (contador em estado + efeito que chama o `onApply` mais recente por ref), pois o `onApply` das telas lê o estado do render.
- **Mudar um campo pai** passa pelo tratador da tela, que já limpa os dependentes. Remover Sistema usa `onClearSystem`, se houver.
- **Limpar:** esvazia todos os campos visíveis, menos o contrato quando `requireContract`; não aplica.
- **Equipe fora do contrato:** com as opções agrupadas, tirar do rascunho a equipe que não existe nelas. Se foi por etiqueta, aplicar de novo.

- [ ] **Step 1: Escrever os testes que falham** (tela de teste com `useState` para rascunho e aplicado, `onApply` como nas telas)

  | Caso | Resultado esperado |
  |---|---|
  | Aplicado: contrato 1 e Tipo OS Corretiva | botão "Filtros, 2 em uso"; etiquetas "Contrato: …" e "Tipo OS: Corretiva" |
  | "Remover filtro Tipo OS" | aplicado fica sem tipo e sem sub-tipo; `onApply` uma vez |
  | Rascunho antigo com `unitId: ['9']`, remover Tipo OS | aplicado continua **sem** `unitId` |
  | Tocar na etiqueta Tipo OS e confirmar Preventiva | aplica na hora |
  | Painel: mudar Tipo OS sem aplicar | etiquetas iguais; `onApply` não chamado |
  | Painel: mudar Sistema e fechar | rascunho = aplicado; `handleSystemChange` recebe o valor aplicado |
  | Painel: mudar e aplicar | aplica uma vez e fecha |
  | `onApply` retorna `false` | painel continua aberto |
  | "Limpar" | contrato e período ficam; nada aplicado até "Aplicar filtros" |
  | Contrato obrigatório | sem botão "Remover filtro Contrato" |
  | Trocar contrato pela etiqueta; equipe 7 não é do novo | aplicado termina sem a equipe 7 |
  | Período | etiqueta chama `period.onClick`; sem ✕ |
  | Busca | "Buscar" abre o campo; Enter chama `onSubmit`; "Fechar busca" volta às etiquetas |
  | `applied` muda por fora (clique em setor) | etiquetas acompanham |

- [ ] **Step 2: Rodar e ver falhar** → FAIL.
- [ ] **Step 3: Implementar a linha.** Altura de 52 px; etiquetas de 36 px visíveis com área de toque de 44 px; larguras medidas em uma cópia oculta (`aria-hidden`, `inert`) e recalculadas por `ResizeObserver`, se existir; sem medida (jsdom), mostra todas. "+N" tem nome "Mais N filtros" e abre o painel. No celular, o botão mostra só ícone e número.
- [ ] **Step 4: Implementar a barra compacta** conforme o comportamento acima.
- [ ] **Step 5: Rodar de novo** → PASS.
- [ ] **Step 6: Commit:** `feat(filtros): linha compacta com etiquetas do que está aplicado`

---

### Task 4: Ligação com o topo que encolhe

**Files:**
- Create: `contexts/HeaderFilterContext.tsx`
- Modify: `components/shell/Layout.tsx`, `components/shell/HeroHeader.tsx`, `components/filters/CompactFilterBar.tsx`
- Test: `components/shell/Layout.header.test.tsx`, `components/filters/CompactFilterBar.test.tsx`

**Interfaces (Produces):**

```ts
export interface HeaderFilterEntry { count: number; open: () => void }
export const HeaderFilterContext: React.Context<{ collapsed: boolean; setEntry: (e: HeaderFilterEntry | null) => void }>;
// padrão fora do Layout: { collapsed: false, setEntry: () => {} }
// HeroHeader: prop nova filter?: HeaderFilterEntry | null
```

- [ ] **Step 1: Escrever os testes que falham**

  | Caso | Resultado esperado |
  |---|---|
  | Gestão com filtro, topo aberto | sem botão de filtro no topo |
  | Topo encolhido | botão "Filtros, 2 em uso" antes do sino; tocar abre o painel |
  | Número muda | botão acompanha |
  | Tela com filtro desmontada, topo encolhido | botão some |
  | Topo encolhido | linha recolhida, `aria-hidden`; painel aberto pelo topo continua visível |

- [ ] **Step 2: Rodar e ver falhar** → FAIL.
- [ ] **Step 3: Implementar.** O `Layout` guarda a entrada em estado e provê o contexto em volta de `children`, com valor memorizado. A barra registra `{ count, open }` em efeito, com `open` estável, e limpa ao desmontar. A linha fica em `CollapsibleArea`; o painel e as escolhas ficam **fora** dela. O botão usa `HeaderIconButton`, ícone `tune`.
- [ ] **Step 4: Rodar de novo, com `useCollapsingHeader`** → PASS. A folga de 240 px do hook segue maior que o total recolhido (topo + linha, cerca de 190 px).
- [ ] **Step 5: Commit:** `feat(filtros): botão de filtro no topo encolhido`

---

### Task 5: Usar nas telas

**Files:**
- Modify: `views/OrderRequest/OrdersRequestsDashboardAdmin.tsx`, `views/OrderRequest/OrdersRequestsPeriodDashboardAdmin.tsx`, `views/ServiceRequest/ServicesRequestsDashboardAdmin.tsx`, `views/Dashboards/OrdersVisitsDashboardAdmin.tsx`, `views/Dashboards/DashboardGrantScreen.tsx`
- Test: `views/ServiceRequest/ServicesRequestsDashboards.test.tsx`, `views/OrderRequest/compactFilters.test.tsx`, `views/Dashboards/visitsCompactFilters.test.tsx`

**Interfaces:** Consumes `CompactFilterBar`.

Por tela, com `isV2` a linha entra no lugar do bloco de filtros inteiro (barra, "Filtrar", botão do celular e linha do período):

| Tela | leading | period | search | Outros |
|---|---|---|---|---|
| OS's em aberto | modo + líderes | | sim | `below` = faixa de líderes; `requireContract`; ocultos do modo prestadora |
| OS's por período | modo | sim | sim | idem, sem líderes |
| SS's (em aberto e período) | modo | sim | sim | `showDocumentFilter`; mesmos `hiddenFilters`; `onClearSystem` |
| Visitas | | sim | | `requireContract`; `hiddenVisitFilters`; `onClearSystem` |
| Cronograma | | | | `requireContract`; `showMaintenancePlanFilter`; o ano fica onde está |

- [ ] **Step 1: Escrever os testes que falham**
  - Em cada tela, v1: o texto "Filtrar" ou "FILTRAR" continua e não há botão "Filtros, …"; v2: o inverso, com a etiqueta de período onde a tabela pede.
  - OS's v2: remover uma etiqueta refaz a consulta sem aquele filtro (conferir o argumento de `getOrdersFilters`).
  - OS's v2, sem contrato: "Aplicar filtros" mostra "Selecione ao menos um contrato para filtrar" e o painel continua aberto.
  - Visitas v2: trocar o contrato no painel não chama `getOrdersVisitsDashboardSummary`; fechar mantém o anterior; aplicar consulta uma vez com o contrato novo.
- [ ] **Step 2: Rodar e ver falhar** → FAIL nos casos v2.
- [ ] **Step 3: Extrair a aplicação em cada tela.** Hoje o mesmo código está repetido no `onApply` e no botão "Filtrar". Vira uma função `applyDraftFilters(): boolean` (`false` sem contrato obrigatório), usada pelas duas versões. Em `DashboardGrantScreen`, `handleApply` passa a retornar o booleano.
- [ ] **Step 4: Visitas, rascunho do contrato.** Estado `draftContractIds: string[] | null` (`null` = igual a `contractIds`), usado só pela linha nova; `applied` = `{ ...appliedFilters, contractId: contractIds }`. Ao aplicar: se o contrato mudou, `setAppliedFilters` e `setContractIds`, e o efeito que já existe consulta; se não mudou, o fluxo atual. Unidades e equipes do painel seguem o contrato do rascunho.
- [ ] **Step 5: Trocar o bloco por `isV2 ? <CompactFilterBar/> : (bloco atual)`** nas cinco telas. No v2, a busca de rodapé do computador em OS's e SS's não aparece, pois a lupa a substitui.
- [ ] **Step 6: Rodar os testes das telas** → PASS.
- [ ] **Step 7: Verificação completa.** `npx tsc --noEmit && npm test && npm run lint:eslint && npm run build` → tudo sem erro.
- [ ] **Step 8: Conferência no Chrome** em 320, 360, 390 e 1200 px, claro e escuro: linha com poucas e muitas etiquetas, painel, escolha de itens sobre o painel e topo encolhido.
- [ ] **Step 9: Registrar em `docs/PLANO_DESIGN_ESTILO_NUBANK.md`** e commit: `feat(filtros): filtros compactos em OS's, Visitas, SS's e Cronograma (visual novo)`
- [ ] **Step 10: Conferência do usuário** com dados reais, no computador e no celular: aplicar, descartar, remover pela etiqueta, trocar contrato, e voltar ao estilo Atual.
