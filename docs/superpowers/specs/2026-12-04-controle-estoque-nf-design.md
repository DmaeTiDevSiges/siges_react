# Controle de estoque de materiais por nota fiscal

Data: 2026-12-04 · Status: revisado (dois processos de compra), aguardando aprovação

## 1. Intenção

A empresa prestadora compra materiais de vários fornecedores, com nota fiscal (NF), e os mantém em estoque. Cada visita deve apropriar e cobrar **somente a quantidade realmente usada nos ativos**, ao preço da nota de origem.

Há **dois processos de compra**:

| | Compra com autorização | Compra direta |
|---|---|---|
| Quem usa | empresa 1 | demais empresas |
| Fluxo | solicitar, autorizar, concluir (como hoje) | nota fiscal com fornecedor, almoxarifado e itens; finalizar dá entrada |
| Baixa pelas visitas | não | sim, PEPS por nota |
| Cobrança | preço do catálogo | preço da nota |

**Tudo o que este documento diz sobre notas, lotes, baixa, pendências e saldo inicial vale apenas para empresas em compra direta.**

Exemplo: NF com 10 rolamentos. Visita 1 usa 2 (cobra 2, restam 8). Visita 2 usa 1 (cobra 1, restam 7).

## 2. Objetivos, não objetivos e o que evitar

**Objetivos**
- Registrar a NF com fornecedor e vários itens.
- Baixar o estoque automaticamente pelo lançamento de material no ativo.
- Saber de qual NF saiu cada quantidade cobrada, e quanto resta de cada NF.
- Cobrar ao preço da nota.

**Não objetivos (nesta entrega)**
- Fluxo de requisição, separação e entrega; custódia de material com o técnico.
- Transferência entre almoxarifados e devolução a fornecedor.
- Importação de XML da NF-e, escrituração fiscal ou contábil.
- Recalcular visitas anteriores à ativação.
- Alterar o fluxo da compra com autorização, ou levar nota fiscal e baixa automática à empresa 1.
- Corrigir automaticamente os saldos já afetados pelos erros da conclusão de compra.

**Evitar**
- Passos novos para o técnico no lançamento.
- Bloquear o lançamento por falta de saldo ou de internet.
- Alterar valores de visita com custos aprovados ou arquivada.

## 3. Situação atual

- `warehouses` e `warehouses_materials` guardam saldo (inteiro) por almoxarifado.
- `materials_purchases` tem um material por compra, sem fornecedor nem NF.
- `orders_visits_assets_materials` não baixa estoque; o valor unitário vem de `materials.price_unit`.
- O catálogo é separado por empresa prestadora (`materials.provider_company_id`).
- Não há cadastro de fornecedores no schema de referência.
- A conclusão de compra tem erros: descarta almoxarifado, quantidade e valor alterados na janela; soma no primeiro saldo do material, de qualquer almoxarifado; não soma nada se não houver saldo; troca o custo médio pelo último preço; e não verifica o erro da gravação do saldo.

## 4. Abordagens

| Abordagem | A favor | Contra |
|---|---|---|
| **1. PEPS: o primeiro que entra é o primeiro que sai (escolhida)** | Liga cada cobrança a uma NF sem trabalho em campo | A peça física pode não ser a daquela NF |
| 2. Técnico escolhe a NF | Fiel à peça, se identificada | Mais trabalho e erro, sobretudo offline |
| 3. Saldo único com custo médio | Mais simples | Não mostra a NF de origem |

Escolha do solicitante: **opção 1, com cobrança partindo do preço da nota**.

## 5. Desenho

### 5.0 Escolha do processo
Configuração no cadastro da empresa: "compra com autorização" ou "compra direta". Começa com autorização só na empresa 1; as demais, inclusive novas, nascem em compra direta. Só o super admin altera. Passar para compra direta cria o saldo inicial da empresa; com notas registradas, não é possível voltar.

### 5.1 Dados
- **Fornecedor:** cadastro próprio (CNPJ ou CPF, nome, contato, telefone, e-mail, ativo). Cada empresa vê só os seus.
- **Nota de entrada:** empresa (dona), fornecedor, número, série, data de emissão, almoxarifado, anexo opcional, situação (rascunho, finalizada, cancelada). Não permite repetir fornecedor + número + série entre notas não canceladas.
- **Item da nota (lote):** material do estoque, quantidade, valor unitário, saldo restante.
- **Apropriação:** liga o lançamento de material no ativo a um lote, com quantidade e preço. É a fonte da rastreabilidade.
- A tela mostra o total de cada item, a soma das quantidades e o valor total.
- **Salvar rascunho** não mexe no estoque. **Finalizar e dar entrada** atualiza o saldo do almoxarifado. Rascunho pode ser editado ou cancelado livremente.
- Quantidades passam a aceitar fração. `warehouses_materials` continua como saldo consolidado, atualizado a partir dos lotes.

### 5.2 Baixa (no banco)
Feita por gatilho em `orders_visits_assets_materials`, para valer também para sincronização offline, cópia de relatório e importações.

- **Inclusão:** consome os lotes do material com saldo, por data de emissão e depois ordem de registro, em todos os almoxarifados da empresa.
- **Aumento de quantidade:** consome mais. **Redução:** devolve primeiro ao lote consumido por último.
- **Exclusão** (lógica ou física) e cancelamento de visita ou OS: devolve tudo.
- Consumos simultâneos travam os lotes, para o saldo nunca ficar negativo.
- NF registrada com data antiga não redistribui apropriações já feitas.

### 5.3 Preço
- O lançamento continua sendo uma linha por material. Se consumir duas notas, o valor unitário é a média ponderada e o detalhe mostra cada parcela (1 × R$ 50 + 2 × R$ 60 = R$ 170). O total em centavos deve bater com a soma das parcelas.
- O A/D do contrato continua aplicado sobre esse valor.
- Quem tem permissão de custos pode alterar o valor; a linha fica marcada como "preço manual" e a baixa não o sobrescreve. A NF de origem permanece registrada.
- Sem internet, o aparelho mostra um preço provisório; o definitivo vem na sincronização.

### 5.4 Falta de saldo
O lançamento é aceito. A parte sem lote fica **pendente de nota**, com o preço do catálogo como provisório. Quando entrar uma nota do material, as pendências são atendidas das mais antigas para as mais novas e o preço é atualizado. Em visita aprovada ou arquivada, a NF é vinculada, mas o valor cobrado não muda.

### 5.5 Início do controle
- Um material de empresa em compra direta passa a ser controlado a partir da primeira entrada. Antes disso, funciona como hoje, sem pendências.
- Saldos já existentes dessas empresas viram lotes de "saldo inicial", sem NF, ao custo médio atual, e são consumidos primeiro.
- Lançamentos anteriores não são alterados.

### 5.6 Compras e correções
- **Compra direta:** não há solicitação nem autorização. Solicitações em aberto dessas empresas devem ser concluídas ou canceladas antes da ativação.
- Nota finalizada é definitiva: não pode ser editada nem cancelada, mesmo sem consumo (decisão de 05/12/2026). Só o rascunho pode ser alterado ou descartado.
- Em material controlado, o saldo só muda por nota ou consumo. **Não há ajuste manual** para perda, quebra ou inventário nesta entrega.

### 5.6.1 Correção da compra com autorização
O fluxo não muda. A conclusão passa a:
- gravar a quantidade, o valor e o almoxarifado confirmados na janela, também na própria compra;
- somar no almoxarifado escolhido, criando o saldo se não existir;
- calcular o custo médio ponderado do almoxarifado;
- aceitar fração e fazer tudo numa única operação: se algo falhar, a compra não é concluída e o erro aparece;
- concluir somente compra autorizada, uma única vez.

Compras já concluídas não são recalculadas; uma consulta lista as afetadas para conferência com o estoque físico.

### 5.7 Telas
- Em Materiais, para compra direta: **Fornecedores** e **Notas de entrada** (lista e formulário), no lugar das solicitações de compra.
- No material: saldo por nota e extrato (entradas e consumos, com visita e ativo).
- No lançamento do ativo: saldo disponível, notas de origem e aviso de pendência.
- Lista de **pendentes de nota**.
- Nos custos da visita: NF de origem de cada material.

### 5.8 Acesso e testes
- Fornecedores e notas seguem permissão própria; só usuários da empresa dona, e o super admin, os veem (RLS). O cliente vê o valor cobrado, não a nota.
- Testar: o exemplo dos rolamentos, consumo em duas notas, redução e exclusão, falta de saldo e posterior entrada, visita aprovada, reenvio offline sem baixa dupla, consumo simultâneo, rascunho sem efeito no estoque, material da empresa 1 sem mudança de comportamento e os cinco erros da conclusão.

## 6. Entrega em etapas
1. Correção da conclusão de compra (pode ser publicada sozinha).
2. Banco: processo por empresa, fornecedores, notas, lotes, apropriações e saldo inicial.
3. Gatilhos de baixa, preço e pendências.
4. Telas de fornecedores e compra direta.
5. Telas de saldo, extrato, pendências e origem na visita; ajustes offline.

## 7. Restrições
- Migrations aplicadas manualmente no SQL Editor, com arquivo de reversão.
- Conferir colunas, views e gatilhos no banco vivo antes (o `schema.sql` pode estar defasado), inclusive o cadastro de empresas e o que depende de `warehouses_materials.quantity`.
- Seguir a arquitetura de serviços, o `dataService` e a camada offline existentes.

## 8. A critério de quem implementar
Nomes de tabelas e colunas, organização dos serviços e componentes, e o detalhe visual das telas.
