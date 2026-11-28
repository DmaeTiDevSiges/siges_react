import { subPositionMovementUpdate, subPositionOptions } from './assetSubPosition';

const list = [
    { id: '2', code: 'SUC', description: 'Sucção', isAvailable: true },
    { id: '1', code: 'REC', description: 'Recalque', isAvailable: true },
    { id: '3', code: 'OLD', description: 'Antiga', isAvailable: false },
];

describe('subPositionOptions', () => {
    it('Nenhuma + ativas por código', () => {
        expect(subPositionOptions(list)).toEqual([
            { value: '', label: 'Nenhuma' },
            { value: '1', label: 'REC - Recalque' },
            { value: '2', label: 'SUC - Sucção' },
        ]);
    });

    it('mantém a escolhida inativa', () => {
        expect(subPositionOptions(list, { id: '3' })).toContainEqual({ value: '3', label: 'OLD - Antiga' });
    });

    it('mantém a escolhida que não está na lista (excluída), pelo código', () => {
        expect(subPositionOptions(list, { id: '9', code: 'XYZ' })).toContainEqual({ value: '9', label: 'XYZ' });
    });
});

describe('subPositionMovementUpdate', () => {
    const row = (b: number | null, a: number | null, bt = 10, at: number | null = 10) => ({
        before_tag_sub_position_id: b, after_tag_sub_position_id: a,
        before_unit_asset_tag_id: bt, after_unit_asset_tag_id: at,
    });
    it('SUC → REC grava REC', () => expect(subPositionMovementUpdate(row(1, 2))).toEqual({ tag_sub_position_id: 2 }));
    it('SUC → nenhuma grava nulo', () => expect(subPositionMovementUpdate(row(1, null))).toEqual({ tag_sub_position_id: null }));
    it('iguais no mesmo setor: não toca', () => expect(subPositionMovementUpdate(row(1, 1))).toEqual({}));
    it('relatório antigo (vazios, mesmo setor): não toca', () => expect(subPositionMovementUpdate(row(null, null))).toEqual({}));
    it('mudou o setor: grava o destino, mesmo vazio', () => expect(subPositionMovementUpdate(row(null, null, 10, 11))).toEqual({ tag_sub_position_id: null }));
    it('destino sem setor informado: não conta como mudança', () => expect(subPositionMovementUpdate(row(null, null, 10, null))).toEqual({}));
});
