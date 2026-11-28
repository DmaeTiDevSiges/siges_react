import { subPositionOptions } from './assetSubPosition';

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
