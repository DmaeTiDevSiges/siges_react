# Faixa de Km disponível no lançamento de veículo da visita

**Objetivo:** aceitar inclusão/alteração de Km quando a faixa início–fim estiver livre para o veículo, mesmo abaixo do último Km registrado.

## Regras
- Conflito: `início < fim_outro` e `fim > início_outro`. Encostar no limite é permitido.
- Só um campo preenchido: o valor não pode cair estritamente dentro de uma faixa ocupada.
- Ocupado: lançamentos do mesmo veículo, de qualquer visita, com início e fim > 0 e fim > início, exceto o próprio registro.
- Mensagem: "Faixa ocupada: A–B (visita X)"; o campo volta ao valor anterior.
- A referência passa a ser o **maior** Km final do veículo (excluindo o próprio registro); o texto sob o Início vira apenas informativo.
- Se o Km inicial estiver mais de 500 km acima dessa referência, pedir confirmação (não bloqueia). Exatamente 500 não pede. Sem referência, não pede.
- Mantidos: fim < início é recusado; percurso alto pede confirmação.
- O trigger só valida quando Km (ou veículo) muda: sobreposições antigas não travam outras edições.

## Abordagens
- **Tela + banco (escolhida):** aviso imediato e garantia no banco (concorrência, sincronização offline).
- Só tela: mais simples, mas permite faixas cruzadas por offline ou lançamentos simultâneos.

## Fora do escopo
Corrigir sobreposições já gravadas.
