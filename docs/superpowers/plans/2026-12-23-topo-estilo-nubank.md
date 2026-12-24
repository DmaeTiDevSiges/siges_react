# Topo estilo Nubank: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Levar o topo no estilo Nubank a Gestão e às telas internas, com atalhos redondos e topo que encolhe ao rolar.

**Architecture:** O `Layout` escolhe o topo quando `isV2`: `HeroHeader` (Início e Gestão) ou o novo `InnerHeader` (demais). Uma lista pura de telas de Gestão alimenta os atalhos e a folha "Mais". Um hook no `<main>` captura a rolagem, inclusive a interna dos painéis. O visual atual (`Header` e `DashboardTabs`) não é alterado. A fonte do visual novo troca por token, dentro de `.ui-v2`.

**Tech Stack:** React 19, TypeScript, Tailwind com tokens v2 (`index.css`), Jest e Testing Library.

**Spec:** [2026-12-23-topo-estilo-nubank-design.md](../specs/2026-12-23-topo-estilo-nubank-design.md)

## Global Constraints

- Só com `useUiVersion().isV2` (admin super + chave do Perfil). Com a chave desligada, nada muda, nem a versão no topo.
- Não editar `components/shell/Header.tsx`, `components/dashboards/DashboardTabs.tsx`, `Sidebar`, `BottomNav`, banco ou permissões.
- Só tokens v2 (`bg-hero`, `text-on-hero`, `bg-surface`, `text-fg`, `bg-brand`, `text-on-brand`...); sem cor fixa, exceto o vermelho do número de avisos.
- Texto a partir de 12 px, sem caixa alta; toque mínimo de 44 px; botões com nome acessível.
- Fonte do v2: Figtree (OFL), servida pelo próprio app; v1, PDFs e mapas seguem com Inter. Não usar Graphik.
- Sino sempre visível; número só com avisos, no máximo `99+`.
- Sinal de qualidade só sem conexão ou com nota medida abaixo de 67. `ConnectionStrip` não muda.
- Imports relativos no app; identificadores e nomes de arquivo em inglês; textos e comentários em português.
- Trabalhar em worktree própria, branch `feat/topo-nubank`, a partir da `main`. A pasta principal tem mudanças não commitadas, inclusive em `App.tsx`: não tocar nelas. Copiar spec e plano para a worktree e incluí-los no primeiro commit.
- Toda mensagem de commit termina com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **Conteúdo pouco maior que a tela:** encolher o topo não pode fazê-lo abrir e fechar sem parar (Tarefa 3).
2. **App recém-aberto, qualidade ainda não medida (nota inicial 0):** não mostrar alerta falso (Tarefa 4).
3. **Rolar de lado o calendário ou o cronograma:** o topo não muda de tamanho (Tarefa 3).
4. **Trocar de tela com o topo encolhido:** a nova tela abre com o topo normal (Tarefas 3 e 6).
5. **Tela de Gestão sem atalho próprio** (`services-history`, `dashboard-units-power-electric`): atalhos aparecem, nenhum ativo, sem erro (Tarefas 1 e 2).

## Arquivos

| Arquivo | Papel |
|---|---|
| `components/shell/managementNav.ts` | Lista de telas, permissões, ativo e divisão visíveis/"Mais" |
| `components/shell/ManagementShortcuts.tsx` | Atalhos redondos |
| `components/shell/ManagementScreensSheet.tsx` | Folha com as telas por grupo |
| `hooks/useCollapsingHeader.ts` | Encolher e abrir conforme a rolagem |
| `components/shell/headerParts.tsx` | Situação do usuário, sino e sinal, comuns aos topos v2 |
| `components/shell/InnerHeader.tsx` | Topo claro das telas internas |
| `fonts.css`, `index.css` | Fonte Figtree e pesos do visual novo |
| `HeroHeader.tsx`, `Layout.tsx`, `App.tsx`, `ProfileScreen.tsx` | Integração |

---

### Task 1: Lista única das telas de Gestão

**Files:**
- Create: `components/shell/managementNav.ts`
- Test: `components/shell/managementNav.test.ts`, `components/shell/managementNav.parity.test.tsx`

**Interfaces (Produces):**

```ts
export type ManagementGroup = 'service' | 'resources' | 'contracts';
export interface ManagementTarget { screen: string; activeTab?: string; ordersTab?: 'OS' | 'VISITAS' }
export interface ManagementItem {
  id: string; label: string; icon: string; group: ManagementGroup; target: ManagementTarget;
}
export const MANAGEMENT_GROUP_LABELS: Record<ManagementGroup, string>; // Atendimento, Recursos, Contratos
export function isManagementScreen(screen: string): boolean;
export function getManagementItems(canView: (key: string) => boolean, isAdminSuper: boolean): ManagementItem[];
export function getActiveManagementId(screen: string, ordersTab: 'OS' | 'VISITAS'): string | null;
export function splitShortcuts(items: ManagementItem[], slots: number, activeId: string | null):
  { visible: ManagementItem[]; hasMore: boolean };
```

Dados, já na ordem de exibição:

| id | label | ícone | grupo | permissão | target |
|---|---|---|---|---|---|
| orders | OS's | assignment | service | `dashboard_orders` | `orders-dashboard`, ordersTab `OS` |
| visits | Visitas | engineering | service | `dashboard_orders_visits` | `visits-dashboard`, ordersTab `VISITAS` |
| schedule | Programação | event_note | service | `orders_daily_schedule` | `orders-daily-schedule` * |
| budgets | Orçamentos | request_quote | contracts | `dashboard_orders_budgets` | `budgets-dashboard` * |
| requests | SS's | support_agent | service | `dashboard_services` | `ss-dashboard` |
| timeline | Cronograma | view_timeline | service | `orders_timeline` | `grant-dashboard` * |
| calendar | Calendário | calendar_view_week | service | `dashboard_orders_visits` **e** admin super | `dashboard-orders-admin-calendar` |
| units | Unidades | apartment | resources | `dashboard_units_assets_tags` | `dashboard-units-assets-tags` * |
| materials | Materiais | trolley | resources | `dashboard_materials` | `materials-dashboard` |
| transport | Transportes | local_shipping | resources | `dashboard_vehicles` | `rental-apportionment` * |
| idleness | Ociosidade | hourglass_empty | resources | `dashboard_teams_shifts` | `team-shifts` * |
| contracts | Contratos | contract | contracts | `dashboard_contracts_evaluations` **ou** admin super | `contracts-dashboard` * |
| evaluations | Avaliações | grading | contracts | `dashboard_contracts_evaluations` | `dashboard-contracts-evaluations` * |

\* `activeTab` igual a `screen`; nas demais, `activeTab` ausente (como nas abas atuais).

`isManagementScreen` usa a lista de 20 telas que hoje está em `getTabNavigation` no `App.tsx`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
const all = () => true;
it('ordem completa para admin super', () =>
  expect(getManagementItems(all, true).map(i => i.id)).toEqual(['orders','visits','schedule','budgets','requests',
    'timeline','calendar','units','materials','transport','idleness','contracts','evaluations']));
it('calendário exige admin super', () =>
  expect(getManagementItems(all, false).map(i => i.id)).not.toContain('calendar'));
it('admin super vê Contratos sem a permissão', () =>
  expect(getManagementItems(() => false, true).map(i => i.id)).toEqual(['contracts']));
it.each([
  ['orders-dashboard-period', 'VISITAS', 'orders'], ['orders-dashboard', 'OS', 'orders'],
  ['orders-dashboard', 'VISITAS', 'visits'], ['visits-dashboard', 'OS', 'visits'],
  ['ss-dashboard-period', 'OS', 'requests'], ['vehicles', 'OS', 'transport'],
  ['rental-contracts', 'OS', 'transport'], ['rate-contracts', 'OS', 'transport'],
  ['services-history', 'OS', null], ['dashboard-units-power-electric', 'OS', null],
] as const)('ativo em %s/%s = %s', (s, t, id) => expect(getActiveManagementId(s, t)).toBe(id));
it('dashboard não é Gestão; services-history é', () => {
  expect(isManagementScreen('dashboard')).toBe(false);
  expect(isManagementScreen('services-history')).toBe(true);
});
const ids = (slots: number, active: string | null) =>
  splitShortcuts(getManagementItems(all, true), slots, active).visible.map(i => i.id);
it('4 atalhos + Mais', () => expect(ids(5, 'orders')).toEqual(['orders','visits','schedule','budgets']));
it('ativo escondido ocupa o último lugar', () =>
  expect(ids(5, 'evaluations')).toEqual(['orders','visits','schedule','evaluations']));
it('sem Mais quando tudo cabe', () =>
  expect(splitShortcuts(getManagementItems(all, true).slice(0, 5), 5, null)).toMatchObject({ hasMore: false, visible: { length: 5 } }));
```

  Paridade (`.tsx`): renderizar `DashboardTabs` (mock de `usePermissions` como em `DashboardTabs.contracts.test.tsx`) para cada permissão sozinha, todas e nenhuma, com e sem admin super. Conferir: o conjunto de nomes dos botões, sem o texto do ícone `calendar_view_week`, é igual aos `label`; e clicar em cada botão chama `setCurrentScreen`, `setActiveTab` e `setOrdersDashboardTab` com os valores de `target` (não chamados quando ausentes).

- [ ] **Step 2: Rodar e ver falhar.** `npx jest --config jest.config.cjs components/shell/managementNav` → FAIL, módulo inexistente.
- [ ] **Step 3: Implementar `managementNav.ts`** com a tabela e as assinaturas acima.
- [ ] **Step 4: Rodar de novo** → PASS.
- [ ] **Step 5: Commit** com spec, plano e arquivos da tarefa: `feat(topo): lista única das telas de Gestão`

---

### Task 2: Atalhos redondos e folha "Mais"

**Files:**
- Create: `components/shell/ManagementShortcuts.tsx`, `components/shell/ManagementScreensSheet.tsx`
- Test: `components/shell/ManagementShortcuts.test.tsx`

**Interfaces:**
- Consumes: Tarefa 1; `BottomSheet` de `components/ui`.
- Produces:

```ts
export function getShortcutSlots(width: number): number; // <640 → 5; senão Math.floor(width / 88)
ManagementShortcuts: React.FC<{ items: ManagementItem[]; activeId: string | null;
  onSelect: (item: ManagementItem) => void; onOpenMore: () => void }>
ManagementScreensSheet: React.FC<{ isOpen: boolean; onClose: () => void; items: ManagementItem[];
  activeId: string | null; onSelect: (item: ManagementItem) => void }>
```

- [ ] **Step 1: Escrever os testes que falham** (itens = todos, admin super)

```tsx
it('largura → lugares', () => {
  expect([320, 412, 639, 880].map(getShortcutSlots)).toEqual([5, 5, 5, 10]);
});
it('mostra 4 atalhos e "Mais"; o ativo é anunciado', () => {
  // sem ResizeObserver no jsdom: usa 5 lugares
  expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label')))
    .toEqual(["OS's", 'Visitas', 'Programação', 'Orçamentos', 'Mais telas de Gestão']);
  expect(screen.getByRole('button', { name: 'Visitas' })).toHaveAttribute('aria-current', 'page');
});
it('sem tela ativa, nenhum atalho fica marcado', () => { /* activeId null → nenhum [aria-current] */ });
it('sem itens não renderiza nada', () => expect(container).toBeEmptyDOMElement());
it('tocar chama onSelect com o item; "Mais" chama onOpenMore', () => { /* conferir argumentos */ });
it('folha: 3 grupos e 13 telas; tocar fecha antes de selecionar', () => {
  // headings Atendimento, Recursos, Contratos; ordem das chamadas: ['close', 'select']
});
it('folha não mostra grupo vazio', () => { /* só item orders → sem Recursos nem Contratos */ });
```

- [ ] **Step 2: Rodar e ver falhar.** `npx jest --config jest.config.cjs ManagementShortcuts` → FAIL.
- [ ] **Step 3: Implementar os dois componentes.**
  - Atalhos: `<nav aria-label="Telas de Gestão">` em `bg-bg`, `px-2`, colunas iguais, sem rolagem. Círculo de 48 px; ativo `bg-brand text-on-brand`, demais `bg-surface text-fg`. Nome em `text-caption`, uma linha; ícone com `aria-hidden`.
  - Largura medida por `ResizeObserver`, só se existir; valor inicial de 5 lugares.
  - Folha: `BottomSheet` com `height="auto"` e título em nó React "Telas de Gestão" (texto simples vira caixa alta). Grade de 3 colunas no celular e 5 no computador. O item ativo também usa `aria-current="page"`.
- [ ] **Step 4: Rodar de novo** → PASS.
- [ ] **Step 5: Commit:** `feat(topo): atalhos redondos de Gestão e folha "Mais"`

---

### Task 3: Topo que encolhe ao rolar

**Files:**
- Create: `hooks/useCollapsingHeader.ts`
- Test: `hooks/useCollapsingHeader.test.tsx`

**Interfaces (Produces):**

```ts
export interface ScrollMetrics { scrollTop: number; scrollHeight: number; clientHeight: number }
export function nextCollapsed(current: boolean, m: ScrollMetrics): boolean;
export function useCollapsingHeader(mainRef: React.RefObject<HTMLElement | null>, enabled: boolean, resetKey: string): boolean;
```

Regras:
- Encolhe com `scrollTop > 48` **e** `scrollHeight - clientHeight > 240`; a folga evita o tremor, pois encolher aumenta a área visível.
- Abre com `scrollTop <= 8`. Entre os limites, mantém o estado.
- Escuta `scroll` no `mainRef` com `{ capture: true, passive: true }`, porque a rolagem interna não sobe.
- Ignora elemento com altura menor que metade do `main` e evento em que o `scrollTop` do elemento não mudou (`WeakMap` com o último valor; ausente = 0).
- Mudou `resetKey` ou `enabled` ficou falso → `false`.

- [ ] **Step 1: Escrever os testes que falham**

```tsx
const m = (scrollTop: number, extra = 1000) => ({ scrollTop, clientHeight: 600, scrollHeight: 600 + extra });
it.each([
  [false, m(48), false], [false, m(49), true], [true, m(30), true], [true, m(8), false],
  [false, m(100, 240), false], [false, m(100, 241), true],
])('nextCollapsed(%s, %o) = %s', (cur, metrics, out) => expect(nextCollapsed(cur, metrics)).toBe(out));
```

  Com um componente de teste (`main` de 600 px e filhos com medidas via `Object.defineProperty`), um teste para cada caso:
  - rolar o próprio `main` até 100 → encolhido; rolar um filho de 500 px → encolhido;
  - filho de 200 px → não muda;
  - encolhido por um filho, `scroll` lateral em outro filho grande com `scrollTop` 0 → continua encolhido;
  - trocar `resetKey` → aberto; `enabled=false` → sempre aberto.

- [ ] **Step 2: Rodar e ver falhar.** `npx jest --config jest.config.cjs useCollapsingHeader` → FAIL.
- [ ] **Step 3: Implementar o hook** conforme as regras.
- [ ] **Step 4: Rodar de novo** → PASS.
- [ ] **Step 5: Commit:** `feat(topo): encolher o topo conforme a rolagem`

---

### Task 4: Topos v2 (bloco colorido e tela interna)

**Files:**
- Create: `components/shell/headerParts.tsx`, `components/shell/InnerHeader.tsx`
- Modify: `components/shell/HeroHeader.tsx`
- Test: `components/shell/headersV2.test.tsx`

**Interfaces (Produces):**

```ts
// headerParts.tsx (getUserStatus sai do HeroHeader, sem mudar a regra)
export function getUserStatus(u?: Partial<User> | null): 'available' | 'busy' | 'unavailable';
export function hasQualityProblem(isConnected: boolean, status: DataQualityStatus): boolean;
NotificationBell: React.FC<{ count: number; onClick?: () => void; arrival?: ArrivalShow | null; tone: 'hero' | 'surface' }>
QualityWarning: React.FC<{ isConnected: boolean }> // DataQualityIndicator só com problema; senão null

// HeroHeader: props atuais mais
collapsed?: boolean; arrival?: ArrivalShow | null;
title?: string;             // ausente = Início (saudação, situação e cargo); presente = Gestão
collapsedTitle: string;     // nome mostrado na linha única
onOpenScreens?: () => void; // só Gestão: o título encolhido vira botão com "▾"

// InnerHeader
{ title: string; collapsed: boolean; showBackButton?: boolean; onBackClick?: () => void;
  onMenuClick?: () => void; currentUser?: Partial<User> | null; onProfileClick?: () => void;
  onNotificationsClick?: () => void; arrival?: ArrivalShow | null;
  rightAction?: React.ReactNode; titleRightElement?: React.ReactNode }
```

`hasQualityProblem`: sem conexão → `true`. Nota, latência e banda todas 0 → ainda não medido → `false`. Senão, `overallScore < 67`.

- [ ] **Step 1: Escrever os testes que falham** (mocks de `useNetworkStatus`, `UiVersionContext`, `ConnectionStrip` e `UserJobCode`)

```tsx
const q = (overallScore: number, latency = 50) =>
  ({ overallScore, currentMetrics: { latency, bandwidth: latency ? 5 : 0 } }) as DataQualityStatus;
it.each([[false, q(90), true], [true, q(0, 0), false], [true, q(66), true], [true, q(67), false]])(
  'qualidade: conectado=%s', (c, s, out) => expect(hasQualityProblem(c, s)).toBe(out));
```

  | Caso | Resultado esperado |
  |---|---|
  | Sino com 0 / 7 / 120 avisos | botão "Notificações" sempre presente; sem número / `7` / `99+` |
  | Início aberto | saudação com o primeiro nome e a situação; sem `SIGES v` |
  | Gestão aberta (`title="Gestão"`) | título "Gestão"; sem saudação nem situação |
  | Gestão encolhida (`collapsedTitle="Visitas"`) | botão "Visitas, trocar de tela" chama `onOpenScreens` |
  | Interna com voltar | "Voltar" chama `onBackClick`; sem "Abrir perfil"; título em `h1` |
  | Interna sem voltar, com usuário | "Abrir perfil" presente |
  | Interna sem usuário (Ajustes, Perfil) | sem foto e sem sino; `rightAction` presente |
  | Interna aberta e encolhida | `titleRightElement` presente nas duas; só um `h1` |

- [ ] **Step 2: Rodar e ver falhar.** `npx jest --config jest.config.cjs headersV2` → FAIL.
- [ ] **Step 3: Implementar.**
  - Os dois topos são `sticky top-0 z-20`, têm `season-trim` e terminam com `ConnectionStrip`.
  - `titleRightElement` contém um modal: manter na mesma posição da árvore ao encolher, para não perder o estado.
  - Encolhido: linha única de 56 px. Início não tem "▾". O olho fica no Início e em Gestão, também encolhido.
  - Gestão aberta no computador: foto, título e ações na mesma linha (`md:`), sem a segunda linha do celular.
  - `InnerHeader`: `bg-surface`, sem borda, título `text-title` com `truncate`.
  - Transição de 200 ms com `motion-reduce:transition-none`.
- [ ] **Step 4: Rodar de novo** → PASS.
- [ ] **Step 5: Commit:** `feat(topo): bloco de Gestão e topo claro das telas internas`

---

### Task 5: Fonte do visual novo

**Files:**
- Create: `assets/fonts/figtree-latin.woff2`, `assets/fonts/figtree-latin-ext.woff2`, `assets/fonts/Figtree-OFL.txt`
- Modify: `fonts.css`, `index.css` (`:root.ui-v2`), `assets/fonts/README.md`, `docs/PLANO_DESIGN_ESTILO_NUBANK.md` (D2)
- Test: `tests/app/localFonts.test.ts`

**Interfaces:** Produces o token `--font-sans` do v2, usado por todo o app sem mudança nos componentes.

- [ ] **Step 1: Escrever o teste que falha.** No teste existente, `toHaveLength(3)` passa a `toHaveLength(5)`, e entram, com `index = read('index.css')`:

```ts
const v2 = index.match(/:root\.ui-v2 \{[\s\S]*?\n\}/)![0];
it('v2 usa Figtree, com Inter de reserva', () =>
  expect(v2).toContain('--font-sans: "Figtree", "Inter", sans-serif;'));
it('títulos do v2 em peso 600', () => {
  expect(v2).toContain('--text-display--font-weight: 600;');
  expect(v2).toContain('--text-title--font-weight: 600;');
});
it('v1 continua em Inter', () => expect(index).toContain('--font-sans: "Inter", "sans-serif";'));
it('Figtree declarada nos dois arquivos', () =>
  expect(css.match(/font-family: 'Figtree'/g)).toHaveLength(2));
```

- [ ] **Step 2: Rodar e ver falhar.** `npx jest --config jest.config.cjs localFonts` → FAIL.
- [ ] **Step 3: Implementar.**
  - Na pasta temporária, `npm pack @fontsource-variable/figtree@5` e extrair. Copiar os dois arquivos variáveis normais (`latin` e `latin-ext`, eixo `wght`) e a licença com os nomes acima. Nenhuma dependência nova no `package.json`.
  - Em `fonts.css`, duas declarações iguais às da Inter: `font-family: 'Figtree'`, `font-weight: 400 700`, `font-display: swap` e os mesmos `unicode-range`.
  - Definir os três tokens em `:root.ui-v2`, registrar a origem no README das fontes e atualizar a decisão D2.
- [ ] **Step 4: Rodar o teste e `npm run build`** → PASS, e `ls dist/assets | grep -i figtree` lista dois `.woff2`. O service worker já guarda `/assets/` no primeiro uso; no Android a fonte vai dentro do app.
- [ ] **Step 5: Commit:** `feat(design): fonte Figtree no visual novo`

---

### Task 6: Integração, Perfil e conferência

**Files:**
- Modify: `components/shell/Layout.tsx`, `App.tsx` (`getTabNavigation`, `isHeroScreen`, uso do `Layout`), `views/Users/ProfileScreen.tsx`, `docs/PLANO_DESIGN_ESTILO_NUBANK.md`
- Test: `components/shell/Layout.header.test.tsx`, `views/Users/ProfileScreen.test.tsx`

**Interfaces:**
- Consumes: tudo o que as Tarefas 1 a 4 produzem.
- Produces, prop nova do `Layout`:

```ts
management?: { items: ManagementItem[]; activeId: string | null; onSelect: (item: ManagementItem) => void };
```

- [ ] **Step 1: Escrever os testes que falham** (mock de `useUiVersion` com `isV2` variável)

  | Caso | Resultado esperado |
  |---|---|
  | v1, tela interna | `SIGES v` no topo; sem o sino novo |
  | v1, com `tabNavigation` e `management` | abas atuais presentes; sem `nav` "Telas de Gestão" |
  | v2, `dashboard` | saudação; sem atalhos |
  | v2, com `management` | título "Gestão" e atalhos; `tabNavigation` não aparece |
  | v2, "Mais" e depois "Avaliações" | folha fecha e `onSelect` recebe `evaluations` |
  | v2, `main` rolado e depois outra `currentScreen` com o mesmo título | encolhe (sem atalhos) e abre de novo, com `scrollTop` 0 |
  | v2, `services-history` (`activeId` null, título vazio), encolhido | botão "Gestão, trocar de tela" |
  | Perfil próprio, v2 / v1 | `SIGES vteste` no fim da tela / ausente |
  | Perfil próprio, `available` | grupo "Estilo do app" com opções "Atual" e "Novo"; a em uso marcada; tocar na outra chama `setUiVersion('v2')` / `('v1')` |
  | Perfil sem `available`, ou de outro usuário | grupo "Estilo do app" ausente |

- [ ] **Step 2: Rodar e ver falhar.** `npx jest --config jest.config.cjs Layout.header ProfileScreen` → FAIL nos casos v2.
- [ ] **Step 3: Integrar no `Layout`.**
  - v2: `HeroHeader` em `dashboard` ou com `management`; senão `InnerHeader`. v1: `Header` com as mesmas props de hoje.
  - `useCollapsingHeader(mainRef, isV2, currentScreen ?? title)`; no v2, `scrollTop = 0` também quando `currentScreen` muda.
  - Atalhos ficam abaixo do `HeroHeader` e só com o topo aberto. A folha fica montada no `Layout`, aberta por "Mais" ou pelo título encolhido.
  - `collapsedTitle` em Gestão: nome do item ativo; sem ativo, `title`; vazio, "Gestão". No Início: "Meu Painel".
  - A área de segurança do celular usa `bg-hero` nos dois blocos coloridos.
- [ ] **Step 4: Integrar no `App.tsx`.**
  - `getTabNavigation` passa a usar `isManagementScreen(currentScreen)` no lugar da lista repetida.
  - `management` só quando `isUiV2 && isManagementScreen(currentScreen)`. O `onSelect` aplica, nesta ordem: `ordersTab`, `screen` e `activeTab`, os dois opcionais só se existirem.
  - `isHeroScreen = isUiV2 && (currentScreen === 'dashboard' || isManagementScreen(currentScreen))`.
- [ ] **Step 5: Versão no Perfil.** Última linha do conteúdo, só com `isV2` e no próprio perfil: `SIGES v{__BUILD_ID__}`, `text-caption`, centralizada e selecionável.
- [ ] **Step 6: Escolha do estilo no Perfil.** Trocar o botão "Visual novo (beta)" do `rightAction` por um cartão no fim do conteúdo, antes da versão: título "Estilo do app" e `role="radiogroup"` com "Atual" (`v1`) e "Novo" (`v2`), 44 px de altura. Só com `uiV2Available` e no próprio perfil. Não mudar `UiVersionContext`: a preferência salva continua valendo.
- [ ] **Step 7: Rodar os testes da tarefa** → PASS.
- [ ] **Step 8: Verificação completa.** `npx tsc --noEmit && npm test && npm run lint:eslint && npm run build` → tudo termina sem erro.
- [ ] **Step 9: Registrar em `PLANO_DESIGN_ESTILO_NUBANK.md`** que a F2 agora cobre Gestão e telas internas, com link para a spec.
- [ ] **Step 10: Commit:** `feat(topo): estilo Nubank em Gestão e nas telas internas (visual novo)`
- [ ] **Step 11: Conferência do usuário**, com `npm run dev` e **Perfil → Estilo do app → Novo**, no computador e no celular, claro e escuro:
  - Início, OS's, Calendário e Cronograma: rolar para baixo, para cima e para o lado.
  - Avaliações pelo "Mais"; Unidades (sem voltar); uma OS aberta (com voltar); Ajustes e Perfil.
  - Fonte: acentos, números em tabelas e nomes longos sem corte.
  - Voltar para "Atual": o topo e a fonte atuais voltam iguais.
  - No Android: cor da barra de status em Gestão e botão voltar fechando a folha "Mais".
