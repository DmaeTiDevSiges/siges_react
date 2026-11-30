# Copiar atributos entre tipos de ativo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Em Dados Técnicos por Tipo, acrescentar ao tipo selecionado os atributos que faltam, copiados de outro tipo.

**Architecture:** Uma função pura decide o que falta (usada na prévia e na gravação). O serviço relê origem e destino e grava com um único `upsert`. Um modal novo escolhe a origem e a tela recarrega a lista.

**Tech Stack:** React 19, TypeScript, Supabase, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-copiar-atributos-tipo-ativo-design.md`

## Global Constraints

- Só acrescentar: nada no destino é removido ou sobrescrito.
- Sem migration; gravação em uma única chamada, conflito em `asset_type_id,attribute_id`.
- Não copiar valores dos ativos nem o padrão de nomeação.
- Textos em pt-BR; imports relativos no app; `dataService` só com proxy (`docs/agents/arquitetura-servicos.md`).
- Commits só quando o usuário pedir (os passos de commit esperam esse pedido).

## Review Focus

- Destino mudou depois da prévia (outra pessoa adicionou um atributo): não sobrescrever → o serviço relê o destino (Task 1).
- `order_index` do destino com buracos: novos continuam depois do maior, não do total (Task 1).
- Troca rápida de origem: resposta atrasada da origem anterior não pode aparecer na prévia (Task 2).
- Clique duplo em "Copiar": uma única gravação (Task 2).
- Falha ao ler os atributos da origem: avisa e mantém "Copiar" desabilitado (Task 2).

---

### Task 1: Regra e serviço de cópia

**Files:**
- Modify: `services/assets/assetAttributesService.ts`
- Modify: `services/dataService.ts` (junto aos proxies de `assetAttributesService`)
- Test: `services/assets/assetAttributesService.copy.test.ts`

**Interfaces:**
- Produces, em `assetAttributesService.ts`:
  - `export const attributesToCopy = (source: TypeAttributeConfig[], target: TypeAttributeConfig[]): TypeAttributeConfig[]`
  - `copyTypeAttributes(sourceTypeId: string, targetTypeId: string): Promise<number>` (quantos foram copiados)
  - `dataService.copyTypeAttributes` com a mesma assinatura.

- [ ] **Step 1: Escrever os testes** (mock de `../core/supabase`; `getTypeAttributeConfigs` espionado com `jest.spyOn`, devolvendo origem ou destino pelo id)

Dados: origem tipo `'1'` com atributos `'10'` (ordem 1), `'30'` (ordem 3, obrigatório, colSpan 4), `'20'` (ordem 2, colSpan 12), entregues fora de ordem; destino tipo `'2'` com atributo `'10'`, `orderIndex: 7`.

```ts
it('attributesToCopy devolve só os que faltam, na ordem da origem', () => {
    expect(attributesToCopy(source, target).map(c => c.attributeId)).toEqual(['20', '30']);
});

it('grava em uma única chamada, no fim da lista, com a configuração da origem', async () => {
    await expect(assetAttributesService.copyTypeAttributes('1', '2')).resolves.toBe(2);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith([
        { asset_type_id: 2, attribute_id: 20, is_required: false, col_span: 12, order_index: 8, is_available: true },
        { asset_type_id: 2, attribute_id: 30, is_required: true, col_span: 4, order_index: 9, is_available: true },
    ], { onConflict: 'asset_type_id,attribute_id' });
});

it('sem nada a acrescentar não grava e devolve 0', async () => { /* origem = destino em atributos: resolves 0; upsert não chamado */ });
it('recusa copiar o tipo para ele mesmo', async () => { /* ('2','2') resolves 0; upsert não chamado */ });
it('propaga o erro do banco', async () => { /* upsert resolve { error: new Error('falhou') }: rejects 'falhou' */ });
```

- [ ] **Step 2:** `npx jest --config jest.config.cjs assetAttributesService.copy` → FAIL (função inexistente).
- [ ] **Step 3: Implementar** as duas funções e o proxy. `copyTypeAttributes` lê os dois tipos na hora (`this.getTypeAttributeConfigs`); atributo removido do destino não vem na leitura, logo o `upsert` o reativa com a configuração da origem.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** (se pedido): `feat(ativos): serviço para copiar atributos entre tipos`

### Task 2: Modal e botão na tela

**Files:**
- Create: `views/Settings/Assets/AssetTypeAttributes/CopyAttributesModal.tsx`
- Create: `views/Settings/Assets/AssetTypeAttributes/CopyAttributesModal.test.tsx`
- Modify: `views/Settings/Assets/AssetTypeAttributes/AssetTypeAttributesScreen.tsx`

**Interfaces:**
- Consumes: `attributesToCopy`, `dataService.copyTypeAttributes`, `dataService.getTypeAttributeConfigs`.
- Produces:

```ts
interface CopyAttributesModalProps {
    isOpen: boolean;
    onClose: () => void;
    targetType: AssetType;
    types: AssetType[];               // o modal exclui o próprio destino
    targetConfigs: TypeAttributeConfig[];
    onCopied: () => void;             // a tela recarrega a lista
}
export const CopyAttributesModal: React.FC<CopyAttributesModalProps>
```

Textos: título `Copiar de outro tipo`; busca `Buscar tipo...`; prévia `{n} a acrescentar · {m} já existem` seguida dos rótulos a acrescentar; botão `Copiar`; sucesso `{n} atributo(s) copiado(s)`; erros `Erro ao carregar atributos da origem` e `Erro ao copiar atributos` (toast `sonner`).

- [ ] **Step 1: Escrever os testes** (mock de `dataService` e `sonner`; destino `'2'` com atributo `'10'`)

Casos, cada um um `it`:
- lista os outros tipos, não o destino; a busca filtra por código e por descrição;
- "Copiar" desabilitado sem origem;
- ao escolher a origem mostra `1 a acrescentar · 1 já existem` e o rótulo novo; "Copiar" habilita;
- origem sem nada novo: `0 a acrescentar · 1 já existem`, "Copiar" desabilitado;
- copiar com sucesso: `copyTypeAttributes('1', '2')`, depois `onCopied` e `onClose`;
- erro ao copiar: toast `Erro ao copiar atributos`, `onClose` não chamado;
- erro ao ler a origem: toast `Erro ao carregar atributos da origem`, "Copiar" desabilitado;
- dois cliques seguidos em "Copiar" com a promessa pendente: uma única chamada;
- escolher A e depois B, resolvendo A por último: a prévia continua a de B.

- [ ] **Step 2:** `npx jest --config jest.config.cjs CopyAttributesModal` → FAIL.
- [ ] **Step 3: Implementar o modal** com `Modal` (`onConfirm`/`confirmLabel` se permitir desabilitar; senão `Button` no corpo), `SearchInput`, `Loading` e `useQuery` (chave `['asset-types', 'attributes', sourceId]`, o que resolve a resposta atrasada; `gcTime: 0`, `retry: false`). Estado zerado a cada abertura.
- [ ] **Step 4: Ligar na tela:** botão secundário `Copiar de outro tipo` (ícone `content_copy`) ao lado de `Adicionar Atributo`, desabilitado enquanto `loadingConfigs`; `onCopied` chama `loadConfigs(selectedType.id)`.
- [ ] **Step 5:** `npx jest --config jest.config.cjs CopyAttributesModal` → PASS.
- [ ] **Step 6:** `npx tsc --noEmit && npm test && npm run lint:eslint` → sem erros.
- [ ] **Step 7: Commit** (se pedido): `feat(ativos): copiar atributos de outro tipo`
