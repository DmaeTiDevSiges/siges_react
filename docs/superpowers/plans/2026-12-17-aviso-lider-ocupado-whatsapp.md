# Aviso por WhatsApp ao líder com visita aberta além da jornada — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** avisar o líder por WhatsApp, uma vez por visita, quando o expediente termina com a visita aberta ou quando uma visita iniciada fora dele passa da duração da jornada.

**Arquitetura:** o n8n chama uma função do Postgres a cada 15 minutos. Ela calcula quem deve ser avisado e insere em `users_notifications`; o gatilho e o fluxo existentes enviam o WhatsApp. O app ganha o campo do dia de referência do 12x36.

**Tecnologias:** PostgreSQL (Supabase self-hosted), React 19 + TypeScript, Jest, n8n via `n8nac`.

**Spec:** `docs/superpowers/specs/2026-12-17-aviso-lider-ocupado-whatsapp-design.md`

> **Atualização de 17/12/2026:** o regime passou a ser explícito (`users.work_regime`: `SEG_SEX` ou `12X36`), no lugar da dedução pela duração. Onde este plano e a spec divergirem, vale a spec.

## Restrições globais
- Migrations são aplicadas pelo usuário no SQL Editor. O agente não grava no banco.
- A migration é aplicada **antes** de publicar o app: gravar uma coluna inexistente faz o salvamento do perfil falhar.
- Horários em São Paulo: `timezone('America/Sao_Paulo', now())`.
- Duração = fim − início, mais 24h se negativa. 12h ou mais = 12x36; menos = segunda a sexta. Limite = duração.
- Imports relativos no app. Verificação: `npx tsc --noEmit && npm test && npm run lint:eslint`.
- Antes de usar `n8nac`: ler `docs/agents/n8n-workflows.md`.
- Enviar ou ativar fluxo no n8n, fazer push e publicar o app só com autorização do usuário.
- Não incluir `public/app_version.txt` nos commits.

## Foco de revisão
1. Expediente 08:00–18:00 e visita iniciada exatamente às 18:00: conta como fora do expediente, aviso às 04:00 (Tarefa 1).
2. Visita reaberta após o aviso: não avisa de novo (Tarefa 1).
3. Líder sem WhatsApp: a notificação é criada no app, sem erro (Tarefa 1).
4. Administrador abre o perfil de outra pessoa pela lista: a data salva aparece e não é perdida ao salvar (Tarefa 2).
5. Usuário criado com 19:00–07:00: o expediente digitado é gravado (Tarefa 2).

---

### Task 1: Banco

**Arquivos (em `dev/supabase/migrations/`):**
- Criar: `20261254_leader_busy_alerts.sql`, `20261254_leader_busy_alerts_DOWN.sql`, `20261254_leader_busy_alerts_TESTE.sql`
- Criar: `dev/supabase/diag_leader_busy_alerts.sql` (simulação)

**Interfaces produzidas:**
- `users.shift_reference_date date NULL`
- `leader_busy_alerts(ov_id bigint PRIMARY KEY → orders_visits ON DELETE CASCADE, user_id bigint, reason text, due_at timestamp, created_at timestamp)`, com RLS ligada, sem políticas e sem permissões para `anon`/`authenticated`
- `fn_leader_shift_due(p_started_at timestamp, p_start time, p_end time, p_reference date) RETURNS TABLE(due_at timestamp, reason text)`; `reason` é `'FIM_EXPEDIENTE'` ou `'LIMITE'`; pendente devolve uma linha com ambos nulos
- `fn_leader_busy_alerts_preview() RETURNS TABLE(ov_id bigint, ov_mask text, o_id bigint, user_id bigint, name_short text, whatsapp text, started_at timestamp, shift_duration interval, due_at timestamp, reason text, already_alerted boolean)`
- `fn_leader_busy_alerts_run(p_since timestamp, p_user_id bigint DEFAULT NULL) RETURNS TABLE(ov_id bigint, user_id bigint, reason text, due_at timestamp)`

- [ ] **Passo 1: conferir o banco real.** Com o túnel aberto e o `supabase-ro`, confirmar as colunas usadas de `users`, `orders_visits` e `users_notifications`, o gatilho `n8n_whatsappUserNotification`, que `20261254` está livre e que `ov_started_at` está em horário de São Paulo. Sem acesso, parar e pedir ao usuário que abra o túnel.

- [ ] **Passo 2: escrever o teste**, no padrão `BEGIN; DO $$ … RAISE EXCEPTION 'TESTE falhou: …' … $$; ROLLBACK;`. Casos de `fn_leader_shift_due` (17/12/2026 é quinta):

| Início | Expediente | Referência | `due_at` | `reason` |
|---|---|---|---|---|
| 14/12 08:00 | 08–18 | nula | 14/12 18:00 | FIM_EXPEDIENTE |
| 14/12 15:00 | 08–18 | nula | 14/12 18:00 | FIM_EXPEDIENTE |
| 14/12 18:00 | 08–18 | nula | 15/12 04:00 | LIMITE |
| 19/12 09:00 | 08–18 | nula | 19/12 19:00 | LIMITE |
| 17/12 15:00 | 07–19 | 17/12 | 17/12 19:00 | FIM_EXPEDIENTE |
| 18/12 02:00 | 19–07 | 17/12 | 18/12 07:00 | FIM_EXPEDIENTE |
| 18/12 09:00 | 07–19 | 17/12 | 18/12 21:00 | LIMITE |
| 15/12 15:00 | 07–19 | 17/12 | 15/12 19:00 | FIM_EXPEDIENTE |
| 02/01/2027 10:00 | 07–19 | 17/12 | 02/01 19:00 | FIM_EXPEDIENTE |
| 17/12 15:00 | 07–19 | nula | nulo | nulo |
| 17/12 15:00 | 08–08 | nula | nulo | nulo |

Depois, usando uma visita aberta real de líder ativo (se não houver, `RAISE NOTICE` e encerrar), dentro da mesma transação: zerar o `mobile_whatsapp` do líder, apagar a linha de controle da visita, definir expediente 08:00–18:00 e `ov_started_at` 3 dias atrás. Verificar:
  - `run('infinity', líder)` devolve 0 linhas;
  - `run('2000-01-01', líder)` devolve 1 linha e cria 1 notificação com `user_to_whatsapp` nulo;
  - a segunda execução devolve 0 linhas;
  - `run(NULL)` levanta exceção.

- [ ] **Passo 3: escrever a migration**, idempotente e dentro de transação. Núcleo de `fn_leader_shift_due`, depois de calcular `v_dur` e tratar os pendentes:

```sql
SELECT d + p_start + v_dur INTO v_end
  FROM (VALUES (p_started_at::date), (p_started_at::date - 1)) c(d)
 WHERE p_started_at >= d + p_start
   AND p_started_at <  d + p_start + v_dur
   AND CASE WHEN v_dur >= interval '12 hours'
            THEN (d - p_reference) % 2 = 0
            ELSE extract(isodow FROM d) < 6 END
 LIMIT 1;
-- v_end preenchido → FIM_EXPEDIENTE; nulo → p_started_at + v_dur, LIMITE
```

  - `preview`: visitas com `ov_status_id = 1`, não excluídas, canceladas ou arquivadas, com início preenchido, e líder com `status_id = 2`.
  - `run`: exceção se `p_since` for nulo; usa `preview` com `due_at >= p_since` e `due_at <= ` agora em São Paulo; grava o controle com `ON CONFLICT (ov_id) DO NOTHING RETURNING` e só notifica as linhas retornadas.
  - Notificação: `user_id_to` e `user_id_from` = líder; `title` `'Visita em aberto'`; `type` `'Visita em aberto'`; `page_target` `'visit'`; `o_id`, `ov_id`, `user_to_whatsapp`; `is_read` falso; `created_at` em São Paulo.
  - Textos exatos na seção "Mensagens" da spec. Horas cheias: `10 horas`; quebradas: `9h30`.
  - As três funções: `SET search_path = public, pg_temp`; `REVOKE ALL … FROM PUBLIC, anon, authenticated`; `GRANT EXECUTE … TO service_role`. `preview` e `run` são `SECURITY DEFINER`.
  - Terminar com `NOTIFY pgrst, 'reload schema';`.

- [ ] **Passo 4: escrever o DOWN** (funções, tabela e coluna, com aviso de que os dias de referência serão perdidos) e o `diag`, com duas consultas: líderes ativos (nome, expediente, duração, regime, referência, pendência, se tem WhatsApp) e `SELECT * FROM fn_leader_busy_alerts_preview()`.

- [ ] **Passo 5: o usuário aplica a migration e roda o `_TESTE`.** Um comando por vez. Esperado: nenhum erro.

- [ ] **Passo 6: commit** dos quatro arquivos: `feat(avisos): cálculo de visita aberta além da jornada`.

---

### Task 2: Dia de referência no cadastro

**Arquivos:**
- Criar: `utils/shiftSchedule.ts`, `utils/shiftSchedule.test.ts`
- Criar: `components/users/ShiftReferenceDateField.tsx`
- Modificar: `types/index.ts`, `services/users/usersService.ts`, `views/Users/UserForm.tsx`, `views/Users/ProfileScreen.tsx`
- Testar: `views/Users/ProfileScreen.test.tsx`, `views/Users/UserForm.test.tsx` (novo), `tests/usersService.shiftReference.test.tsx` (novo, no padrão de `tests/usersService.companyJob.test.tsx`)

**Interfaces:**
- Consome: `users.shift_reference_date` (Tarefa 1)
- Produz:
  - `isTwelveHourShift(start?: string, end?: string): boolean`
  - `shiftReferenceDateToSave(start: string, end: string, date: string): string | null`
  - `User.shiftReferenceDate?: string | null` (`YYYY-MM-DD`)
  - `ShiftReferenceDateField: React.FC<{ shiftStart: string; shiftEnd: string; value: string; onChange: (v: string) => void; disabled?: boolean }>`; não renderiza nada abaixo de 12h

- [ ] **Passo 1: testes do utilitário**

```ts
it.each([
  ['08:00', '18:00', false], ['07:00', '19:00', true], ['19:00', '07:00', true],
  ['19:00:00', '07:00:00', true], ['22:00', '06:00', false], ['08:00', '08:00', false], ['', '', false],
])('%s–%s → %s', (s, e, r) => expect(isTwelveHourShift(s, e)).toBe(r));

expect(shiftReferenceDateToSave('07:00', '19:00', '2026-12-17')).toBe('2026-12-17');
expect(shiftReferenceDateToSave('08:00', '18:00', '2026-12-17')).toBeNull();
```

- [ ] **Passo 2: rodar** `npx jest --config jest.config.cjs utils/shiftSchedule.test.ts`. Esperado: falha, módulo inexistente.
- [ ] **Passo 3: implementar o utilitário** e rodar de novo. Esperado: passa.
- [ ] **Passo 4: testes do serviço.**
  - `createUser` com `19:00`/`07:00`/`2026-12-17` grava esses três valores; sem expediente, grava `08:00:00`/`18:00:00`.
  - `updateProfile` com `shiftReferenceDate: null` envia `shift_reference_date: null`; sem a propriedade, a chave vai como `undefined`.
- [ ] **Passo 5: testes das telas**, nos dois formulários.
  - Com 08:00–18:00 o campo "Dia de referência da escala 12x36" não aparece; com 19:00–07:00 aparece.
  - Salvar com 12h e sem data mostra "Informe o dia de referência da escala 12x36." e não chama o serviço.
  - No perfil de outra pessoa com `shiftReferenceDate: '2026-12-17'`, o campo mostra a data e o salvamento a mantém.
  - Ao mudar para 08:00–18:00, o salvamento envia `null`.
- [ ] **Passo 6: rodar os testes novos.** Esperado: falham.
- [ ] **Passo 7: implementar.**
  - Mapear `shiftReferenceDate: item.shift_reference_date` em todo mapeamento de `User` que já traz `shiftStart`, incluindo a coluna onde o `select` for explícito.
  - `createUser` passa a gravar o expediente recebido.
  - Componente com `components/ui/Input`, `type="date"`, e o texto de ajuda da spec.
  - No `ProfileScreen`: estado nos dois carregamentos, aba Jornada com `disabled={!isOwner && !isAdmin}`, `updateProfile` e `onUserUpdate`.
- [ ] **Passo 8: verificação completa**: `npx tsc --noEmit && npm test && npm run lint:eslint`. Esperado: sem erros.
- [ ] **Passo 9: commit**: `feat(usuários): dia de referência da escala 12x36`.

---

### Task 3: Fluxo n8n

**Arquivos:**
- Criar: `SigesLeaderBusyAlert.workflow.ts` no `workflowsPath` de `n8nac-config.json`

**Interfaces:**
- Consome: `fn_leader_busy_alerts_run(p_since, p_user_id)`

- [ ] **Passo 1:** confirmar com `npx --yes n8nac list` que o ambiente responde e que não há fluxo com esse nome.
- [ ] **Passo 2: escrever o fluxo**, com `active: false` e `timezone: 'America/Sao_Paulo'`:
  - `scheduleTrigger`, cron `0,15,30,45 * * * *`;
  - `postgres` 2.7, `executeQuery`, credencial `{ id: 'saGmJEgCsB02w78r', name: 'SIGES Postgres' }`, consulta `SELECT * FROM public.fn_leader_busy_alerts_run('infinity'::timestamp);`. Com `'infinity'`, nada é enviado até a ativação.
- [ ] **Passo 3: validar** com `npx --yes n8nac skills validate <caminho>`. Esperado: sem erros.
- [ ] **Passo 4: com autorização do usuário**, `n8nac push <caminho> --verify`. O usuário executa uma vez no editor. Esperado: sucesso e zero linhas, o que confirma credencial e permissão.
- [ ] **Passo 5: commit** do fluxo e dos arquivos de estado que o `n8nac` alterar: `feat(n8n): verificação de líder com visita aberta`.

---

### Task 4: Implantação, com o usuário

Um passo por vez, aguardando o resultado.

- [ ] **Passo 1:** publicar o app pelo botão Deploy do Easypanel.
- [ ] **Passo 2:** rodar `diag_leader_busy_alerts.sql` e revisar a lista. Nada é enviado.
- [ ] **Passo 3:** corrigir expedientes e preencher os dias de referência. Repetir o passo 2 até não haver pendência inesperada.
- [ ] **Passo 4:** escolher um líder que concorde com o teste e tenha visita aberta já vencida, e rodar `SELECT * FROM fn_leader_busy_alerts_run('2000-01-01', <id>);`. Esperado: uma linha, uma mensagem no WhatsApp e um aviso no app. Repetir: zero linhas.
- [ ] **Passo 5:** trocar `'infinity'` pela data e hora da ativação (`'AAAA-MM-DD HH:MM'`), enviar o fluxo e ativá-lo.
- [ ] **Passo 6:** no dia seguinte, comparar `leader_busy_alerts` com as execuções do n8n. Esperado: no máximo uma linha por visita e nenhuma execução com erro.

**Para interromper:** desativar `SigesLeaderBusyAlert` no n8n.
