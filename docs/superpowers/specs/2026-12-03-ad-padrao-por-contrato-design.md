# A/D padrão por contrato — design curto

Data: 2026-12-03 · Status: aprovado

## Intenção

O total de cada item é `valor unitário × quantidade × A/D`. Serviços, materiais e transporte (veículos) têm cada um o seu A/D no contrato. No lançamento, o A/D aparece preenchido com o padrão do contrato e pode ser editado.

## Objetivos

- Três campos no contrato: A/D de serviços, de materiais e de Km rodado. Fator maior que zero, 4 casas, inicial 1.
- Ao lançar um item na visita, mostrar o A/D preenchido, editável antes de confirmar.
- Gravar no item o valor confirmado. O A/D pode ser editado até a visita ser arquivada (`ov_is_filed`); depois disso fica somente leitura. A regra vale na tela e no banco (gatilho na mesma migration que recusa alterar `discount` em visita arquivada). As permissões de edição que já existem continuam valendo.

## Fora do escopo

- Recalcular visitas já lançadas. Mudar o padrão do contrato só afeta lançamentos novos.
- Veículos: o A/D do contrato vale **apenas para o Km rodado**. Ociosidade, rateio de aluguel/despesas e qualquer outro tipo de custo de veículo continuam com A/D 1.

## Abordagens

1. **Janela de confirmação no lançamento (escolhida):** ao tocar no item, abre uma janela com o A/D preenchido. Atende o "informar no momento do lançamento", ao custo de um toque a mais.
2. **Incluir direto e editar na linha:** sem toque extra, mas o A/D não é informado no lançamento.
3. **Calcular na leitura a partir do contrato:** descartada, pois alteraria visitas já aprovadas.

## Desenho

- **Banco:** migration com três colunas em `contracts` (`numeric NOT NULL DEFAULT 1`, `CHECK > 0`) (o app lê os fatores direto da tabela; nenhuma view muda). Aplicação manual no SQL Editor.
- **Contrato:** os três campos no `ContractForm`.
- **Serviços do contrato:** o A/D é um só, o do contrato. Deixa de ser editável serviço a serviço (inclusive na janela de associar serviço); a tela só o exibe. Ao salvar um novo A/D no contrato, o `discount` e o `value_total` de todos os serviços daquele contrato são atualizados.
- **Valores atuais:** a migration inicia o A/D de serviços do contrato com o valor usado hoje quando todos os serviços dele têm o mesmo; quando há valores diferentes, fica 1 e a migration lista esses contratos para revisão.
- **Serviços, materiais e Km rodado na visita:** o valor sugerido é o respectivo A/D do contrato da OS da visita. Em veículos, só o lançamento por Km mostra e recebe esse A/D.
- **Lançamento:** uma janela comum aos três tipos, com o campo A/D e a dica de desconto/acréscimo já usada no app. Os métodos de inclusão passam a receber o A/D.
- **APK antigo ou chamada sem A/D:** mantém o comportamento atual.
- **Offline:** o padrão do contrato precisa estar disponível sem internet; a fila envia o A/D confirmado.
- **Cópia de materiais entre ativos:** mantém o A/D da origem.

## Verificação

Testes do valor sugerido por categoria, do total com A/D editado e do lançamento offline; `tsc`, testes e ESLint sem erros.

## A critério de quem implementa

Nomes das colunas e a forma de levar o contrato até a tela de lançamento.
