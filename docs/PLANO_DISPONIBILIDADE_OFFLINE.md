# Plano — Informar disponibilidade sem internet

Data: 2026-11-28 · Situação: **desenho aprovado** · [plano de implementação](PLANO_DISPONIBILIDADE_OFFLINE_IMPLEMENTACAO.md)

## Objetivo

O técnico informa a disponibilidade de setores sem internet (situação, motivo, observação e foto). Ao voltar a conexão, os lançamentos são processados **na ordem do horário registrado no celular**, com o mesmo resultado de um informe feito online.

## Decididos com o usuário

- Vários lançamentos offline sobem em ordem cronológica do momento do registro.
- O processamento é o mesmo do online (histórico, situação, cascata, foto, mensagem).
- **Todas** as unidades e setores ficam disponíveis sem internet.
- `reported_at` = horário do celular no toque em Salvar; `created_at` = horário de **chegada no servidor**.
- Coluna `is_offline` marca o informe e os registros gerados pela cascata dele.
- O histórico do setor mostra um selo nos informes enviados sem internet.

## Fora do escopo

- Ativos, histórico, documentos e organograma no detalhe de unidades que não são de OS abertas.
- Cadastro ou alteração de unidades e setores sem internet.
- Site em produção e desktop (continuam sem modo offline).

## Alternativas consideradas

| | Caminho | Resultado |
|---|---|---|
| **A (escolhida)** | Função nova no banco que envolve a atual: não duplica, respeita a ordem e grava tudo em uma transação | Seguro com falhas e reenvios |
| B | O app decide e chama a função atual | Duplica o informe se a rede cair no meio; a decisão fica sujeita a corrida entre aparelhos |
| C | Só enfileirar a chamada atual | Informe antigo sobrescreve situação mais nova |

## Banco (migration nova, com `_DOWN`)

- `assets_available.offline_uuid uuid` com índice único parcial (evita duplicidade; só no setor informado).
- `assets_available.is_offline boolean NOT NULL`, padrão ligado a uma variável da transação
  (`coalesce(current_setting('siges.offline_report', true), '') = 'on'`). A função nova liga a
  variável, então os registros da cascata também nascem marcados, sem alterar a função atual.
  Registros existentes ficam `false`.
- `assets_available_offline(p_offline_uuid, <mesmos parâmetros da atual>)`:
  1. Já existe esse `offline_uuid` → devolve o id existente, sem fazer nada.
  2. Trava a linha do setor.
  3. Só para o informe vindo da fila: se o setor tem informe **mais recente** que `p_reported_at` (ou, num informe de indisponível, algum setor filho tem) → grava **só no histórico** (situação, cascata e "último informe" não mudam).
  4. Senão → chama `report_unit_asset_tag_availability` (mesmo processamento do online) e grava o `offline_uuid` na linha criada.
  5. Devolve `{ id, aplicado }`.
- `p_created_at` não vem do aparelho: a função usa `timezone('America/Sao_Paulo', now())`. Assim `created_at`
  (e `last_created_at` do setor) é a chegada no servidor, inclusive nas linhas da cascata.
- `p_reported_at` é o do celular; se estiver no futuro (relógio errado), vira o horário do servidor.
- A ordem entre informes é decidida por `reported_at`.
- Antes de implementar: conferir no banco vivo as views e funções que leem `created_at` de
  `assets_available` e confirmar que nenhuma calcula disponibilidade por ele; incluir `is_offline` no
  final de `v_assets_available` se alguma tela ou relatório precisar.
- Bloqueio por setor pai (`NODE_UNDER_CASCADE`) continua valendo.

## Download para o aparelho

- Em lote, paginado (limite de 1.000 linhas por consulta): unidades, setores de todas as unidades (`v_units_assets_tags`), vínculos pai/filho e motivos de indisponibilidade.
- Os setores vão completos da tabela `cfg_units_assets_tags`; da visão vêm só `id`, `unit_id` e as colunas que a tabela não tem (nomes).
- A camada offline monta a partir desses lotes as respostas que as telas pedem (detalhe da unidade, setores, formulário e bloqueio por cascata). Não há uma chamada por unidade.
- Roda no download automático (Meu Painel): unidades no máximo a cada 6 horas; situação dos setores também nas reconexões (no máximo a cada 30 minutos).

- Com internet, abrir uma unidade atualiza a situação dela no aparelho; depois de um informe enviado, a unidade é buscada de novo no servidor.
- A tela da unidade recarrega quando a conexão volta e quando a fila termina de enviar.

## No aparelho

Ao tocar em **Salvar** sem internet:

1. Guarda na fila o informe, a foto e o **horário do toque**; calcula ali se haverá mensagem (mudou a situação ou continua indisponível).
2. Atualiza a cópia local: situação e último informe do setor; se ficou indisponível, os filhos ficam bloqueados como no online (regra OR de múltiplos pais); se voltou, são liberados.
3. Assim o próximo informe já enxerga o resultado do anterior.

## Envio

Para cada informe, na ordem da fila: função nova → envio da foto → vínculo da foto → mensagem de WhatsApp.

| Situação | Comportamento |
|---|---|
| Rede cai no meio | Reenvia; não duplica o informe; a foto é sobrescrita |
| Há informe mais recente de outra pessoa | Entra no histórico com a foto; **não** muda a situação e **não** envia mensagem |
| Setor bloqueado pelo pai | "Recusado" na tela de pendências |
| Informe recusado | Não segura os seguintes; fica nas pendências com unidade e setor até ser descartado |
| Erro em um informe | Os seguintes **da mesma unidade** esperam (preserva a ordem da cascata); outras unidades seguem |

- A mensagem usa o horário do registro, não o do envio.
- Foto de informe antigo não substitui a foto do informe mais recente.
- A tela de pendências mostra "Disponibilidade do setor"; descartar remove o informe e a foto.
- Com envio pendente, as telas mostram a cópia do aparelho.

## Histórico do setor

A tela de disponibilidade do setor mostra o último informe e o gráfico de 7 dias (não há lista de histórico). No último informe com `is_offline`, selo **"Enviado sem internet · chegou em dd/mm às hh:mm"** (`created_at`). A data e a
hora principais continuam sendo as de `reported_at`.

Consulta de conferência:

```sql
SELECT id, unit_id, unit_asset_tag_id, is_available, reported_at, created_at,
       created_at - reported_at AS atraso
FROM public.assets_available
WHERE is_offline
ORDER BY reported_at DESC;
```

## Limites conhecidos

- Se a conexão cair exatamente durante o envio da mensagem, ela pode sair duas vezes.
- Sem internet, o bloqueio por cascata reflete o último download mais os informes do próprio aparelho.
- Fotos antigas dos setores podem não aparecer.

## Verificação

- Testes: ordem de envio, reenvio sem duplicar, informe antigo, cascata local, foto, mensagem e selo no histórico.
- SQL conferido no banco antes de publicar.
- Em aparelho: três informes sem internet (pai indisponível, pai disponível, filho indisponível), reconectar e conferir histórico, situação e mensagens.
