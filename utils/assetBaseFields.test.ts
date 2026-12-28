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

    it.each(['.', '?', 'S/N', 'N/I', 'SEM SERIE'])('"%s" não apaga o nº de série da coluna', (serial) => {
        expect(baseFieldsFromAttributes(attributes, { serial }, {})).toEqual({});
    });

    it('"(SEM MODELO)" não apaga o modelo da coluna; modelo parecido é gravado', () => {
        const model = (label: string) => baseFieldsFromAttributes([attr('model', { dataType: 'select', selectOptionsGroupId: '4' })], { model: '1' }, { 4: [{ value: '1', label }] });
        expect(model('(SEM MODELO)')).toEqual({});
        expect(model('SEMIPRO 5')).toEqual({ model: 'SEMIPRO 5' });
    });

    it('vazio, opção não carregada ou tipo sem o atributo mantém a coluna atual', () => {
        expect(baseFieldsFromAttributes(attributes, { brand: '7', serial: '' }, {})).toEqual({});
        expect(baseFieldsFromAttributes([], { brand: 'X' }, {})).toEqual({});
    });
});
