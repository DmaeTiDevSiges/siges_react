# Copiar atributos de um tipo de ativo para outro — desenho

Data: 30/11/2026 · Situação: aprovado em 30/11/2026 (abordagem A)

Itens marcados **(proposta)** não foram pedidos explicitamente e podem ser alterados.

## Intenção

Em Ajustes › Dados Técnicos por Tipo, montar os atributos de um tipo a partir de outro, sem
adicionar um por um.

## Objetivos e limites

- Copiar os vínculos de atributos (`cfg_assets_types_attributes`) da origem para o destino.
- Só acrescentar: nada no destino é removido ou sobrescrito.
- Fora: valores preenchidos nos ativos, padrão de nomeação, envio para vários destinos.
- Falha seria: alterar a configuração que o destino já tinha, ou duplicar atributo.

## Abordagens

| Abordagem | Favor | Contra |
|---|---|---|
| **A. Puxar de outro tipo, só acrescentando** | Não apaga nem sobrescreve | Igualar os tipos exige remover excedentes à mão |
| B. A, com opção de substituir | Iguala em um passo | Um erro desfaz a configuração do tipo |
| C. Enviar para vários tipos | Rápido para muitos destinos | Sem conferência por destino |

Escolhida: **A**, pelo menor risco.

## Comportamento

1. Com um tipo selecionado, o botão **Copiar de outro tipo** abre um modal.
2. O modal lista os demais tipos, com busca por código e descrição **(proposta)**.
3. Escolhida a origem, mostra os atributos que serão acrescentados e quantos já existem.
4. **Copiar** fica desabilitado se não houver origem ou nada a acrescentar.
5. Os novos entram no fim da lista, na ordem relativa da origem, com a mesma obrigatoriedade
   e largura (`col_span`).
6. Um atributo já removido do destino volta, com a configuração da origem **(proposta)**.
7. Ao terminar, a lista é recarregada e um aviso informa quantos foram copiados. Em erro,
   nada é gravado (gravação em uma única chamada) e o modal continua aberto.

## Implementação

- Sem migration: um único `upsert` em lote, com conflito em `asset_type_id,attribute_id`.
- Método novo em `services/assets/assetAttributesService.ts`, com proxy no `dataService`.
- Modal novo ao lado de `AssetTypeAttributesScreen.tsx`.
- Testes: serviço (`*.test.ts`: só os que faltam, ordem, configuração) e modal
  (`*.test.tsx`: prévia, botão desabilitado, erro).
- A cargo de quem implementar: nomes de métodos e componentes, e estilo do modal.
