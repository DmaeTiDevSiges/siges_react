# Assistente de início de visita (equipe + transporte) — design

Status: aprovado em 2026-12-02.

## Intenção e porquê
Equipe e veículo vêm preenchidos automaticamente ao iniciar uma visita e, às vezes, não são os reais.
O líder deve confirmar/corrigir esses dados antes de entrar na visita.

## Metas
- Assistente de 2 passos: (1) confirmar equipe, (2) confirmar transporte (veículo + km inicial).
- Confirmação **obrigatória**: o líder só entra na execução da visita após os 2 passos.

## Não-metas
- Mudar as RPCs `flow_order_visit_create_v2/v3`.
- Pedir confirmação retroativa em visitas já em andamento (migration marca as antigas como confirmadas).
- Auditoria detalhada de alterações.

## Abordagens consideradas
1. Assistente antes de criar a visita (RPC cria já com tudo): mexe em RPC e outbox offline; maior risco.
2. **Escolhida:** criar a visita como hoje e abrir o assistente em seguida; só frontend + 2 colunas.
3. Aviso na tela da visita, sem obrigatoriedade: não atende à regra.

## Desenho
- "Iniciar visita" (`onStartVisit`, App.tsx) cria a visita como hoje e, em vez de ir a `order-visit-execute`, abre o assistente (tela cheia, sem fechar, voltar do Android bloqueado via `useBackToClose`).
- Passo 1 Equipe: lista membros; remover (`removeTeamMember`) e adicionar (`addTeamMember`), com checagem de conflito (`getOpenVisitConflicts`). Líder não removível.
- Passo 2 Transporte: lista/troca veículos (`OrderVisitVehiclesList`), km inicial com a validação existente (`needsKmConfirmation`, km final do último lançamento). Opção "Não usei veículo" (km vazio, conta como confirmado).
- "Confirmar e entrar" grava a confirmação e abre a execução.
- Obrigatoriedade: qualquer caminho que abra a visita do líder sem confirmação cai no assistente (guard em `canEnterScreen`/rota de execução).
- Persistência: migration manual adiciona `orders_visits.ov_setup_confirmed_at` e `ov_setup_confirmed_by`; visitas existentes recebem `confirmed_at` preenchido. Não mexe em views.
- Offline: usa só métodos que passam pelo `dataService`/camada offline; a gravação da confirmação deve entrar na outbox (verificar na implementação).

## Decisões do desenvolvedor (a conferir)
- Só o líder confirma; outros membros não passam pelo assistente.
- "Sem veículo" conta como transporte confirmado.
- Sem pré-preenchimento pelo último veículo usado.

## Fica para quem implementar
Layout visual, textos, formato exato do guard, nome final das colunas/RPC de confirmação, testes.

## Revisão (2026-12-03), a pedido do usuário
- "Confirmar e entrar" fica sempre habilitado no passo do transporte: veículo e km inicial são opcionais
  (substitui a exigência de km e a opção "Não usei veículo").
- O assistente é um modal padrão que não fecha sem confirmar.
