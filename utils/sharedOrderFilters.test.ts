import { filtersKey } from './sharedOrderFilters';

it('campos vazios e ordem das chaves não contam como mudança', () => {
    expect(filtersKey({ contractId: ['1'], unitId: [], period: '', orderTypeId: ['2'] }))
        .toBe(filtersKey({ orderTypeId: ['2'], contractId: ['1'] }));
});

it('valor diferente conta como mudança', () => {
    expect(filtersKey({ contractId: ['1'] })).not.toBe(filtersKey({ contractId: ['1', '2'] }));
});
