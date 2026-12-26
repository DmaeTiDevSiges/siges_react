# Histórico diário das disponibilidades

Data: 26/12/2026. Status: desenho aprovado na conversa; um ajuste técnico a confirmar (ver "Abordagens").

## Por que
O painel de Disponibilidade só mostra a situação de agora. O usuário quer ver como setores,
unidades e ativos se comportaram dia a dia.

## Objetivos
- Botão **Histórico** no painel, abrindo uma tela com mês, setor e filtro de unidade.
- Média do mês, melhor dia, pior dia, gráfico de linha do % por dia e tabela unidade × dia com média.
- Toque em um dia: ativos indisponíveis, desde quando e motivo.
- PDF e Excel do mês.
- Acesso de quem já vê o painel (`dashboard_units_assets_tags`), respeitando a visibilidade de clientes.

## Fora do escopo
Cálculo por horas disponíveis; edição do passado; uso sem internet; nova permissão.

## Regras
- **Valor do dia:** situação às 23:59:59 (São Paulo). Hoje usa o momento atual e aparece como "parcial". Dias futuros não aparecem.
- **Dia sem informe:** repete a última situação conhecida, com marca visual. "Sem dados" só antes do primeiro informe.
- **% da unidade:** soma dos pesos dos ativos disponíveis, limitada a 0–100 (conta do painel). Se algum ativo
  ainda não tinha informe naquele dia, a conta é proporcional aos que tinham: `disponível × total ÷ conhecido`.
- **% do setor:** média simples do % das unidades com dados.
- **Melhor e pior dia:** maior e menor % do setor no mês; empate fica com o primeiro.
- **Média do mês:** média dos dias com dados, incluindo o dia parcial.
- **Peso:** o vigente naquele dia. Dias anteriores à instalação usam o primeiro peso registrado e aparecem como "estimado".
- **Informe offline atrasado:** corrige os dias afetados.
- Mesmas unidades do painel: ativas (`status_id = 3`), não excluídas, do sistema e dos tipos selecionados.

## Limites conhecidos
- Parada resolvida no mesmo dia não reduz o %.
- O cartão do setor no painel, sem filtro de tipo, calcula por vazão/potência/pressão; o histórico usa os pesos.
  Os dois números podem diferir no mesmo dia. A tela explica a conta em uma linha.
- Informe offline antigo de indisponibilidade não refaz a cascata nos setores filhos (já é assim hoje).
- Unidade que mudou de situação ou sistema aparece conforme o cadastro atual, inclusive no passado.

## Abordagens
1. **Foto diária agendada** (descrita na conversa): grava uma linha por ativo por dia. Leitura simples, mas um dia em que
   o agendamento falhar fica sem foto, e informe atrasado exige regravar os dias.
2. **Calcular pelos informes e guardar cada mudança de peso** (escolhida como ajuste técnico): os informes já são o histórico;
   só o peso se perdia. Mesmo resultado na tela, sem agendamento, e o informe atrasado corrige o passado sozinho.
3. **Calcular só no aplicativo:** sem mudança no banco, mas alterar um peso mudaria todo o passado. Descartada.

## Decisões deixadas ao implementador
Detalhes visuais, desde que funcionem nos dois estilos do app e no celular.
