const upsert = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: () => ({ upsert }) } }));

import { assetAttributesService, attributesToCopy } from './assetAttributesService';
import type { TypeAttributeConfig } from '../../types';

const config = (attributeId: string, orderIndex: number, extra: Partial<TypeAttributeConfig> = {}) =>
    ({ id: `j${attributeId}`, attributeId, orderIndex, isRequired: false, colSpan: 12, ...extra }) as TypeAttributeConfig;

const source = [config('10', 1), config('30', 3, { isRequired: true, colSpan: 4 }), config('20', 2)];
const target = [config('10', 7)];

describe('copiar atributos entre tipos', () => {
    beforeEach(() => {
        upsert.mockReset().mockResolvedValue({ error: null });
        jest.spyOn(assetAttributesService, 'getTypeAttributeConfigs')
            .mockImplementation(async (typeId: string) => (typeId === '1' ? source : target));
    });
    afterEach(() => jest.restoreAllMocks());

    it('attributesToCopy devolve só os que faltam, na ordem da origem', () => {
        expect(attributesToCopy(source, target).map(c => c.attributeId)).toEqual(['20', '30']);
    });

    it('ignora atributo excluído no catálogo', () => {
        expect(attributesToCopy([...source, config('40', 4, { isDeleted: true })], target).map(c => c.attributeId))
            .toEqual(['20', '30']);
    });

    it('grava em uma única chamada, no fim da lista, com a configuração da origem', async () => {
        await expect(assetAttributesService.copyTypeAttributes('1', '2')).resolves.toBe(2);
        expect(upsert).toHaveBeenCalledTimes(1);
        expect(upsert).toHaveBeenCalledWith([
            { asset_type_id: 2, attribute_id: 20, is_required: false, col_span: 12, order_index: 8, is_available: true },
            { asset_type_id: 2, attribute_id: 30, is_required: true, col_span: 4, order_index: 9, is_available: true },
        ], { onConflict: 'asset_type_id,attribute_id' });
    });

    it('sem nada a acrescentar não grava e devolve 0', async () => {
        jest.spyOn(assetAttributesService, 'getTypeAttributeConfigs').mockResolvedValue(target);
        await expect(assetAttributesService.copyTypeAttributes('1', '2')).resolves.toBe(0);
        expect(upsert).not.toHaveBeenCalled();
    });

    it('recusa copiar o tipo para ele mesmo', async () => {
        await expect(assetAttributesService.copyTypeAttributes('2', '2')).resolves.toBe(0);
        expect(upsert).not.toHaveBeenCalled();
    });

    it('propaga o erro do banco', async () => {
        upsert.mockResolvedValue({ error: new Error('falhou') });
        await expect(assetAttributesService.copyTypeAttributes('1', '2')).rejects.toThrow('falhou');
    });
});
