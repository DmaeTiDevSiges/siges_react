# Faixa de Km disponível — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (ou subagent-driven-development) tarefa a tarefa. Passos em checkbox.

**Goal:** aceitar Km de veículo quando a faixa estiver livre, em vez de exigir Km >= último lançamento.

**Architecture:** consulta de conflito no `vehicleRentalService` (aviso na tela) + trigger no Postgres (garantia).

**Tech Stack:** React, TypeScript, Supabase/Postgres, Jest.

**Spec:** `docs/superpowers/specs/2026-12-07-faixa-km-veiculo-design.md`

## Global Constraints
- Conflito: `início < fim_outro` e `fim > início_outro`; encostar é permitido.
- Um só campo (> 0): conflito se `início_outro < valor < fim_outro`.
- Ocupada: mesmo veículo, outro registro, não excluído (linha e visita), início > 0 e fim > início.
- Mensagem: `Faixa ocupada: A–B (visita X)`, números em pt-BR.
- Salto: `início - maiorKmFinal > 500` pede confirmação (só na tela, nunca no banco); exatamente 500 não pede; sem referência não pede.
- Migration aplicada manualmente pelo usuário. Respostas e textos em pt-BR.

## Review Focus
- Sem internet: a tela não bloqueia; o trigger recusa na sincronização e o erro aparece na fila.
- Sobreposição antiga já gravada: editar A/D ou excluir a linha continua funcionando.
- Apagar o Km (null/0) é sempre aceito.
- Dois usuários no mesmo veículo ao mesmo tempo: só um grava (lock no trigger).
- Falha na consulta de conflito: a tela segue e deixa o banco decidir.

### Task 1: Consulta de conflito
**Files:** Modify `services/orders/vehicleRentalService.ts` (junto de `getPreviousVehicleOdometer`), `services/dataService.ts`, `services/offline/offlineLayer.ts` (`OPTIONAL_READ_FALLBACKS` e lista de leituras, como `getPreviousVehicleOdometer`). Test: `services/orders/vehicleKmConflict.test.ts`.

**Produces:** `findVehicleKmConflict(vehicleId: string, excludeRowId: string, start: number | null, end: number | null): Promise<{ start: number; end: number; visitMask: string } | null>`

- [ ] Teste, com ocupada 1000–1020: `(1020,1040)` → null; `(980,1000)` → null; `(1010,1030)`, `(990,1050)`, `(1010,null)`, `(null,1010)` → conflito; `(null,null)`, `(0,0)` → null.
- [ ] Rodar `npx jest --config jest.config.cjs vehicleKmConflict` e ver falhar.
- [ ] Implementar: filtrar no servidor em `orders_visits_vehicles` com `orders_visits!inner(ov_mask,is_deleted)`, `limit(1)`; `end` 0 conta como vazio. Erro da consulta é lançado. Fallback offline devolve null (sem cache da leitura se a chave incluir os valores digitados).
- [ ] Teste passa; commit.

### Task 2: Tela
**Files:** Modify `views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList.tsx` (`handleUpdateKm`, texto sob o Início) e o `.test.tsx` ao lado.

**Consumes:** `dataService.findVehicleKmConflict`.

- [ ] Testes: trocar "Início abaixo do lançamento anterior mantém o valor original" por (a) início 900 sem conflito grava `('10', 900, undefined)` após confirmar; (b) com conflito `{start:880,end:950,visitMask:'V-1'}` restaura 1000, não grava e mostra `Faixa ocupada: 880–950 (visita V-1)`; (c) consulta rejeitada ainda grava. Adicionar o mock `findVehicleKmConflict` (null por padrão).
- [ ] Ver falhar.
- [ ] Implementar: remover o bloqueio por `lastKm`; após a validação fim < início, consultar o conflito com a faixa resultante (`newStart`, `newEnd`), antes da confirmação de percurso alto e sem repetir quando `confirmed`. Texto: `Último Km final registrado (lançamento anterior): N`, sem a exigência.
- [ ] `npx tsc --noEmit && npm test && npm run lint:eslint`; commit.

### Task 2b: Confirmação de salto acima de 500 km
**Files:** Modify `services/orders/vehicleRentalService.ts` (`getPreviousVehicleOdometer`), `views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList.tsx` e o `.test.tsx`; ficam junto de `needsKmConfirmation` a constante `KM_JUMP_LIMIT = 500` e a função `isKmJump(start: number | undefined, lastKm: number | null): boolean`.

- [ ] Testes (referência 990): início 1491 com fim 1500 abre `Confirmar quilometragem` e só grava após `Confirmar`; início 1490 grava direto; referência null grava direto; `Corrigir` restaura sem gravar. Ver falhar.
- [ ] `getPreviousVehicleOdometer`: ordenar por `recorder_end` desc (maior Km final), não por `id`.
- [ ] No diálogo, quando for salto: `Início N está D km acima do maior registrado (R). Confirmar?`. Se também for percurso alto, um único diálogo mostra os dois avisos. A confirmação vale só quando o início muda.
- [ ] Texto sob o Início: `Maior Km final registrado: N`.
- [ ] `npx tsc --noEmit && npm test && npm run lint:eslint`; commit.

### Task 3: Trigger no banco
**Files:** Create `dev/supabase/migrations/20261237_guard_vehicle_km_overlap.sql` e `_DOWN.sql`.

- [ ] Função `fc_orders_visits_vehicles_km_overlap_guard()` + trigger `BEFORE INSERT OR UPDATE ON public.orders_visits_vehicles`. Sai sem validar se: `cost_type` não é `odometer`; linha excluída; ou UPDATE sem mudança em `recorder_start`, `recorder_end`, `vehicle_id`, `is_deleted`. Antes de consultar: `pg_advisory_xact_lock(hashtext('ovv_km'), NEW.vehicle_id::int)`. Aplica as regras de Global Constraints e faz `RAISE EXCEPTION` com a mensagem padrão. A `_DOWN` remove trigger e função.
- [ ] Incluir no fim do arquivo consulta somente leitura que lista sobreposições já existentes.
- [ ] Usuário aplica no SQL Editor; conferir na tela um Km livre (grava) e um ocupado (recusa); commit.
