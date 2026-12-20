import { contractFilterOption, contractFilterOptions } from './contractFilterOption';

describe('contractFilterOption', () => {
    it('leva a logo e o nome da empresa contratada', () => {
        expect(contractFilterOption({ id: 7, description: 'Man Ind Agua (DMAE)', logoUrl: 'https://x/logo.png', providerCompanyName: 'DMAE' }))
            .toEqual({ value: '7', label: 'Man Ind Agua (DMAE)', avatar: { src: 'https://x/logo.png', name: 'DMAE' }, group: 'DMAE' });
    });

    it('descarta a imagem genérica e usa o rótulo quando não há empresa', () => {
        expect(contractFilterOption({ id: '8', code: 'C-8', logoUrl: 'https://via.placeholder.com/150', providerCompanyName: 'N/A' }))
            .toEqual({ value: '8', label: 'C-8', avatar: { src: undefined, name: 'C-8' }, group: 'Sem empresa' });
    });

    it('agrupa por empresa em ordem alfabética, sem empresa por último', () => {
        const options = contractFilterOptions([
            { id: 1, description: 'Zeladoria', providerCompanyName: 'Stark' },
            { id: 2, description: 'Avulso', providerCompanyName: 'N/A' },
            { id: 3, description: 'Pluvial', providerCompanyName: 'Água Viva' },
            { id: 4, description: 'Aluguel', providerCompanyName: 'Stark' },
            { id: 5, description: 'Obras', providerCompanyName: 'Bonella' },
        ]);
        expect(options.map(o => o.value)).toEqual(['3', '5', '4', '1', '2']);
    });
});
