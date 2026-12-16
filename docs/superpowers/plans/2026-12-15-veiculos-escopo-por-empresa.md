# Veículos: escopo por empresa e modo consulta — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development ou superpowers:executing-plans. Steps usam checkbox.

**Goal:** usuário com `company_id <> 1` vê só veículos da própria empresa e só executa as ações que a permissão libera.

**Architecture:** um hook único resolve a empresa de escopo; `VehicleList` já aceita a prop `companyId` (esconde barra de empresas e avatares), então o escopo entra por ela. Botões passam a respeitar `canCreate/canEdit/canDelete`. O serviço filtra no banco e uma RLS protege a tabela.

**Tech Stack:** React 19, TS, Jest + Testing Library, Supabase.

**Spec:** docs/superpowers/specs/2026-12-15-veiculos-escopo-por-empresa-design.md

## Global Constraints
- Imports relativos; método novo no dataService no formato proxy tipado (sem `.bind`).
- Exclusão: `ConfirmDeleteModal`, botão vermelho (já existe).
- Empresa 1 = sem restrição. Migration é aplicada manualmente pelo usuário.

## Review Focus
- Usuário sem `companyId` (null): não deve ver todos; lista vazia.
- `companyId` numérico vs string ("1" vs 1): comparação por `String()`.
- Veículo sem empresa (`companyId` undefined): não aparece para usuário escopado.
- Permissão ainda carregando: não piscar botões de escrita.
- Troca de usuário/logout: nada em cache de outra empresa (`queryClient.clear()` já cobre; conferir).

---

### Task 1: Hook de escopo de empresa

**Files:** Create `hooks/useCompanyScope.ts`; Test `hooks/useCompanyScope.test.tsx`

**Interfaces:** Produces `useCompanyScope(): { scopedCompanyId: string | null; isRestricted: boolean }` — `isRestricted` = há usuário e `String(companyId) !== '1'`; `scopedCompanyId` = `String(companyId)` quando restrito, senão `null`. Usuário sem `companyId` ⇒ restrito com `scopedCompanyId = 'none'`.

- [ ] Teste: empresa '1' ⇒ `{null,false}`; '8' ⇒ `{'8',true}`; companyId ausente ⇒ `{'none',true}`; sem usuário ⇒ `{null,false}`. Rodar: `npx jest --config jest.config.cjs hooks/useCompanyScope` (falha).
- [ ] Implementar com `useAuth()`. Rodar (passa).
- [ ] Commit.

### Task 2: Serviço filtra por empresa

**Files:** Modify `services/orders/vehiclesService.ts`, `services/dataService.ts` (assinatura do proxy); Test `services/orders/vehiclesService.test.ts`

**Interfaces:** `getVehicles(companyId?: string | null): Promise<Vehicle[]>` — com `companyId` aplica `.eq('company_id', Number(companyId))`; `'none'` retorna `[]` sem consultar.

- [ ] Teste com supabase mockado: com id chama `.eq('company_id', 8)`; sem id não chama; `'none'` ⇒ `[]`.
- [ ] Implementar; ajustar proxy (os tipos via `Parameters<>` acompanham). Rodar `npx tsc --noEmit` e o teste.
- [ ] Verificar `services/offline/` se intercepta `getVehicles` (argumento novo não pode quebrar o cache de leitura; chave deve incluir o argumento).
- [ ] Commit.

### Task 3: VehicleList — escopo e modo consulta

**Files:** Modify `views/Vehicles/VehicleList.tsx`; Test `views/Vehicles/VehicleList.test.tsx`

**Interfaces:** Consumes `useCompanyScope`, `usePermissions().canCreate/canEdit/canDelete`.

- [ ] Testes (mockar hook e permissões): (a) escopado '8' lista só 'Saveiro', sem 'Todas' nem avatar, chama `getVehicles('8')`; (b) sem `canCreate` não existe botão "Novo Veículo"; sem `canEdit`/`canDelete` somem Editar/Excluir; (c) empresa 1 mantém comportamento atual (testes existentes seguem verdes).
- [ ] Implementar: `fixedCompanyId` efetivo = prop `?? scopedCompanyId ?? undefined`; passar ao `getVehicles`; condicionar os três botões às permissões de `dashboard_vehicles_crud`; `companyId` padrão do veículo novo = empresa de escopo.
- [ ] Cabeçalho simples (nome da empresa + contagem) quando restrito, usando `getVehiclesCompaniesInfo`.
- [ ] Rodar `npx tsc --noEmit && npm test`; commit.

### Task 4: Abas Contratos e Custos Mensais

**Files:** Modify `views/Vehicles/RentalContractList.tsx`, `RateContractList.tsx`, `CostsPeriod.tsx` (+ testes ao lado, se existirem; senão criar um por tela)

- [ ] Teste por tela: usuário escopado só vê itens cujo veículo é da empresa e não vê a barra de empresas; botões de escrita seguem `canCreate/canEdit/canDelete` da própria chave de permissão da aba.
- [ ] Implementar: forçar `selectedCompanyId` ao `scopedCompanyId` e esconder a barra (mesmo padrão da Task 3); ler a chave de permissão em `VehiclesDashboardAdminScreen.tsx` (`dashboard_vehicles_rentals`, `dashboard_vehicles_costs_periods`).
- [ ] Commit.

### Task 5: RLS no banco (aplicada por você)

**Files:** Create `dev/supabase/migrations/<AAAAMMDD>_vehicles_rls_por_empresa.sql`

- [ ] Via MCP `supabase-ro`: confirmar RLS atual de `vehicles`, a coluna `users.company_id` e se há função auxiliar de empresa do usuário.
- [ ] Escrever policy de SELECT: empresa 1 vê tudo; demais `company_id = <empresa do usuário>`. Escrita fica para quem tem permissão (não alterar além do escopo). Usar `CREATE POLICY` idempotente (`DROP POLICY IF EXISTS` antes). Sem `CASCADE`.
- [ ] Entregar o SQL e o passo a passo (um comando de cada vez), e como validar logado com usuário de outra empresa.
- [ ] Commit.

### Task 6: Verificação final
- [ ] `npx tsc --noEmit && npm test && npm run lint:eslint` — tudo verde.
- [ ] Conferir manualmente no app: empresa 1 vs. usuário de outra empresa só com consulta.
