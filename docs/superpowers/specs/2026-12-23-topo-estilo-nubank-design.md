# Topo do app no estilo Nubank: design

Data: 23/12/2026 · Base: [PLANO_DESIGN_ESTILO_NUBANK.md](../../PLANO_DESIGN_ESTILO_NUBANK.md) (etapa F2)

## Por quê

O topo atual incomoda em três pontos: achar as telas de Gestão, a aparência geral e o uso no celular.
Título, até 13 abas roláveis, foto, notificações e sinal de conexão dividem a mesma linha.
A referência escolhida pelo usuário é o topo do app do Nubank.

## Objetivos

- Início e Gestão com bloco na cor do SIGES; telas internas com topo claro e simples.
- Telas de Gestão em atalhos redondos, sem rolagem lateral.
- Topo que encolhe ao rolar, para sobrar espaço para o conteúdo.

## Fora do escopo

- Menu lateral, barra inferior, busca geral e conteúdo das telas.
- Banco, permissões e atalhos personalizados por usuário.
- Copiar o roxo ou usar a Graphik, fonte comercial do Nubank.

## Abordagens consideradas

| Abordagem | Troca | Decisão |
|---|---|---|
| Abas em grupos | Um clique a mais para trocar de grupo | Recusada |
| Abas fixadas + "Mais" | Mantém a linguagem de abas | Recusada |
| Bloco colorido + atalhos redondos | Ocupa mais altura; compensado ao encolher | **Escolhida pelo usuário** |

## Como fica

### 1. Início
Mantém o bloco existente: olho, sino, foto (à direita), saudação e situação. Muda só o que vale para todos (item 5).

### 2. Gestão (as telas que hoje mostram as abas)
- Bloco colorido em uma linha, com sino e foto à direita (sem olho, que só age no Início), e, à esquerda, um
  menu "⋯" seguido de "Gestão" e do nome da tela atual. Tocar nele abre a folha com todas as telas.
- Abaixo, em fundo claro, atalhos redondos com ícone e nome; o atual fica preenchido na cor da marca.
- Ordem: OS's, Visitas, Programação, Orçamentos, SS's, Cronograma, Calendário, Unidades, Materiais,
  Transportes, Ociosidade, Contratos, Avaliações.
- Cada pessoa vê só o que sua permissão permite, com as mesmas regras de hoje.
- Celular: 5 atalhos (4 abaixo de 352 px). Computador: os que couberem. Não há atalho "Mais".
- A folha do menu mostra todas as telas permitidas:
  - Atendimento: OS's, Visitas, Programação, SS's, Cronograma, Calendário
  - Recursos: Unidades, Materiais, Transportes, Ociosidade
  - Contratos: Orçamentos, Contratos, Avaliações
- Se a tela atual não estiver entre os atalhos visíveis, ela ocupa o último lugar.

### 3. Telas internas
Fundo claro: voltar (quando existe hoje) e sino na primeira linha; título grande embaixo.
Nas telas principais sem voltar (Unidades, Ativos, Ajustes...), a foto fica à direita, depois do sino.
Ajustes continua sem foto e sem sino, como hoje. Ações e avisos próprios de cada tela são preservados.

### 4. Ao rolar
- O topo vira uma linha: voltar ou foto, título menor e sino. Em Gestão, o título passa a ser o nome
  da tela atual, ainda com o "⋯" que abre a folha.
- Volta ao tamanho normal quando o conteúdo retorna ao início.
- Nos painéis a rolagem acontece dentro da própria tela, então o topo precisa reagir a ela também.
  Rolagens laterais e de listas pequenas não contam. Encolher e abrir usam limites diferentes, para não tremer.
- A animação é desligada para quem pede movimento reduzido no aparelho.

### 5. Em todas
- Sino sempre visível; número só quando há avisos (99+ no máximo).
- O sinal de qualidade aparece só com problema: sem conexão ou menos de 3 barras (nota abaixo de 67).
  A faixa de conexão/fila do modo offline não muda.
- A versão sai do topo e vai para o fim do Perfil.
- Nomes acessíveis nos botões, toque mínimo de 44 px, textos a partir de 12 px, modo escuro e enfeites
  de fim de ano preservados.
- A barra de status do Android acompanha a cor do topo também em Gestão.

### 6. Fontes (pedido do usuário em 23/12/2026)
- O Nubank usa a Graphik, fonte comercial que exige licença. Usaremos a **Figtree**, gratuita e de traço
  parecido, guardada no próprio app para funcionar sem internet.
- Vale para todo o app no visual novo, para não misturar duas fontes entre o topo e o conteúdo.
- Títulos em peso 600, no lugar de 700; textos em 400 e rótulos em 500. Tamanhos não mudam.
- Textos em caixa alta ou peso extra dentro das telas antigas só mudam de fonte; o restante é ajustado
  quando cada tela for migrada (F4). PDFs e mapas continuam com a fonte atual.
- Substitui a decisão D2 (manter Inter) do plano de redesign. O visual atual continua com Inter.

## Liberação

O estilo é uma escolha no próprio Perfil, visível só para admin super (pedido do usuário em 23/12/2026):
**Estilo do app: Atual | Novo**. Substitui o botão "Visual novo (beta)" e usa a mesma preferência já salva.
O padrão é "Atual". Nele, topo e fonte ficam exatamente iguais aos de hoje, inclusive a versão no topo.
A troca é imediata e fica salva no aparelho. Os demais usuários não veem a opção e seguem no estilo atual.

## A cargo de quem constrói

- Uma única lista de telas de Gestão (nome, ícone, grupo, permissão, destino) alimenta atalhos e folha.
  As abas atuais não são reescritas; testes garantem que as duas versões mostram as mesmas telas por permissão.
- Escolha dos ícones, medidas exatas e altura do bloco no computador (mais baixo que no celular).

## Como validar

- Testes: permissões, destino de cada atalho, tela atual fora dos visíveis, folha "Mais", sino com e sem
  avisos, sinal de conexão, encolher/abrir e visual atual inalterado com a chave desligada.
- Conferência visual do usuário no computador e no celular, nos modos claro e escuro.
