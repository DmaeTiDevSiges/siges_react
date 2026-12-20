# Plano — Disponibilidade do banco (Supabase self-hosted)

> Criado em 19/12/2026. Status: **não iniciado**.
> Escopo: manter o Postgres/Supabase do SIGES no ar e recuperável, com orçamento curto.
> Ordem das fases = ordem de prioridade. Cada fase entrega valor sozinha; não pule para a réplica (Fase 5) antes das Fases 1–4.

## Princípio

Banco self-hosted quase nunca cai por falta de réplica. Cai por **disco cheio**, **falta de memória (OOM)**, **excesso de conexões**, **migration que trava tabela** ou **backup que nunca foi testado**. Primeiro eliminamos essas causas; depois investimos em redundância.

## Metas (RPO / RTO)

- **RPO** — quanto dado podemos perder. **RTO** — quanto tempo podemos ficar fora do ar.

| Situação | RPO | RTO |
|---|---|---|
| Hoje (sem backup automático confirmado) | desconhecido (pode ser tudo) | desconhecido |
| Após Fase 3 (backup contínuo no R2) | ≤ 1 minuto | ~2 horas (manual) |
| Após Fase 5 (réplica em espera) | ≤ 1 minuto | ~30 minutos |

O modo offline do app (outbox/syncEngine, ver `docs/OFFLINE_*.md`) cobre as equipes de campo durante quedas curtas: elas continuam trabalhando e sincronizam quando o banco volta.

## Formato dos passos

Cada passo traz: **Onde** rodar, **Comando** pronto, **Resultado esperado** e **O que responder**. Execute um passo por vez. Onde aparecer `<db>`, use o nome do container do Postgres descoberto no passo 0.2.

---

## Fase 0 — Inventário (sem mudanças no servidor)

### 0.1 Medir a VPS
- **Onde:** terminal SSH da VPS.
- **Comando:**
  ```bash
  nproc; free -h; df -h /; docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}"
  ```
- **Resultado esperado:** número de CPUs, RAM total/usada, uso do disco raiz e memória por container.
- **Responder:** colar a saída.

### 0.2 Descobrir os containers do Supabase e a versão do Postgres
- **Onde:** SSH da VPS.
- **Comando:**
  ```bash
  docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}" | grep -i supabase
  ```
- **Resultado esperado:** lista com `db`, `rest`, `auth`, `realtime`, `kong`, `studio` etc. Anote o nome do container cuja imagem é `supabase/postgres:<versão>` — esse é o `<db>`.
- **Responder:** colar a saída.

### 0.3 Tamanho do banco e do WAL
- **Onde:** SQL Editor do Supabase (Studio).
- **Comando:**
  ```sql
  SELECT pg_size_pretty(pg_database_size('postgres')) AS banco,
         (SELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir()) AS wal;
  ```
- **Resultado esperado:** duas colunas com tamanhos (ex.: `1.8 GB`, `512 MB`).
- **Responder:** os dois valores.

### 0.4 Guardar a configuração fora da VPS
Sem o `.env` e o compose do Supabase, restaurar em outra máquina demora horas a mais.
- **Onde:** Easypanel → projeto do Supabase → serviço compose → aba de ambiente / arquivo compose.
- **Ação:** copiar o compose e **todas** as variáveis (`POSTGRES_PASSWORD`, `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY`, `DASHBOARD_*`, SMTP etc.) para um cofre de senhas (Bitwarden/1Password) ou repositório **privado** separado. **Nunca** commitar neste repositório.
- **Responder:** "configuração guardada em <onde>".

### 0.5 Corrigir o `npm run db:backup`
O `package.json` aponta `db:backup` para `scripts/full-backup.js`, que **não existe**. Decisão: remover o script do `package.json` (o backup passa a ser o da Fase 3, no servidor). Tarefa de código, feita pelo agente.

---

## Fase 1 — Eliminar as causas comuns de queda (custo zero)

### 1.1 Limitar o tamanho dos logs do Docker
Logs de container sem limite enchem o disco lentamente até o Postgres parar.
- **Onde:** SSH da VPS.
- **Comando (verificar):**
  ```bash
  cat /etc/docker/daemon.json 2>/dev/null; du -sh /var/lib/docker/containers
  ```
- **Ação:** se não houver `log-opts`, criar/editar `/etc/docker/daemon.json`:
  ```json
  { "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
  ```
  Vale só para containers **recriados** depois. `systemctl restart docker` derruba tudo por ~1 minuto: fazer em janela de manutenção (noite/fim de semana) ou recriar os serviços aos poucos pelo Easypanel.
- **Resultado esperado:** `du -sh /var/lib/docker/containers` estável ao longo dos dias.

### 1.2 Desligar serviços que o SIGES não usa
Libera RAM e reduz o risco de OOM. Confirmar no código antes de desligar cada um.

| Serviço | Ação | Motivo |
|---|---|---|
| `analytics` (Logflare) e `vector` | desligar | maiores consumidores de RAM; só alimentam os logs do Studio |
| `functions` (edge-runtime) | desligar | o projeto não usa Edge Functions |
| `storage` e `imgproxy` do Supabase | avaliar | arquivos ficam no R2; há 3 usos de `.storage.from` a revisar |
| `studio` e `meta` | parar; ligar só quando precisar | ferramentas de administração |
| `db`, `rest`, `auth`, `realtime`, `kong` (e `supavisor`, se existir) | **manter** | núcleo do app |

- **Atenção:** em algumas versões do compose, `db`/`kong` têm `depends_on` em `analytics`. Ao desligar, remover também essa dependência; senão os outros serviços não sobem.
- **Resultado esperado:** `docker stats` mostra queda de memória; o app continua logando e listando OS normalmente.

### 1.3 Swap como rede de segurança
- **Onde:** SSH.
- **Comando (verificar):** `swapon --show`
- **Ação:** se vazio, criar swap de 2 GB (`fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile`, e adicionar em `/etc/fstab`). Swap não substitui RAM; evita que o kernel mate o Postgres num pico.

### 1.4 Timeouts de query e de transação parada
O Supabase já define `statement_timeout` para `anon` (3s) e `authenticated` (8s) por padrão; conferir se continua assim.
- **Onde:** SQL Editor.
- **Comando (verificar):**
  ```sql
  SELECT rolname, rolconfig FROM pg_roles
  WHERE rolname IN ('anon','authenticated','authenticator','service_role','postgres');
  SELECT current_setting('idle_in_transaction_session_timeout');
  ```
- **Ação:** se `idle_in_transaction_session_timeout` for `0`:
  ```sql
  ALTER DATABASE postgres SET idle_in_transaction_session_timeout = '60s';
  ```
  Evita que uma transação esquecida aberta segure locks indefinidamente. Se alguma RPC pesada (relatório) estourar os 8s, aumentar só para ela com `SET LOCAL statement_timeout` dentro da função, não para o papel inteiro.

### 1.5 Slots de replicação inativos
O Realtime usa replicação lógica. Um slot **inativo** faz o Postgres guardar WAL para sempre — causa clássica de disco cheio.
- **Onde:** SQL Editor.
- **Comando:**
  ```sql
  SELECT slot_name, slot_type, active,
         pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS wal_retido
  FROM pg_replication_slots;
  ```
- **Resultado esperado:** slots do Realtime `active = true` e `wal_retido` pequeno (MB).
- **Se houver slot inativo com GB retidos:** não apagar sozinho; mandar a saída para análise antes (`pg_drop_replication_slot` em slot errado quebra o Realtime).
- **Prevenção:** `ALTER SYSTEM SET max_slot_wal_keep_size = '4GB';` (exige reiniciar o `db`; fazer junto com a Fase 3, que também reinicia).

### 1.6 Migrations que não travam produção
Atualizar `docs/agents/migrations-supabase.md` (tarefa do agente) com:
- Toda migration começa com:
  ```sql
  SET lock_timeout = '5s';
  SET statement_timeout = '5min';
  ```
  Se a tabela estiver ocupada, a migration falha em 5s em vez de enfileirar todas as requisições do app atrás dela. Basta rodar de novo depois.
- Índice em tabela grande: `CREATE INDEX CONCURRENTLY ...` **sozinho** no SQL Editor (não roda dentro de transação nem junto com outros comandos).
- `ALTER TABLE ... ADD COLUMN ... DEFAULT <constante>` é instantâneo; `DEFAULT now()`/função, `SET NOT NULL` e troca de tipo reescrevem ou varrem a tabela — fazer fora do horário de uso.
- Último passo continua sendo reiniciar o serviço `rest` no Easypanel quando a migration cria tabela/coluna/função usada pela API.

---

## Fase 2 — Monitoramento de fora da VPS (custo zero)

Monitor que roda na própria VPS cai junto com ela.

### 2.1 Health check externo da API
Opção recomendada: um Worker com Cron Trigger (o projeto já tem `workers/`), a cada 1–5 min:
- `GET https://<api-supabase>/rest/v1/<tabela pequena>?select=id&limit=1` com `apikey: <ANON_KEY>`. Resposta `200` (mesmo `[]` por causa de RLS) prova que Kong + PostgREST + Postgres estão de pé.
- `GET https://<api-supabase>/auth/v1/health` com `apikey`.
- Falha em 2 checagens seguidas → alerta (webhook do n8n/WhatsApp ou e-mail). Avisar também quando voltar.

Alternativa sem código: UptimeRobot/Better Stack plano gratuito no endpoint `/auth/v1/health`.

### 2.2 Alertas de recursos da VPS
Script em cron na VPS, a cada 5 min, que dispara o mesmo webhook quando:
- disco raiz > 80%;
- memória disponível < 10%;
- container `<db>` não está `healthy`;
- conexões > 80% de `max_connections` (`SELECT count(*) FROM pg_stat_activity` vs `SHOW max_connections`).

Para pegar o caso "a VPS inteira caiu e o script nem roda", o script faz um ping de "estou vivo" (padrão dead man's switch, ex.: healthchecks.io gratuito); se o ping parar, o alerta sai de fora.

---

## Fase 3 — Backup contínuo no R2 (PITR) e teste de restauração

Objetivo: RPO ≤ 1 min, backups fora da VPS e de outro provedor.

### 3.1 Bucket e credencial próprios
- **Onde:** painel Cloudflare → R2.
- **Ação:** criar bucket `siges-db-backups` (separado do bucket de arquivos do app) e um **token R2 com acesso só a esse bucket** (leitura e escrita). Não reutilizar a chave do app (ver correção de segurança do commit `c2bbd6b`).
- **Retenção:** regra de ciclo de vida apagando objetos com mais de 30 dias (o WAL-G também limpa, ver 3.4).

### 3.2 Ferramenta: WAL-G
A imagem `supabase/postgres` costuma trazer o `wal-g`. Verificar:
```bash
docker exec <db> sh -c 'which wal-g && wal-g --version'
```
- Se existir: seguir com WAL-G no próprio container.
- Se não existir: plano B — sidecar com `pg_dump` diário para o R2 (RPO de 24h) enquanto se monta uma imagem com WAL-G. Decidir com a saída deste passo.

### 3.3 Ligar o arquivamento de WAL
Variáveis no serviço `db` (Easypanel, ambiente do compose):
```
WALG_S3_PREFIX=s3://siges-db-backups/postgres
AWS_ACCESS_KEY_ID=<token R2>
AWS_SECRET_ACCESS_KEY=<token R2>
AWS_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com
AWS_REGION=auto
AWS_S3_FORCE_PATH_STYLE=true
WALG_COMPRESSION_METHOD=brotli
```
Configuração do Postgres (SQL Editor):
```sql
ALTER SYSTEM SET archive_mode = 'on';
ALTER SYSTEM SET archive_command = 'wal-g wal-push %p';
ALTER SYSTEM SET archive_timeout = '60s';
ALTER SYSTEM SET max_slot_wal_keep_size = '4GB';
```
Reiniciar o serviço `db` no Easypanel (janela de manutenção; ~1 min fora). Conferir:
```sql
SELECT archived_count, failed_count, last_archived_time, last_failed_time FROM pg_stat_archiver;
```
**Resultado esperado:** `archived_count` subindo a cada minuto e `failed_count` = 0. Se `failed_count` subir, o WAL acumula no disco — o alerta de disco (2.2) cobre isso, mas corrigir na hora.

### 3.4 Backup base diário + limpeza
Cron na VPS, 1x por dia de madrugada:
```bash
docker exec <db> sh -c 'wal-g backup-push $PGDATA && wal-g delete retain FULL 7 --confirm'
```
Mantém 7 backups completos e o WAL entre eles (volta a qualquer minuto dos últimos 7 dias). O cron faz ping no dead man's switch ao terminar; se não pingar, alerta "backup falhou".

### 3.5 Teste de restauração (mensal, obrigatório)
Backup que nunca foi restaurado não conta. Uma vez por mês, numa máquina descartável (pode ser o PC local com Docker):
1. Subir um container da **mesma** imagem `supabase/postgres` com as variáveis do 3.3.
2. `wal-g backup-fetch $PGDATA LATEST`, criar `recovery.signal` e configurar `restore_command = 'wal-g wal-fetch %f %p'`.
3. Subir o Postgres e conferir contagens contra produção:
   ```sql
   SELECT (SELECT count(*) FROM auth.users) AS usuarios,
          (SELECT count(*) FROM public.orders) AS ordens,
          (SELECT max(created_at) FROM public.orders) AS ultima_ordem;
   ```
4. Anotar data, tempo gasto e resultado na tabela "Histórico de testes" no fim deste arquivo.

O tempo medido aqui **é** o RTO real.

---

## Fase 4 — Roteiro de emergência

Criar `docs/RUNBOOK_QUEDA_BANCO.md` com, para cada cenário, comandos prontos e quem avisar:

| Cenário | Primeira ação |
|---|---|
| Disco cheio | `df -h`, `du` em `/var/lib/docker`, checar slots (1.5) e `pg_stat_archiver` (3.3) |
| Postgres reiniciando (OOM) | `dmesg -T \| grep -i kill`, `docker stats`, parar serviços não essenciais |
| Conexões esgotadas | `SELECT pid, state, query_start, query FROM pg_stat_activity ORDER BY query_start;` e `pg_terminate_backend` nas presas |
| Migration travou tabela | `SELECT pid, wait_event_type, query FROM pg_stat_activity WHERE wait_event_type = 'Lock';` |
| VPS perdida | restaurar do R2 em VPS nova (passos do 3.5) + `.env` do cofre (0.4) + trocar o IP no DNS do Cloudflare |
| Apagaram dados por engano | restauração PITR para o minuto anterior numa máquina à parte e copiar só as linhas perdidas |

Requisito para o cenário "VPS perdida": o app acessa o Supabase por **domínio** com DNS no Cloudflare (proxy ligado ou TTL baixo), nunca por IP. Conferir as URLs em `.env`, `capacitor.config` e builds do Electron.

---

## Fase 5 — Réplica em espera (quando houver orçamento)

- VPS pequena (2–4 GB) em **outro provedor/datacenter**.
- Forma mais simples e sem rede entre as VPS: Postgres em **standby alimentado pelo R2** (`restore_command = 'wal-g wal-fetch %f %p'` + `standby.signal`). Atraso ≈ `archive_timeout` (60s). O resto do Supabase fica parado na reserva.
- Alternativa de menor atraso: streaming replication por túnel privado (WireGuard/Tailscale), nunca com a porta 5432 aberta na internet.
- **Mesmas** chaves `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY` e senhas nas duas máquinas; senão todos os usuários (inclusive os APKs instalados) perdem a sessão.
- Troca **manual**: promover a réplica (`pg_promote()`), subir os outros serviços, apontar o DNS. Troca automática só com Patroni/pg_auto_failover e um terceiro nó; script caseiro com duas máquinas leva a split-brain.
- Ensaiar a troca a cada 6 meses.

---

## Checklist

- [ ] 0.1 Medir a VPS
- [ ] 0.2 Containers e versão do Postgres
- [ ] 0.3 Tamanho do banco e do WAL
- [ ] 0.4 `.env` e compose guardados fora da VPS
- [ ] 0.5 Remover `db:backup` quebrado do `package.json`
- [ ] 1.1 Limite de logs do Docker
- [ ] 1.2 Desligar serviços não usados
- [ ] 1.3 Swap
- [ ] 1.4 Timeouts
- [ ] 1.5 Slots de replicação
- [ ] 1.6 Regras de migration no guia
- [ ] 2.1 Health check externo
- [ ] 2.2 Alertas de disco/RAM/conexões + dead man's switch
- [ ] 3.1 Bucket e token R2 de backup
- [ ] 3.2 WAL-G disponível
- [ ] 3.3 Arquivamento de WAL ligado
- [ ] 3.4 Backup base diário
- [ ] 3.5 Primeiro teste de restauração
- [ ] 4 Runbook escrito
- [ ] 5 Réplica em espera

## Histórico de testes de restauração

| Data | Backup usado | Tempo total | Contagens conferem? | Observações |
|---|---|---|---|---|
| | | | | |
