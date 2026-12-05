# Ajuste de inventário (compra direta)

Data: 05/12/2026 · Status: aguardando aprovação
Complementa `2026-12-04-controle-estoque-nf-design.md`.

## 1. Intenção
A nota finalizada é definitiva e o saldo de material controlado só muda por nota ou consumo. Falta um meio de corrigir o estoque quando há perda, quebra, diferença de contagem ou erro de digitação, **sem alterar o histórico** e deixando registrado quem fez e por quê.

## 2. Objetivos e não objetivos
**Objetivos:** ajustar quantidade (saída e entrada) e corrigir o preço do saldo que ainda resta; justificativa obrigatória; tudo visível no extrato.

**Não objetivos:** fluxo de aprovação; transferência entre almoxarifados; mudar valores já cobrados em visitas; trocar fornecedor, número ou data de nota; ajustes na empresa 1 (compra com autorização continua como hoje).

**Evitar:** apagar ou reescrever nota, apropriação ou ajuste; saldo negativo.

## 3. Abordagens
| Abordagem | A favor | Contra |
|---|---|---|
| A. Só quantidade | mais simples | erro de preço em nota finalizada fica sem correção |
| **B. Quantidade e preço do saldo restante (escolhida)** | cobre os erros prováveis sem mexer no passado | o já cobrado mantém o valor antigo |
| C. Estornar a nota inteira | refaz uma nota errada | só sem consumo; não cobre perda ou contagem |

## 4. Desenho

### 4.1 Tipos de ajuste
Cada ajuste vale para **um material em um almoxarifado**.

| Tipo | O que se informa | Efeito |
|---|---|---|
| Saída | quantidade; nota (opcional) | reduz o saldo, da nota indicada ou da mais antiga (PEPS). Não pode passar do disponível |
| Entrada | quantidade, preço; nota (opcional) | cria um lote de ajuste. Ligado a uma nota (quantidade digitada a menos), sugere o preço dela e ocupa o mesmo lugar na fila. Sem nota (sobra), entra na fila pela data do ajuste. Atende pendências |
| Correção de preço | nota com saldo; novo preço | o saldo restante passa a um lote com o preço novo, no mesmo lugar da fila. O consumido não muda |

**Motivo** (obrigatório): perda, quebra, diferença de contagem, erro de digitação, devolução ao fornecedor ou outro; mais uma **justificativa** em texto.

### 4.2 Regras
- Efeito imediato; o ajuste é **definitivo**. Um erro se corrige com outro ajuste.
- Peça que uma visita devolve ao estoque volta ao lote de onde saiu. Se o preço daquele lote foi corrigido depois, volta ao lote corrigido.
- Visitas sem preço manual que passarem a consumir usam o preço novo. Visitas aprovadas ou arquivadas nunca mudam de valor.
- Ajuste não altera o preço de catálogo, exceto correção de preço na nota mais recente do material.
- Saldo do almoxarifado e custo médio continuam calculados a partir dos lotes.
- Regra e validações no banco, numa única transação, com as mesmas travas da baixa.

### 4.3 Telas
- Botão **Ajustar** no cartão do almoxarifado, na tela do material, abrindo uma janela com tipo, quantidade ou preço, nota, motivo e justificativa, e a prévia do saldo antes e depois. Confirmação avisando que é definitivo.
- **Extrato:** linhas de ajuste com motivo, justificativa e autor. Correção de preço aparece com preço antigo e novo, sem mudar o saldo. Os totais separam ajustes de entradas por nota e usos.
- **Detalhes da nota:** indica itens que tiveram ajuste.

### 4.4 Acesso
Permissão própria ("Ajuste de inventário"): **Mostrar** para ver e **Criar** para ajustar, separada da de notas. Cada empresa só ajusta o próprio estoque; super admin vê tudo.

### 4.5 Testes
Saída por PEPS e por nota indicada; saída maior que o saldo; entrada ligada e sem nota; pendência atendida por entrada; correção de preço com consumo anterior intacto; devolução de visita após correção; visita aprovada; sem permissão; material da empresa 1; concorrência com a baixa.

## 5. Restrições
- Migration aplicada manualmente, com `_DOWN` e `_TESTE`, ensaiada antes sem gravar.
- Conferir o banco vivo; testes SQL devem incluir ao menos uma leitura como usuário sem privilégio.
- A devolução ao lote corrigido exige ajustar a função de devolução existente e a restrição `saldo <= quantidade` do lote.

## 6. A critério de quem implementar
Modelagem das tabelas (inclusive reaproveitar notas com um tipo "ajuste"), nomes e detalhe visual.
