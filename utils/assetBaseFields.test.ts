import { baseFieldsFromAttributes } from './assetBaseFields';

const attr = (fieldKey: string, over = {}) => ({ id: fieldKey, fieldKey, label: fieldKey, dataType: 'text', ...over }) as never;
const attributes = [
    attr('brand', { dataType: 'select', selectOptionsGroupId: '4' }),
    attr('model', { dataType: 'select', selectOptions: [{ value: '1', label: 'XFP305' }] }),
    attr('serial'),
    attr('power'),
];

describe('baseFieldsFromAttributes', () => {
    it('grava o nome da opção, não o id', () => {
        expect(baseFieldsFromAttributes(attributes, { brand: '7', model: '1', serial: 'S-9', power: '10' }, { 4: [{ value: '7', label: 'DMAE' }] }))
            .toEqual({ brand: 'DMAE', model: 'XFP305', serial: 'S-9' });
    });

    it('vazio, opção não carregada ou tipo sem o atributo mantém a coluna atual', () => {
        expect(baseFieldsFromAttributes(attributes, { brand: '7', serial: '' }, {})).toEqual({});
        expect(baseFieldsFromAttributes([], { brand: 'X' }, {})).toEqual({});
    });
});
