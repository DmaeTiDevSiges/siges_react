# NFs de serviço com saldo, associadas aos serviços da visita

Data: 2026-12-17 · Status: regras definidas na conversa; aguardando aprovação para implementar

Legenda: **[S]** decidido pelo solicitante; **[P]** proposta.

## 1. Intenção

Cadastrar as NFs dos prestadores de serviço e, no item de serviço da visita, indicar qual NF o cobre e quanto abater dela. [S]

Com isso se sabe quanto de cada NF já foi apropriado, em quais visitas, e o mesmo valor não é usado duas vezes. [P]

## 2. Escopo

**Objetivos**
- Cadastro de NF de serviço: prestador, número, data, descrição e valor. [S]
- Associar a NF ao serviço da visita, com abatimento e saldo. [S]
- Um só cadastro de fornecedores, com tipo: Fornecedor, Prest. serviço ou Ambos. [S]

**Fora desta etapa** [P]
- Associar sem internet, importar XML, impostos retidos.
- Converter em NF os textos já digitados no campo "Observações (NF, prestador)".

**Seria um fracasso** se o saldo da NF ficasse negativo, se a cobrança da visita mudasse por causa da NF, ou se o cliente visse o prestador, o valor ou o saldo da NF.

## 3. Situação atual

- A NF e o prestador do serviço são texto livre nas observações, sem conferência.
- O cadastro de fornecedores já tem CNPJ/CPF único por empresa, mas só o vê quem tem permissão de NF de materiais, e o acesso só aparece em empresas de compra direta.
- Nos materiais, o banco escolhe a nota (PEPS) e o preço dela vira a base da cobrança. No serviço não há estoque, e o preço parte do contrato.

## 4. Abordagens

| Abordagem | A favor | Contra |
|---|---|---|
| **1. Tabelas próprias de NF de serviço e de abatimento, com fornecedor compartilhado (escolhida)** | Não toca no estoque; saldo simples; prestador sem cadastro repetido | Duas tabelas e uma tela novas |
| 2. Usar a NF de materiais com um tipo | Menos tabelas | Exige almoxarifado, material e lotes, que serviço não tem |
| 3. Só campos de NF no serviço da visita | Muito simples | Sem saldo nem limite |

**Cobrança:** opção A. O serviço continua cobrado pelo contrato; a NF só controla o saldo. [S]

## 5. Regras

### 5.1 Fornecedor com tipo
- Tipo obrigatório: Fornecedor, Prest. serviço ou Ambos. [S] Os cadastros atuais viram Fornecedor. [P]
- NF de materiais lista Fornecedor e Ambos. NF de serviço lista Prest. serviço e Ambos.
- No cadastro aberto pela própria NF, o tipo vem preenchido conforme a nota.
- CNPJ/CPF já cadastrado com o outro tipo: o sistema oferece mudar para Ambos, em vez de só recusar.
- Não é possível tirar um tipo que tenha NF não cancelada, nem excluir fornecedor com NF de qualquer tipo.
- Quem tem só uma das permissões (NF de materiais ou NF de serviço) vê só os tipos correspondentes.

### 5.2 NF de serviço

| Campo | Regra |
|---|---|
| Empresa | A do prestador escolhido, definida pelo banco |
| Prestador | Obrigatório, tipo Prest. serviço ou Ambos |
| Número | Obrigatório; não se repete para o mesmo prestador, ignorando pontuação e zeros à esquerda |
| Data de emissão | Obrigatória |
| Descrição | Obrigatória |
| Valor | Obrigatório, maior que zero |
| PDF | Opcional no rascunho, obrigatório para finalizar [P] |

- `Rascunho → Finalizada`; ambas podem ir para `Cancelada`. [P]
- Só o rascunho é editável. Só a finalizada pode ser associada.
- Excluir uma NF é cancelá-la: ela sai das listas e o número fica livre. NF com abatimento não pode ser excluída.

### 5.3 Abatimento
- **Valor abatido = quantidade × valor unitário do próprio serviço na visita**, em centavos. Ao associar, escolhe-se só a NF; nenhum valor é digitado. [S]
- Se a quantidade ou o valor do serviço mudar, o abatimento acompanha. [S]
- O A/D não entra no cálculo. [P]
- Uma NF atende vários serviços e visitas. Cada serviço tem no máximo uma NF, porque ela cobre o serviço inteiro. [P]
- O abatimento nunca passa do saldo da NF, mesmo com lançamentos simultâneos. Um aumento de quantidade ou valor que passe do saldo é recusado, com aviso, e o serviço mantém o valor anterior. [P]
- Para corrigir, troca-se ou remove-se a NF.

Exemplo: NF de R$ 5.000,00. Serviço com 7,70 H × 47,49: abate R$ 365,67, saldo R$ 4.634,33. Se a quantidade passar a 8,00, abate R$ 379,92, saldo R$ 4.620,08.

### 5.4 Devolução e travas
- Remover a associação, o serviço ou a visita, e cancelar a visita ou a OS, devolve o valor ao saldo. Reabrir uma visita cancelada não refaz a associação.
- Com custos aprovados ou visita arquivada, não é possível incluir, trocar nem remover a NF.

### 5.5 Acesso [P]
- Permissão nova "NFs de serviço" (ver, criar, editar, excluir), disponível para qualquer empresa.
- Só associa, e só vê a NF no serviço, quem tem a permissão: ver NFs de serviço e, para associar, também custos da visita. [S]
- Só aparecem NFs da prestadora da OS, e só para usuários dessa empresa ou `isAdminSuper`. No app, o cliente não vê NF nem abatimento. A exceção é o número da NF no relatório PDF (seção 6).

## 6. Telas

**NFs de serviço**: item novo no menu lateral, no menu do celular e nos atalhos. Abas "NFs de serviço" e "Prestadores".

```
Dezembro/2026  ‹ ›                                  [Nova NF]
NF 154 · Prestador X                            FINALIZADA
10/12/2026 · Rebobinamento de motores
Valor 5.000,00   Abatido 365,67   Saldo 4.634,33
```

O detalhe mostra o PDF e onde a NF foi usada: visita, serviço, quantidade × valor e abatido.

**Serviço da visita**

A NF ocupa o lugar do campo "Observações (NF, prestador)", que deixa de existir no serviço. [S] Texto já digitado continua aparecendo, só para leitura, e segue no relatório PDF. [P] Os materiais mantêm as observações. Quem não tem acesso a NFs de serviço vê só o texto antigo, quando houver.

```
AUXILIAR MECANICA - H                                   [excluir]
Quantidade 7,70 H    Vlr. unit. 47,49    A/D 1    Total R$ 365,67
NF DE SERVIÇO
[ Selecionar NF...                                             ]

depois de escolher:
NF 154 · Prestador X      Abatido R$ 365,67    [trocar] [remover]
```

A escolha mostra número, prestador e saldo de cada NF. NF sem saldo para o valor do serviço não aparece. [S] Sem nenhuma NF disponível, a tela explica o motivo.

Sem internet, a tela informa que associar NF exige conexão.

**Relatório PDF da visita** (individual e em lote): abaixo da descrição do serviço aparece `NF 154`, em qualquer relatório, inclusive no gerado por quem não tem a permissão de NF. [S] Sai só o número, sem prestador, valor da NF nem saldo. [P]

```
AUXILIAR MECANICA - H      7,70 H    47,49    1    365,67
NF 154
```

Sem internet, o relatório sai sem o número.

**Fornecedores**: campo Tipo no formulário; tipo e filtro na lista.

## 7. Banco

Uma migration com `_DOWN` e `_TESTE`, aplicada manualmente.

- `materials_suppliers.supplier_type`: `supplier`, `service` ou `both`.
- `services_invoices`: a NF. O saldo é calculado (valor menos a soma de quantidade × valor unitário dos serviços associados), não gravado.
- `orders_visits_services_invoices`: liga um serviço da visita a uma NF. Não guarda valores: o abatido sai do próprio serviço.
- Gravação só por funções, que conferem permissão, situação e saldo com a NF travada. Um gatilho confere o saldo quando a quantidade ou o valor do serviço aumenta.
- Uma função de leitura devolve só o número da NF de cada serviço da visita, para o PDF.
- Rota de permissão `services_invoices`. Auditoria nas duas tabelas.

## 8. Arquivos

O PDF usa a área de notas já aceita pelo servidor de arquivos (`materials/invoices/<empresa>/services/`), sem publicar o worker. Limite conhecido, igual ao das NFs de materiais: quem tiver o endereço do arquivo consegue abri-lo.

## 9. Entrega

Ordem: migration, permissões nos perfis, app. O app novo depende da migration aplicada.
