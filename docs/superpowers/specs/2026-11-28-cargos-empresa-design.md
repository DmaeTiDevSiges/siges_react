# Cargos por empresa — desenho

Data: 28/11/2026 · Situação: aprovado em 28/11/2026 (ajustes de empresa do usuário e solicitante feitos no plano)

Itens marcados **(proposta)** não foram pedidos explicitamente e podem ser alterados.

## 1. Intenção

Cadastrar cargos por empresa, vincular cada usuário a um cargo, mostrar o **código do cargo**
abaixo do nome (junto ao avatar) e nos PDFs. A equipe e as aprovações de cada visita guardam
o cargo da época.

## 2. Objetivos e limites

Objetivos:
- Cadastro em Ajustes: `company_id`, `code`, `description`, por empresa selecionada.
- Vínculo em `users.company_job_id`, escolhido na aba **Organização** do perfil.
- Registro histórico em `orders_visits_teams.company_job_id` e, para as aprovações, em
  `orders_visits`.
- Código visível nas telas e PDFs listados abaixo.

Fora do escopo:
- Cargo não altera permissões; o Perfil de Acesso continua como está.
- **(proposta)** Visitas já existentes não são preenchidas retroativamente.
- **(proposta)** `orders_visits_extras_teams` fica de fora (não encontrei uso no app).
- **(proposta)** Assinaturas de empréstimo e demais documentos não guardam cargo histórico.

O que seria falha: um relatório de visita antigo mudar de cargo após uma promoção.

## 3. Caminhos considerados

| Caminho | Favor | Contra |
|---|---|---|
| 1. Consulta única no app (usuário → código) | Não mexe em views | Sozinho, mostra sempre o cargo atual |
| 2. Código nas views do banco | Dado chega pronto | Muitas views, risco em dependentes |
| 3. Opção 1 + cargo gravado no ato | Preserva a história | Exige coluna nova |

Escolhido: **1 para o cargo atual + registro em `orders_visits_teams`** (variação da 3,
definida pelo usuário: o histórico fica na equipe e nas aprovações da visita).

## 4. Banco (migration aplicada manualmente, com `_DOWN`)

### `cfg_companies_jobs`
- `id` identity, `company_id` (FK `cfg_companies`, obrigatório), `code` e `description`
  (obrigatórios), `is_available`, `is_deleted`.
- **(proposta)** `code` único por empresa entre os não excluídos, sem diferenciar caixa.
- `description` com no máximo 80 caracteres, para caber no quadro de aprovações.
- Sem `DELETE` pelo app: retirada por Ativo/Inativo ou `is_deleted`.
- **(proposta)** Leitura para autenticados; gravação só para super admin (RLS).
- Auditoria no padrão de `20261206_add_assets_tags_subs_locations.sql`, incluindo o
  `GRANT` para `claude_ro`.
- **(proposta)** O banco impede alterar o `code`, a `description` (ou a empresa) de um cargo já registrado em
  alguma visita (equipe ou aprovações). Sem isso, editar o cargo mudaria o histórico.
  Para mudar, cria-se outro cargo. Ativar/inativar continua liberado, e correções de
  digitação podem ser feitas pelo SQL Editor.

### `users.company_job_id`
- FK para `cfg_companies_jobs`, opcional.
- O cargo precisa ser da mesma empresa do usuário: a da equipe (`cfg_teams.company_id`) e,
  sem equipe, `users.company_id` (mesma regra que o app já usa). Se a empresa mudar, o cargo
  é limpo.
- **(proposta)** Só admin altera (validado no banco, não apenas na tela).

### `orders_visits_teams.company_job_id`
- FK para `cfg_companies_jobs`, opcional.
- Gatilho `BEFORE INSERT OR UPDATE` copia o cargo atual do usuário na inclusão (ou na troca
  de `user_id`). Em outras alterações, o valor anterior é mantido, mesmo que o app envie
  outro. Correções pelo SQL Editor (`auth.uid()` nulo) são permitidas.
- No gatilho, cobre todos os caminhos de inclusão: RPCs `flow_order_visit_create_v2/v3`,
  `visitsService`, IA e sincronização offline.
- Consequências aceitas **(proposta)**: remover e incluir de novo um membro registra o cargo
  do momento da nova inclusão; visita criada offline registra o cargo do momento do envio.

### `orders_visits`: cargo nas aprovações
Cinco colunas opcionais, FK para `cfg_companies_jobs`:

| Coluna nova | Usuário | Data |
|---|---|---|
| `ov_reported_company_job_id` | `ov_reported_user_id` | `ov_reported_at` |
| `ov_revised_company_job_id` | `ov_revised_user_id` | `ov_revised_at` |
| `ov_disapproved_company_job_id` | `ov_disapproved_user_id` | `ov_disapproved_at` |
| `ov_approved_company_job_id` | `ov_approved_user_id` | `ov_approved_at` |
| `ov_approved_filed_company_job_id` | `ov_approved_filed_user_id` | `ov_approved_filed_at` |

- Gatilho `BEFORE INSERT OR UPDATE`: quando o usuário ou a data da etapa muda, copia o cargo
  atual desse usuário; usuário vazio limpa a coluna. Nos demais casos mantém o valor anterior.
  Mesma exceção para o SQL Editor.
- Ato feito offline registra o cargo do momento do envio.
- **(proposta)** O app lê essas colunas sem alterar a `v_orders_visits`.

## 5. Aplicativo

### Cadastro em Ajustes
- **(proposta)** Item "Cargos" na seção Empresas, visível para super admin.
- Lista com seletor de empresa, busca, novo/editar e ativar/inativar. Sem empresa
  selecionada não há lista nem botão de novo.
- Código aqui é o `code` digitado; **(proposta)** gravado em maiúsculas.
- Serviço em `services/companies/`, proxy em `dataService`, leitura com TanStack Query.

### Perfil do usuário
- Campo **Cargo** na aba Organização, com os cargos ativos da empresa selecionada, exibidos
  como `código - descrição`, e opção "Nenhum". Um cargo inativo já vinculado continua
  aparecendo.
- `UserViewScreen`: linha "Cargo"; o rótulo "Perfil / Cargo" passa a ser "Perfil de Acesso".

### Cargo atual (consulta única)
- Uma consulta "usuário → código", em cache, disponível também sem internet (incluir no
  pacote de campo). Precisa paginar acima do limite de linhas do Supabase.
- Invalidada ao salvar um cargo ou um perfil.

### Regra de qual código mostrar
- **Contexto de uma visita** (equipe na tela e no PDF): o registrado em
  `orders_visits_teams`. Registro sincronizado sem cargo fica em branco. Membro incluído
  offline e ainda não enviado mostra o atual.
- **Demais lugares:** o cargo atual.
- **Aprovações de uma visita:** a descrição do cargo registrado em `orders_visits`. Etapa sincronizada sem cargo
  fica em branco; ato offline ainda não enviado mostra o atual.
- Sem cargo: nada é exibido, sem linha ou parênteses vazios.

### Telas **(proposta)**
Cabeçalho, perfil, visualização e lista de usuários, equipe do perfil e equipe da visita.

### PDFs **(proposta)**
Relatório de visita (individual e em lote):
- Responsável (equipe), código entre parênteses: `João (LID), Maria (TEC-II)`.
- Assinatura do líder: passa a imprimir o nome, com o código abaixo, usando o cargo
  registrado na equipe.
- Quadro de aprovações: **descrição completa do cargo** abaixo do nome, usando o cargo
  registrado na etapa. A descrição quebra em mais linhas na coluna, sem cortar o texto.
- Requisitante externo e chat ficam sem cargo.
- Conferir o espaço do rodapé fixo para as linhas novas não sobreporem o conteúdo.

Demais relatórios, código abaixo do nome:
- Empréstimo de ativo: vistoriadores e assinaturas de usuários (cargo atual).
- Ferramentas por responsável (cargo atual).
- Listas de OS e de SS: líder (cargo atual). O solicitante é texto livre em `orders`, sem
  vínculo com um usuário, e por isso fica sem cargo.

## 6. Testes
- Serviço do cadastro e regra de qual código mostrar (`*.test.ts`).
- Tela do cadastro e campo no perfil (`*.test.tsx`).
- PDFs: com cargo e sem cargo.
- Arquivo `_TESTE.sql` para os gatilhos e a RLS.

## 7. A cargo de quem implementar
Organização dos componentes e identificação dos IDs de usuário que cada PDF precisa receber
(hoje alguns recebem só o nome). A migration deve ser aplicada antes de publicar o app.
