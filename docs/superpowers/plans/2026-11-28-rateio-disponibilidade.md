# Rateio da Disponibilidade na Tela da Unidade — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar na tela da unidade o rateio de cada posição e a soma dos rateios do setor selecionado.

**Architecture:** Duas funções puras em `utils/availabilityRate.ts` devolvem texto e tom; `UnitView.tsx` só exibe. Os dados já chegam em `item.originalData`, online e offline.

**Tech Stack:** React 19, TypeScript, Tailwind, Jest (projeto `node`).

**Spec:** `docs/superpowers/specs/2026-11-28-rateio-disponibilidade-design.md`

## Global Constraints

- Textos exatos: `Rateio 33,33%`, `Rateio 0% de 33,33%`, `Soma dos rateios: 100%`, `diferente de 100%`.
- Percentual com até 2 casas, vírgula decimal, sem zeros à direita.
- Diferença de até 0,1 ponto de 100% é tratada como 100%.
- Destaque âmbar e aviso só para `canCreate('units_assets_tags')`.
- Sem mudança em serviços, cálculo do percentual ou banco (sem migration).
- Imports relativos no app.
- `views/Settings/Clients/Units/UnitView.tsx` já tem alteração não commitada do trabalho offline: não reverter, não incluir em commit sem o usuário pedir.
- Commits só com autorização do usuário.

## Review Focus

- Valores vindos como texto (`"0.33333"`) ou nulos: tratados como número, nulo vale 0, nunca `NaN%` (Task 1).
- Valor contando maior que o cadastrado (rateio reduzido depois do informe): selo cinza `Rateio 50% de 33,33%`, sem esconder o que o card do setor soma. Decisão do plano; a spec não cobre (Task 1).
- Cadastro zerado com valor ainda contando: `Rateio 50% de 0%`, cinza (Task 1).
- Soma nos limites 99,9 e 100,1: completa; 99,89 e 100,11: diferente (Task 1).
- Tela estreita: título, total e botões XLS/PDF quebram linha sem sobrepor (Task 2).

---

### Task 1: Funções de rateio

**Files:**
- Create: `utils/availabilityRate.ts`
- Test: `utils/availabilityRate.test.ts`

**Interfaces:**
- Produces:
  - `type RateTone = 'green' | 'red' | 'gray'`
  - `getRateBadge(configured: unknown, current: unknown): { label: string; tone: RateTone }`
  - `getRateTotal(rows: { asset_available_rate?: unknown }[]): { label: string; isComplete: boolean }`
  - Os rateios são frações de 0 a 1.

- [ ] **Step 1: Escrever o teste que falha**

```ts
import { getRateBadge, getRateTotal } from './availabilityRate';

const rows = (...rates: unknown[]) => rates.map(r => ({ asset_available_rate: r }));

describe('getRateBadge', () => {
    it.each([
        [0.33333, 0.33333, 'Rateio 33,33%', 'green'],
        ['0.33333', '0.33333', 'Rateio 33,33%', 'green'],
        [0.5, 0.5, 'Rateio 50%', 'green'],
        [0.125, 0.125, 'Rateio 12,5%', 'green'],
        [0.33333, 0, 'Rateio 0% de 33,33%', 'red'],
        [0.33333, null, 'Rateio 0% de 33,33%', 'red'],
        [0.5, 0.25, 'Rateio 25% de 50%', 'red'],
        [0, 0, 'Rateio 0%', 'gray'],
        [null, undefined, 'Rateio 0%', 'gray'],
        [0.33333, 0.5, 'Rateio 50% de 33,33%', 'gray'],
        [0, 0.5, 'Rateio 50% de 0%', 'gray'],
    ])('cadastrado %p, contando %p', (configured, current, label, tone) => {
        expect(getRateBadge(configured, current)).toEqual({ label, tone });
    });
});

describe('getRateTotal', () => {
    it.each([
        [[0.33333, 0.33333, 0.33333], 'Soma dos rateios: 100%', true],
        [['0.5', '0.5'], 'Soma dos rateios: 100%', true],
        [[0.999], 'Soma dos rateios: 100%', true],
        [[1.001], 'Soma dos rateios: 100%', true],
        [[0.9989], 'Soma dos rateios: 99,89%', false],
        [[1.0011], 'Soma dos rateios: 100,11%', false],
        [[0.4, 0.5], 'Soma dos rateios: 90%', false],
        [[null, undefined], 'Soma dos rateios: 0%', false],
    ])('%p', (rates, label, isComplete) => {
        expect(getRateTotal(rows(...rates))).toEqual({ label, isComplete });
    });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest --config jest.config.cjs utils/availabilityRate.test.ts`
Expected: FAIL, módulo `./availabilityRate` não encontrado.

- [ ] **Step 3: Implementar as duas funções em `utils/availabilityRate.ts`**

Regras do selo, nesta ordem: diferença entre os valores menor que `1e-6` → `Rateio X` (`green`, ou `gray` se zero); contando menor que o cadastrado → `Rateio C de X`, `red`; maior → mesmo texto, `gray`. No total, quando completo o texto é sempre `100%`; a comparação com a tolerância precisa de folga para ponto flutuante.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx jest --config jest.config.cjs utils/availabilityRate.test.ts`
Expected: PASS, 19 testes.

- [ ] **Step 5: Commit (se autorizado)**

```bash
git add utils/availabilityRate.ts utils/availabilityRate.test.ts
git commit -m "feat(disponibilidade): calcula selo e soma dos rateios"
```

---

### Task 2: Exibição na tela da unidade

**Files:**
- Modify: `views/Settings/Clients/Units/UnitView.tsx` (cabeçalho da seção "Disponibilidade" e linha de selos do card da posição)

**Interfaces:**
- Consumes: `getRateBadge` e `getRateTotal` da Task 1; `item.originalData.asset_available_rate`, `item.originalData.last_asset_available_rate`; `canCreate` já disponível no componente.

- [ ] **Step 1: Adicionar o selo ao card da posição**

No mesmo contêiner do selo de `item.details`, com as mesmas classes de forma e fonte. Cores: `green` = `bg-emerald-500/10 text-emerald-600 dark:text-emerald-400`; `red` = `bg-red-500/10 text-red-600 dark:text-red-400`; `gray` = as classes do selo existente.

- [ ] **Step 2: Adicionar o total ao cabeçalho**

Ao lado do `h3` "Disponibilidade", calculado sobre `availabilityItems.map(i => i.originalData)`. Não renderizar com `isLoadingAvailability` ou lista vazia. Se `!isComplete && canCreate('units_assets_tags')`: texto âmbar (`text-amber-600 dark:text-amber-400`), ícone `warning` e `diferente de 100%`; nos demais casos, cinza sem aviso. Usar `flex-wrap` e `gap` no cabeçalho e no grupo do título.

- [ ] **Step 3: Verificação completa**

Run: `npx tsc --noEmit && npm test && npm run lint:eslint`
Expected: tsc sem erros, testes passando, ESLint sem erros (avisos são aceitos).

- [ ] **Step 4: Conferir na tela**

Com `npm run dev`, abrir uma unidade com setores e conferir: posição disponível (verde), indisponível (vermelho), soma diferente de 100% com e sem permissão de edição, largura de celular (~360px) e tema claro e escuro. Informar ao usuário o que não foi possível conferir.
