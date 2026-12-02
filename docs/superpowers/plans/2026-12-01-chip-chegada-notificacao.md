# Chip de chegada de notificação — Plano de implementação

> **Para agentes:** use superpowers:executing-plans. Passos com checkbox.

**Goal:** Ao chegar qualquer notificação, um chip (avatar + remetente + trecho da mensagem) desliza da margem direita logo abaixo do header, fica 1,5 s e recolhe.

**Architecture:** Reaproveita o evento `siges:notification-arrival` e o hook `useNotificationArrival` (fila, dedupe, preload). O hook passa a ser consumido uma vez no `Layout`, que alimenta o novo `NotificationArrivalToast` e o pulso do badge do `Header`. A troca logo→avatar do Header é removida.

**Tech Stack:** React 19, Tailwind + `index.css` (keyframes), Jest (node para hook, jsdom para UI).

**Spec:** design aprovado na conversa de 2026-12-01 (sem arquivo separado).

## Global Constraints
- Visível 1,5 s; entrada ~250 ms e saída ~250 ms → `ARRIVAL_DURATION_MS = 2000` (total).
- Vale para qualquer notificação (sistema inclusive); fila máx. 3 e regras de `enqueueArrival` inalteradas.
- `prefers-reduced-motion`: só fade. `aria-live="polite"`. Toque no chip chama `onNotificationsClick`.
- Imports relativos; pt-BR; sem `toLocale*String`.

## Review Focus
- Notificação do sistema (sem remetente/foto): mostra logo, título e corpo.
- Mensagem vazia ou muito longa: não quebra o layout (`truncate`).
- Rajada do mesmo remetente: só o último chip.
- Chip não bloqueia cliques fora dele (`pointer-events` só no chip).
- Header sem `arrival` (outros usos): renderiza normal.

---

### Task 1: Payload e duração do hook
**Files:** Modify `hooks/useNotificationArrival.ts`; Test `hooks/useNotificationArrival.test.ts`
**Interfaces:**
- Produces: `NotificationArrival { id; senderId: string|null; avatarUrl: string|null; senderName: string|null; title: string; message: string }`; `ArrivalShow { key; avatarUrl; senderName; title; message }`; `ARRIVAL_DURATION_MS = 2000`.
- [ ] Ajustar o helper `n()` do teste para o novo payload e adicionar `it('ARRIVAL_DURATION_MS cobre 1,5 s visível + animações')` esperando `2000`; rodar e ver falhar.
- [ ] Implementar os campos novos e repassá-los ao `setCurrent`; duração 2000.
- [ ] `npx jest --config jest.config.cjs hooks/useNotificationArrival.test.ts` → PASS.

### Task 2: Componente do chip + CSS
**Files:** Create `components/notifications/NotificationArrivalToast.tsx`, `components/notifications/NotificationArrivalToast.test.tsx`; Modify `index.css`
**Interfaces:** Consumes `ArrivalShow`. Produces `NotificationArrivalToast({ arrival: ArrivalShow | null; onClick?: () => void })`.
- [ ] Testes UI: (a) `arrival=null` não renderiza nada; (b) com arrival mostra `senderName` e `message`; (c) sem `senderName` mostra `title`; (d) sem `avatarUrl` com `senderName` mostra iniciais, sem nome mostra `/siges_logo.png`; (e) clique chama `onClick`. Rodar → FAIL.
- [ ] Implementar: `role="status" aria-live="polite"`, `key={arrival.key}` para reiniciar animação, classe `animate-notif-chip`, `pointer-events-auto`, `max-w-[18rem]`, textos com `truncate`.
- [ ] `index.css`: substituir keyframes/classes antigas (`notif-avatar-in-out`, `notif-logo-out-in`, `animate-notif-avatar/logo-out`) por `notif-chip-in-out` (2 s: 0–12,5% entra de `translateX(110%)`, 12,5–87,5% parado, 87,5–100% sai) e `.animate-notif-chip`; manter `animate-notif-badge` (2 s); reduced-motion → fade.
- [ ] `npx jest --config jest.config.cjs components/notifications/NotificationArrivalToast.test.tsx` → PASS.

### Task 3: Integração (App, Layout, Header)
**Files:** Modify `App.tsx` (~992), `components/shell/Layout.tsx`, `components/shell/Header.tsx`
- [ ] `App.tsx`: anunciar também `senderName: loaded?.userFromNameShort ?? null`, `title: loaded?.title ?? ''`, `message: loaded?.body ?? ''`.
- [ ] `Layout.tsx`: chamar `useNotificationArrival()` uma vez; entre o bloco do header e o `<main>` inserir `<div className="relative h-0 z-40 pointer-events-none"><div className="absolute right-0 top-2"><NotificationArrivalToast arrival={arrival} onClick={onNotificationsClick}/></div></div>`; passar `arrival` ao `Header`.
- [ ] `Header.tsx`: remover o hook e a troca logo→avatar; receber `arrival?: ArrivalShow | null` e pulsar o badge (`animate-notif-badge`, key por `arrival.key`) em toda chegada; manter `sr-only` fora (o chip já anuncia).
- [ ] `npx tsc --noEmit && npm test && npm run lint:eslint` sem erros.
- [ ] Commit: `feat(notificacoes): chip de chegada abaixo do header`.
