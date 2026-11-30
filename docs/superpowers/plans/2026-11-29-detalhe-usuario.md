# Detalhe Usuário Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicar em um usuário na lista abre direto a tela de abas, titulada "Detalhe Usuário".

**Architecture:** `App.tsx` calcula `viewingOtherUser` com uma função pura e passa à `ProfileScreen`. A tela `user-details` / `UserViewScreen` deixa de existir.

**Tech Stack:** React 19, TypeScript, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-detalhe-usuario-design.md`

## Global Constraints

- Título ao ver outra pessoa: `Detalhe Usuário`; no próprio acesso: `Perfil`.
- Outra pessoa: sem Sair, tema, "Visual novo" e kit; disponibilidade só para leitura.
- Permissões de edição inalteradas.
- Há alterações não commitadas de outra frente na branch: não commitar sem pedido do usuário; nunca `git add -A`.

## Review Focus

- Abrir a si mesmo pela lista: conta como próprio perfil (título "Perfil", com Sair). Teste na Task 1.
- Abrir outro usuário, sair pelo menu e tocar no próprio avatar: deve mostrar o próprio perfil. Conferência manual na Task 2.
- Voltar (seta e Android) de usuário aberto pela lista: vai à lista; pela empresa: à empresa. Teste na Task 2.
- Usuário logado ainda não carregado: `viewingOtherUser` verdadeiro se há selecionado (esconde o Sair). Teste na Task 1.
- Tela de carregamento da `ProfileScreen` usa o mesmo título. Teste na Task 1.

---

### Task 1: ProfileScreen em modo "outra pessoa"

**Files:**
- Modify: `app/screenBack.ts`, `app/screenBack.test.ts`, `views/Users/ProfileScreen.tsx`
- Create: `views/Users/ProfileScreen.test.tsx`

**Interfaces:**
- Produces: `isViewingOtherUser(selected: { uuid?: string } | null, current: { uuid?: string } | null): boolean`; prop `viewingOtherUser?: boolean` (padrão `false`) em `ProfileScreen`.

- [ ] **Step 1: Testes que falham**

Em `app/screenBack.test.ts`:

```ts
describe('isViewingOtherUser', () => {
    it('sem selecionado ou selecionado = logado é o próprio perfil', () => {
        expect(isViewingOtherUser(null, { uuid: 'a' })).toBe(false);
        expect(isViewingOtherUser({ uuid: 'a' }, { uuid: 'a' })).toBe(false);
    });
    it('uuid diferente, ou logado ainda não carregado, é outra pessoa', () => {
        expect(isViewingOtherUser({ uuid: 'b' }, { uuid: 'a' })).toBe(true);
        expect(isViewingOtherUser({ uuid: 'b' }, null)).toBe(true);
    });
});
```

Em `views/Users/ProfileScreen.test.tsx`: mockar `dataService` (Proxy cujos métodos resolvem `null`/`[]`; `getUserSignatureUrl` retorna `''`), `usePermissions` e `useUiVersion` (`available: true`), e envolver em `QueryClientProvider`. Casos:
- com `viewingOtherUser`: aparece "Detalhe Usuário"; `queryByTitle('Sair')`, `'Alternar Tema'` e `'Experimentar o visual novo'` são nulos; `#availability-button` fica dentro de um `button` desabilitado.
- sem a prop: aparece "Perfil"; `getByTitle('Sair')` existe; o botão de disponibilidade está habilitado.
- `user={undefined}` com `viewingOtherUser` (carregando): título "Detalhe Usuário".

- [ ] **Step 2:** `npx jest --config jest.config.cjs app/screenBack.test.ts views/Users/ProfileScreen.test.tsx` → FAIL.

- [ ] **Step 3: Implementar**
- `isViewingOtherUser` em `app/screenBack.ts`.
- `ProfileScreen`: título derivado da prop nos dois `<Layout>`; `rightAction={undefined}` quando outra pessoa; botão de disponibilidade com `disabled`, sem hover/cursor de clique, e rótulo "Está" em vez de "Estou".

- [ ] **Step 4:** mesmo comando → PASS.

### Task 2: Navegação direta e remoção da tela antiga

**Files:**
- Modify: `app/screenBack.ts`, `app/screenBack.test.ts`, `views/Settings/SettingsRouter.tsx`, `App.tsx`, `app/routes.tsx`
- Delete: `views/Settings/Users/UserViewScreen.tsx`

**Interfaces:**
- Consumes: `isViewingOtherUser`, prop `viewingOtherUser`.
- Produces: `profileBackTarget(viewingOtherUser: boolean, openedFromCompany: boolean): 'company-details' | 'all-users' | null`.

- [ ] **Step 1:** em `app/screenBack.test.ts`, o caso "usuário editado pela consulta" passa a se chamar "usuário aberto pela lista volta para a lista" e espera `'all-users'`. Rodar → FAIL.

- [ ] **Step 2: Implementar**
- `profileBackTarget`: retornar `'all-users'`; atualizar o comentário.
- `SettingsRouter`: `onSelectUser` faz `setSelectedUser(user); nav('profile')`; remover o `case 'user-details'`, `'user-details'` de `SETTINGS_SCREENS`, o import `UserViewScreen` e ajustar o comentário "Users". Remover o `localStorage.setItem('last_screen_before_profile', ...)` se `grep -rn last_screen_before_profile` não achar leitura.
- O `profileFromCompany` hoje é zerado ao passar por `user-details` (`App.tsx:718`): trocar a condição para `'all-users'`.
- `App.tsx`: remover `'user-details'` do tipo `Screen`, do ramo do `handleBack` e do mapa de títulos; em `leaveProfile`, `setSelectedUser(null)` para qualquer `target`; em `onProfileClick` (~3712) e antes de `handleMainTabChange('profile')` na notificação (~1035), `setSelectedUser(null)`; passar `viewingOtherUser={isViewingOtherUser(selectedUser, currentUser)}`.
- Remover o export em `app/routes.tsx` e apagar o arquivo antigo.

- [ ] **Step 3:** `grep -rn "user-details\|UserViewScreen" App.tsx app views components` → vazio.

- [ ] **Step 4:** `npx tsc --noEmit && npm test && npm run lint:eslint` → sem falhas.

- [ ] **Step 5: Conferência manual** em `npm run dev`: lista → usuário → "Detalhe Usuário" → voltar → lista; abrir outro, ir a outra tela, tocar no avatar → próprio perfil.
