# Plano — fechamento da Gestão de Contratos

Branch: `feat/gestao-contratos` (6 commits sobre `main`, sem push). Design: `docs/superpowers/specs/2026-12-13-gestao-contratos-design.md`. Plano original: `docs/superpowers/plans/2026-12-13-gestao-contratos.md`.

## Estado
Entregue e testado: view `v_contracts_management`, serviço `getContractsManagement`, tela de gestão, botão na lista de contratos, aba "Execução" no detalhe. `tsc` ok, ESLint sem erros, suíte 2126/2127 (1 timeout por carga que passa isolado). Ninguém abriu a tela no navegador ainda.

## Fase 1 — Decisão e publicação (bloqueia o deploy)
1. ~~Definir o que conta como "executado"~~ — **decidido: só visitas aprovadas** (`ov_processing_id = 5`, inclui as arquivadas). Já aplicado no SQL da migration. Conferir após aplicar: um contrato conhecido tem `executed_value` igual à soma manual das visitas aprovadas dele.
2. **Aplicar a migration** no SQL Editor (antes de publicar o app). Conferir `SELECT * FROM v_contracts_management LIMIT 10` e que um perfil sem acesso total vê só os contratos do seu escopo (RLS com `security_invoker`).
3. **Validar no navegador** (`npm run dev`): painel, filtros de prazo, alertas, contrato sem prazo/valor, estourado, e a aba Execução. Corrigir o que o olho pegar.
4. **Merge e deploy:** merge em `main`, push e botão Deploy no Easypanel (push sozinho não publica).

## Fase 2 — Acabamento (não bloqueia)
| # | Item | Como | Teste |
|---|------|------|-------|
| 1 | Voltar do detalhe aberto pela Gestão volta para a Gestão | guardar a origem em `App.tsx` ao chamar `handleContractManagementSelect` e usá-la no ramo `contract-details` do `handleBack` | teste do ramo de voltar |
| 2 | Aba Execução carrega todos os contratos | `getContractManagementById(id)` filtrando a view e os gestores por `contract_id` | teste do serviço |
| 3 | `.in()` com muitos ids pode estourar a URL | como a view é `security_invoker`, consultar sem `.in` e cruzar no cliente | teste do serviço |
| 4 | Contrato com valor 0 e execução > 0 sem alerta | tratar `totalValue === 0` com execução positiva como `estourado` | caso novo em `contractsManagement.test.ts` |
| 5 | KPI "Saldo" desconta execução de contrato sem valor | somar o executado só dos contratos com `totalValue` | ajustar o teste que fixa o comportamento |
| 6 | "Agora" do semáforo não vira à meia-noite | calcular `now` a cada render ou por intervalo | teste com relógio falso |
| 7 | Gestor oculto pelo RLS vira "Sem gestor" | diferenciar "sem gestor" de "gestor não visível" | teste do serviço |
| 8 | `handleContractManagementSelect` sem tratamento de erro | `try/catch` com `toast.error` | teste de UI |

## Fase 3 — Escopo adiado (só se você quiser)
- Abas de visitas e veículos vinculados no detalhe do contrato.
- Item de menu e permissão `contracts_management`, se quiser restringir por perfil.
- Atualização em tempo real (exige assinatura de contratos no `dataService`).
- Filtro por cliente como seleção, no lugar da busca por texto.
- Verificar o comportamento de `getContractsManagement` na camada offline (`services/offline/`).

## Riscos
- Se o critério de "aprovada" for outro (por exemplo, exigir também custo aprovado em `ov_costs_status`), o saldo muda: conferir com um contrato real antes do deploy.
- A migration é manual: publicar o app antes dela mostra a mensagem de erro na tela.
- `ContractForm` e `invoiceDelete` têm testes lentos que já falhavam em `main`, e não são desta frente.
