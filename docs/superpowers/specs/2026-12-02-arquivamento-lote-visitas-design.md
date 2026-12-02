# Arquivamento em lote de visitas aprovadas — design (curto)

## Intenção
Na tela Gestão › Visitas, arquivar de uma vez as visitas "Aprovada" do filtro atual,
informando a data de pagamento efetivado e o documento de referência (ex.: nº de processo
em outro sistema de pagamento).

## Objetivos
- Botão "Arquivar aprovadas" no card Aprovada abre modal com: lista das visitas (desmarcáveis),
  total em R$, **data de referência** (`ov_payment_at`) e **documento** (`ov_payment_doc`), confirmação.
- Gravação atômica (um único update).

## Não-objetivos
- Preencher `ov_payment_invoices`; arquivar ativos da visita; desarquivar em lote; modo de seleção nos cards.

## Abordagens
A) Update em lote pelo cliente (escolhida, sugerida e aceita pelo usuário ao seguir o plano);
B) loop de `fileOrderVisit` (não atômico); C) RPC Postgres (robusta, mas pesada para o volume).

## Design
- **Migration** (aplicada manualmente): `ALTER TABLE orders_visits ADD COLUMN IF NOT EXISTS ov_payment_doc text;`
  Não é preciso recriar `v_orders_visits` agora (só se a coluna for exibida em listas; então usar
  `CREATE OR REPLACE VIEW`). Confirmar colunas reais via MCP `supabase-ro`.
- **Serviço** `visitsService.fileOrderVisitsBatch({ visitIds, userId, paymentAt, paymentDoc })`:
  update com `ov_is_filed=true`, `ov_approved_filed_user_id`, `ov_approved_filed_at=getBrazilTimestamp()`,
  `ov_payment_at`, `ov_payment_doc`; filtros `.in('id', ids)`, `.not('ov_is_filed','is',true)`, aprovada
  (conferir a condição real de "Aprovada" no código); retorna linhas afetadas; UI avisa se < selecionadas.
  Proxy no `dataService` no formato padrão. Fora da camada offline (exige conexão, mensagem clara).
- **UI**: componente em `components/ordersVisits/`, usado em `OrdersVisitsDashboardAdmin`. Data obrigatória,
  não futura, padrão hoje (formatar com `formatDateInBrazil`); documento obrigatório? **Minha decisão:
  opcional**, com máx. ~100 caracteres e trim. Visível só a quem já pode arquivar (copiar regra de
  `OrderVisitScreen.tsx`). Após sucesso: invalidar queries (TanStack Query).
- **Testes**: serviço (payload/filtros, nenhuma visita, parcial) e modal (validação de data, envio).

## Remoção do arquivamento unitário (pedido do usuário)
- O botão unitário não fica visível para ninguém (nem admin): remover de `OrderVisitCardDetail.tsx` (props `onFileVisit`/`isFileLoading`)
  e, em `OrderVisitScreen.tsx`, `handleFileVisit`, `isFiling`, o diálogo "Arquivar Visita" e a prop passada.
- Ajustar `OrderVisitCardDetail.test.tsx` (várias referências a `onFileVisit`/`isFileLoading`).
- `fileOrderVisit` (serviço, proxy no `dataService`, entrada em `offlineLayer.ts:168`) fica sem uso: remover
  junto, após confirmar por grep que ninguém mais chama.
- Permissão do botão em lote (decisão do usuário): visível só para `isAdminSuper` **ou** quem é
  `manager` do contrato selecionado ('viewer' NÃO conta). Com contrato único selecionado, basta
  `isUserContractManager(userId, contractId)` (já existe, role 'manager'). Validar também no update
  (visitas filtradas pelo contrato selecionado), não só na UI; RLS é a barreira final.

## Dashboard de visitas: contrato único (decisão do usuário)
- O filtro Contrato do dashboard passa a ser **seleção única**, obrigatória (hoje é multi, pré-marcando todos:
  `OrdersVisitsDashboardAdmin.tsx:367-380`, `requireContract` em `FilterBarResponsive`).
- Opções: manager ou viewer do contrato (`getManagedContracts` já faz isso); **isAdminSuper vê todos**
  (hoje `getManagedContracts` NÃO traz todos para admin: precisa de ramo para admin, p.ex. `getContracts()`
  sem ids; conferir assinatura e escopo por cliente/departamento).
- `FilterBarResponsive` é genérico: criar prop opt-in (ex.: `singleContract`) para não alterar as outras telas.
- Contrato padrão ao abrir: **minha decisão** = primeiro da lista (ordem alfabética); se o filtro aplicado
  já tem um contrato válido, mantém. Se o usuário sem nenhum contrato: estado vazio com aviso.
- Só o filtro Contrato vira único; todos os demais filtros do dashboard de visitas continuam como estão (multi).
- Fica fora: outras telas que usam o mesmo filtro continuam multi.

## A cargo do construtor
Nome exato dos componentes, condição de "Aprovada", regra de permissão, chaves de query a invalidar.
