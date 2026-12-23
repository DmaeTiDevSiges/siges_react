# Plano de instalação: Gestão > Ativos

**Situação em 23/12/2026:** código pronto e testado na branch `feat/gestao-ativos` (base `eccaf31`), só neste computador. Nada foi enviado ao GitHub, aplicado no banco ou publicado.

Desenho: `docs/superpowers/specs/2026-12-23-gestao-ativos-design.md`. Uso da tela: `docs/manual/09-dashboard-relatorios.md`, seção 3.8.

## Antes de começar
- [ ] Atualizar a branch com a `main`. Pode haver conflito em `App.tsx` (alterações de orçamentos).
- [ ] Conferir se o número `20261283` ainda está livre em `dev/supabase/migrations/`; se não, renomear os três arquivos e as referências.
- [ ] Rodar `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Instalação, um passo de cada vez
1. [ ] **Migration:** colar `20261283_assets_management.sql` no SQL Editor e executar. Esperado: sem erro. Se faltar uma causa ou um tipo de ativo, ela para e diz qual, sem gravar nada.
2. [ ] **Teste:** executar `20261283_assets_management_TESTE.sql`. Esperado: aviso `TESTE OK`. Não grava dados.
3. [ ] **API:** reiniciar o container `rest` no Portainer (VPS do Supabase).
4. [ ] **Conferência local** com `npm run dev`, como super admin, em 12 meses:
   - falhas: em 23/12/2026 havia 185 OS de falha em 172 equipamentos;
   - custo total igual ao de Gestão > Visitas no mesmo período (em 23/12/2026: R$ 3.099.144,06);
   - retornos em 30, 60 e 90 dias. Devem ficar abaixo de 85, 93 e 97, números que incluíam OS simultâneas. Se sobrarem poucos, decidir se a reincidência continua em destaque.
5. [ ] **Telas:** ver no computador, no celular e no tema escuro; testar o voltar do Android.
6. [ ] **Código:** enviar a branch, abrir o PR e juntar na `main`.
7. [ ] **Publicação:** botão Deploy no Easypanel.
8. [ ] **Permissão:** conceder "ver" em `dashboard_assets` a um perfil de gestor e conferir que ele só vê os próprios contratos. Depois, liberar aos demais perfis.

Até o passo 8, só o super admin vê a aba.

## Como desfazer
Retirar a permissão dos perfis esconde a aba. Para remover do banco, tirar antes o código do ar e então executar `20261283_assets_management_DOWN.sql` e reiniciar o `rest`.

## Melhorias menores para depois
- Leitor de tela: anunciar as datas do período e os rótulos das colunas de falhas no computador.
- Aumentar a área de toque do nome do ativo e de "Abrir OS".
- Abrir a OS sempre na primeira aba, e não na última usada.
- Decidir se os alertas devem incluir Diversos e Edificação.
- Se a OS ou a ficha não abrir por erro, descartar os filtros guardados para a volta.
