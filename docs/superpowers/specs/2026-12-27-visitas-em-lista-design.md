# Visitas em lista (Gestão > Visitas)

Desenho aprovado em 27/12/2026.

**Por quê:** ver mais visitas por tela, com o mesmo visual em linhas das OS's.

## O que muda

- Botão só com ícone, à esquerda da busca, alterna entre cartões e lista. Só em telas com 1280 px ou mais; abaixo disso (celular, tablet, janela estreita) não há botão e valem os cartões.
- Padrão: cartões. A escolha fica no aparelho (`visitsdash_layout`), separada das telas de OS's e SS's. Alternar mantém filtros, busca, ordem, visitas carregadas e custos abertos.
- Colunas: prioridade (barra), avatar da empresa responsável, número/tipo/prioridade, unidade/setor, serviço, situação (visita em destaque; OS, motivo da suspensão e avaliação embaixo), equipe (fotos, conflito e código), período, total e PDF.
- Empresa sem logo: iniciais. Sem empresa: espaço vazio, para não desalinhar.
- No total: mesmas ações do cartão (Enviar, aprovar/rejeitar, estornar). Clicar no valor abre, abaixo da linha, Serviços, Materiais e Transporte.
- Clicar na linha abre a visita; na volta, ela aparece destacada. O carregamento continua ao rolar.

## Chat e avaliação (pedido em 27/12/2026)

Cartão e lista mostram quando a visita tem mensagens no chat (quantidade e se foi encerrado) e quando tem avaliação. Mensagens que ficaram na OS de origem de uma visita transferida não contam, como na aba Chat.

## O que não muda

O restante dos cartões e o banco. Cliente e contrato ficam só no cartão e dentro da visita.

## Alternativas

- **Lista própria para visitas (escolhida):** custos, equipe e aprovação são só de visita.
- Adaptar `OrdersList`: misturaria essas regras numa lista que já atende SS e OS.

## Passos

- [x] `mapVisitRow` leva nome e logo da empresa.
- [x] `visitCostsAction` reúne a regra das ações do total, usada pelo cartão e pela lista.
- [x] `VisitsList` com testes.
- [x] `useVisitsLayout` e botão no `VisitsListHeader`, com testes.
- [x] Ligação na tela `OrdersVisitsDashboardAdmin`.
