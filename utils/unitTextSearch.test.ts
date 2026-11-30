import { filterUnitsByText } from './unitTextSearch';

const units = [
    { id: '1', descriptionFull: 'EBAP 11B - Bombeamento', code: 'EB11B', clientName: 'DMAE Pluvial' },
    { id: '2', description_full: 'ETA São João', code: 'ETA01', client_name: 'DMAE Água' },
];
const ids = (term: string) => filterUnitsByText(units, term).map(u => u.id);

describe('filterUnitsByText', () => {
    it('vazio devolve tudo', () => expect(ids('  ')).toEqual(['1', '2']));
    it('ignora acento e maiúsculas, nos dois formatos de campo', () => expect(ids('sao joao')).toEqual(['2']));
    it('todos os termos, em qualquer ordem', () => expect(ids('11b ebap')).toEqual(['1']));
    it('acha pelo código', () => expect(ids('eta01')).toEqual(['2']));
    it('acha pelo cliente', () => expect(ids('pluvial')).toEqual(['1']));
    it('sem correspondência', () => expect(ids('xyz')).toEqual([]));
});
