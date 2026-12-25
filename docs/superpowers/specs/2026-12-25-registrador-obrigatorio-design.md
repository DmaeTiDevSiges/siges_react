# Registrador obrigatório no relatório do ativo, conforme a posição

Data: 25/12/2026. Status: aprovado e implementado.

> **Mudança em 25/12/2026, antes de publicar:** a marcação saiu do cadastro geral
> de Posições e foi para o **Setor / Posição de cada unidade** (Editar Setor),
> porque a mesma posição pode ter horímetro em uma unidade e não ter em outra.
> Onde este texto fala em "posição", leia o Setor / Posição da unidade.

## Por que
A leitura do registrador é esquecida ou pulada: hoje o técnico liga e desliga
"Ativo tem registrador" livremente e nada é cobrado ao reportar.

## Objetivos
- O **Setor / Posição da unidade** diz se a leitura do registrador é obrigatória.
- O relatório cobra a leitura ao reportar, revisar e aprovar.
- Quem não consegue informar destrava com um **motivo**, e o indicador de
  progresso deixa de contar o registrador.

## Fora do escopo
- Marcação geral por Setor ou por Posição, valendo para todas as unidades.
- Cobrança feita pelo banco (as demais regras do relatório também são só do app).
- Motivo no PDF da visita. Ele aparece no relatório, para quem revisa e aprova.
- Relatórios já aprovados.

## Regras
- **Editar Setor / Incluir Setor da unidade:** chave "Registrador Operação",
  desligada por padrão, na mesma linha da "Unidade Operação". Nada muda até alguém marcar.
  Com a chave ligada, a unidade de operação (km, h, m³) é obrigatória no setor.
- **Qual posição vale:** a de origem (antes), mesmo com movimentação. Ativo sem
  posição: leitura opcional.
- **Posição opcional:** o relatório fica exatamente como hoje.
- **Posição obrigatória:**
  - a chave aparece ligada, com o asterisco vermelho de obrigatório;
  - Antes e Depois precisam ser números válidos;
  - **Depois igual ao Antes** quando não há movimentação ou quando só mudou a
    situação. O campo Depois fica travado e acompanha o Antes;
  - **Depois diferente do Antes** quando o ativo mudou de cliente, unidade,
    setor/posição, localização ou local. Os dois campos são digitados;
  - o indicador de progresso ganha o item "Registrador".
- **Destravar:** desligar a chave abre uma janela com motivo obrigatório. Com o
  motivo gravado, a leitura não é cobrada, o item sai do progresso e o motivo
  aparece na seção. Ligar de novo apaga o motivo e volta a cobrar.
- **Relatório desligado sem motivo** (antigo ou criado sem internet), em posição
  obrigatória: conta como não informado e é cobrado.
- **Relatório já reportado e ainda não aprovado:** é cobrado na revisão/aprovação.
- **Copiar de outro ativo / trocar ativo:** o motivo não é levado; precisa ser
  informado de novo.
- **Offline:** mesma cobrança. Ativo incluído sem internet usa a informação do
  pacote de campo; pacote baixado antes da marcação só cobra depois de atualizado.

## Abordagens
1. **Coluna no setor da unidade (`cfg_units_assets_tags`), exposta nas views do relatório e do ativo** (escolhida).
   O relatório já chega sabendo se é obrigatório, e o offline funciona com o que
   já é baixado. Exige recriar duas views, só com colunas no final.
2. Guardar a obrigatoriedade em cada relatório ao incluir o ativo. Descartada:
   marcar a posição não valeria para relatórios em andamento.
3. O relatório buscar o cadastro da posição ao abrir. Descartada: mais uma
   consulta e mais um dado para guardar offline.

## Decisões minhas, para conferir
- A regra de igual/diferente só é cobrada em posição obrigatória.
- Mudança só de prioridade conta como "sem movimentação" (Depois igual).
- Se o ativo foi movimentado e a leitura é mesmo igual, o caminho é destravar
  com o motivo.
- "Depois menor que Antes" continua só como aviso.
- Preencher "Unidade Operação" não torna a leitura obrigatória sozinho.

## Publicação
As migrations `20261284` e `20261285` vão antes do app. Depois delas, reiniciar o
serviço `rest` do Supabase.
