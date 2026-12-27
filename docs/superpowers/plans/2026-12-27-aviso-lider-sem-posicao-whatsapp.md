# Aviso por WhatsApp ao líder em visita sem posição — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** enviar um WhatsApp ao líder em visita, durante o expediente dele, quando a posição passa de 15 minutos sem atualização; um aviso por interrupção.

**Arquitetura:** o n8n chama uma função do Postgres a cada 5 minutos. Ela escolhe quem avisar, registra o aviso e devolve número e texto; o próprio fluxo envia pela Evolution. Não usa `users_notifications`, para nada aparecer no app.

**Tecnologias:** PostgreSQL (Supabase self-hosted), n8n via `n8nac`.

**Spec:** `docs/superpowers/specs/2026-12-27-aviso-lider-sem-posicao-whatsapp-design.md`

## Restrições globais
- Migrations são aplicadas pelo usuário no SQL Editor. O agente não grava no banco.
- Requer a `20261254` (`fn_leader_shift_due` e colunas de regime em `users`), que não é alterada.
- Horários de São Paulo sem offset: `timezone('America/Sao_Paulo', now())`.
- "Mais de 15 minutos" é estrito: 15:00 exatos não avisam.
- Texto exato: `Olá, <nome>! A visita <máscara> continua em andamento. Abra o SIGES para manter o registro do atendimento atualizado. Se já terminou, encerre a visita.` Sem nome: `líder`. Sem máscara: id da visita.
- Trabalhar em branch nova a partir de `main`; não incluir `public/app_version.txt` nem os PDFs de `docs/` nos commits.
- Enviar ou ativar fluxo no n8n e fazer push só com autorização do usuário.
- Antes de usar `n8nac`: ler `docs/agents/n8n-workflows.md`.

## Foco de revisão
1. Líder sem linha em `users_tracker` (nunca enviou posição): conta do início da visita e avisa (Tarefa 1).
2. Visita iniciada há 5 min com última posição de ontem: não avisa ainda (Tarefa 1).
3. Turno da noite 19–07 às 02:00: avisa; no 12x36, de folga: não avisa (Tarefa 1).
4. Consulta sem ninguém a avisar: o fluxo termina sem tentar enviar mensagem vazia (Tarefa 2).
5. Um número inválido não impede o envio aos demais líderes (Tarefa 2).

---

### Tarefa 1: Banco

**Arquivos (em `dev/supabase/`):**
- Criar: `migrations/20261289_leader_position_alerts.sql`, `migrations/20261289_leader_position_alerts_DOWN.sql`, `migrations/20261289_leader_position_alerts_TESTE.sql`
- Criar: `diag_leader_position_alerts.sql`
- Modelo de estilo e permissões: `migrations/20261254_leader_busy_alerts.sql`

**Consome:** `fn_leader_shift_due(p_started_at timestamp, p_start time, p_end time, p_regime text, p_reference date) RETURNS TABLE(due_at timestamp, reason text)`. Chamada com `p_now` no primeiro argumento: `FIM_EXPEDIENTE` = em expediente; `LIMITE` = folga ou fora do horário; nulo = cadastro pendente.

**Produz:**
- `leader_position_alerts(user_id bigint, ov_id bigint → orders_visits ON DELETE CASCADE, reference_at timestamp, created_at timestamp, PRIMARY KEY (user_id, ov_id, reference_at))`, RLS ligada, sem políticas, sem permissões para `PUBLIC`/`anon`/`authenticated`
- `fn_leader_position_alerts_preview(p_now timestamp DEFAULT timezone('America/Sao_Paulo', now())) RETURNS TABLE(user_id bigint, name_short text, whatsapp text, ov_id bigint, ov_mask text, reference_at timestamp, minutes_without_position integer, situation text)`
- `fn_leader_position_alerts_run(p_user_id bigint DEFAULT NULL, p_now timestamp DEFAULT timezone('America/Sao_Paulo', now())) RETURNS TABLE(number text, msg text)`
- As duas funções: `SECURITY DEFINER`, `search_path = public, pg_temp`, execução só para `service_role` (e o dono)

- [ ] **Passo 1: conferir o banco real.** Pedir ao usuário para abrir o túnel e, com o `supabase-ro`, confirmar:
  - `20261254` aplicada (`to_regprocedure` de `fn_leader_shift_due` não nulo) e `20261289` livre;
  - `cfg_app.tracker_config->'still'->>'send_max_interval_s'` = 300 ou perto disso. Se for 900 ou mais, parar e avisar o usuário: líder parado geraria alarme falso;
  - `users_tracker.tracker_heartbeat_at` e `orders_visits.ov_started_at` em horário de São Paulo;
  - quantos líderes ativos estão com cadastro pendente.

- [ ] **Passo 2: escrever o teste**, no padrão da `20261254_..._TESTE.sql` (`BEGIN; DO $$ … RAISE EXCEPTION 'TESTE falhou: …' … $$; ROLLBACK;`). Usa uma visita aberta real, deixa só ela aberta para o líder e ajusta os dados dentro da transação. Base: `p_now` = `2026-12-17 10:00` (quinta), regime `SEG_SEX`, 08:00–18:00, WhatsApp `5551999999999`, visita iniciada às 08:30. Cada caso parte da base, com `leader_position_alerts` limpa para o líder, e compara `situation` e a quantidade de linhas de `run(líder, p_now)`:

| Caso | Mudança em relação à base | `situation` | Linhas |
|---|---|---|---|
| Vencido | posição 09:44 | AVISAR | 1 |
| Limite exato | posição 09:45 | POSICAO_OK | 0 |
| Sem linha em `users_tracker` | — | AVISAR | 1 |
| Visita recém-iniciada | início 09:55, posição de 16/12 | POSICAO_OK | 0 |
| Fora do horário | `p_now` 20:00, posição 17:00 | FORA_EXPEDIENTE | 0 |
| Sábado | `p_now` 19/12 10:00, posição 19/12 09:00 | FORA_EXPEDIENTE | 0 |
| Noite 12x36 em serviço | 19–07, ref. 17/12, `p_now` 18/12 02:00, posição 01:00 | AVISAR | 1 |
| Noite 12x36 de folga | 19–07, ref. 17/12, `p_now` 19/12 02:00, posição 01:00 | FORA_EXPEDIENTE | 0 |
| Regime nulo | posição 09:00 | PENDENTE | 0 |
| 12x36 sem referência | posição 09:00 | PENDENTE | 0 |
| WhatsApp nulo ou `''` | posição 09:00 | SEM_WHATSAPP | 0 |

  Sequência da repetição, com posição 09:00:
  1. `run` às 10:00 → 1 linha; número igual ao cadastro e `msg` igual ao texto exato das restrições.
  2. `run` às 10:05 → 0 linhas; `situation` = JA_AVISADO.
  3. Posição passa a 10:10; `run` às 10:20 → 0 linhas.
  4. `run` às 10:30 → 1 linha (nova interrupção).

  Interrupção iniciada fora do expediente: posição 17/12 19:00; `run` às 20:00 → 0; `run` em 18/12 08:00 → 1.

  Conferir também que a contagem de `users_notifications` da visita não muda e que `authenticated` não executa as funções (`has_function_privilege`). Sem visita aberta no banco: `RAISE EXCEPTION 'TESTE incompleto: …'`.

- [ ] **Passo 3: escrever a migration**, idempotente, em `BEGIN/COMMIT`, terminando com `NOTIFY pgrst, 'reload schema'`.
  - No início, `RAISE EXCEPTION` se `fn_leader_shift_due` não existir.
  - `preview`: filtros da spec; uma linha por líder, a visita aberta de início mais recente (`DISTINCT ON`). `reference_at = GREATEST(tracker_heartbeat_at, ov_started_at)`, com `LEFT JOIN users_tracker`.
  - `situation`, nesta ordem de prioridade: `PENDENTE`, `SEM_WHATSAPP`, `POSICAO_OK`, `JA_AVISADO`, `FORA_EXPEDIENTE`, `AVISAR`.
  - `run`: `INSERT … ON CONFLICT DO NOTHING RETURNING` a partir das linhas `AVISAR`; só devolve número e texto do que foi inserido, para duas execuções simultâneas não duplicarem.

- [ ] **Passo 4: escrever a reversão** (remove as duas funções e a tabela; cabeçalho manda desativar o fluxo antes) **e o diagnóstico**: `SELECT * FROM public.fn_leader_position_alerts_preview();` e os avisos dos últimos 7 dias com o nome do líder.

- [ ] **Passo 5: validar.** O teste precisa da migration aplicada e esta máquina não tem Postgres local. Entregar ao usuário, um passo de cada vez: aplicar a migration, depois rodar o TESTE. Esperado: nenhum erro. Se falhar, corrigir a migration (reaplicável) e repetir.

- [ ] **Passo 6: commit** dos quatro arquivos, da spec e deste plano: `feat(avisos): regra do aviso ao líder em visita sem posição`.

---

### Tarefa 2: Fluxo no n8n

**Arquivos:**
- Criar: `workflows/services_n8n_editor_2unk5k_easypanel_host_dmae_s/personal/SigesLeaderPositionAlert.workflow.ts`
- Modelos na mesma pasta: `SigesLeaderBusyAlert.workflow.ts` (agenda, Postgres e `settings`) e `SigesWhatsappUserNotification.workflow.ts` (Evolution)

**Consome:** `fn_leader_position_alerts_run(p_user_id, p_now)` → itens `{ number, msg }`.

- [ ] **Passo 1: criar o fluxo** `SigesLeaderPositionAlert`, `active: false`, fuso `America/Sao_Paulo`, com cinco nós:
  1. **Schedule Trigger**: cron `*/5 * * * *`.
  2. **Run Alerts** (Postgres, credencial `SIGES Postgres`): `SELECT * FROM public.fn_leader_position_alerts_run();`
  3. **Has Number** (Filter): segue só com `number` preenchido.
  4. **One By One** (Loop Over Items, lote 1): envia a um líder por vez, para a nova tentativa de um não reenviar aos demais. O envio volta a este nó.
  5. **Send WhatsApp** (Evolution, credencial `Evolution account`, instância `SIGES`): `remoteJid` = `={{ $json.number }}`, `messageText` = `={{ $json.msg }}`, `retryOnFail: true`, `onError: 'continueRegularOutput'`.

- [ ] **Passo 2: validar localmente** com `npx --yes n8nac skills validate <caminho completo do arquivo>`. Esperado: sem erros. Confirmar no esquema a versão e os parâmetros do nó Filter.

- [ ] **Passo 3: commit**: `feat(avisos): fluxo n8n do aviso ao líder sem posição`.

- [ ] **Passo 4: com autorização do usuário**, enviar com `npx --yes n8nac push <caminho> --verify`. Conferir que ficou desativado e fazer commit do `id` gravado no arquivo.

---

### Tarefa 3: Ativação acompanhada

Cada passo é entregue ao usuário separadamente, com o comando pronto e o resultado esperado.

- [ ] **Passo 1: simulação.** Rodar `diag_leader_position_alerts.sql` no expediente. Revisar quem está em `AVISAR` e corrigir `PENDENTE` e `SEM_WHATSAPP`. Muitos líderes em `AVISAR` ao mesmo tempo: parar e investigar antes de ativar (pode ser uso pelo navegador ou falha no rastreamento).
- [ ] **Passo 2: teste com um líder** combinado, em visita e em `AVISAR`: no n8n, trocar a consulta por `fn_leader_position_alerts_run(<id>)` e executar manualmente. Esperado: uma mensagem no WhatsApp, nada nas notificações do app e nenhuma mensagem na segunda execução.
- [ ] **Passo 3: ativar.** Restaurar a consulta sem o id e, com autorização, ativar o fluxo. Depois, `n8nac pull <id>` e commit.
- [ ] **Passo 4: conferir após um dia** os avisos por líder no diagnóstico. Muitos avisos para a mesma pessoa indicam sinal instável; levar ao usuário a opção de um intervalo mínimo entre avisos.

Para interromper: desativar o fluxo.
