import { buildChips, buildFilterFields, countInUse, FILTER_KEYS, fitChips, isFieldInUse, layoutChips, toIds, type FilterFieldsInput, type FilterValues } from './filterFields';

const opt = (id: string, description: string) => ({ id, description });
const input: FilterFieldsInput = {
    filterSelectOptions: {
        contracts: [opt('1', 'Contrato A'), opt('2', 'Contrato B')],
        orderTypes: [opt('10', 'Corretiva'), opt('11', 'Preventiva')],
        systems: [opt('5', 'Água'), opt('6', 'Esgoto')],
        subSystems: [opt('51', 'Bombeamento'), opt('52', 'Reservação')],
        units: [opt('1', 'EBAT 1'), opt('2', 'EBAT 2'), opt('3', 'EBAT 3')],
        teams: [{ id: '7', name: 'Equipe 7' }],
    },
    unitSubTypes: [], assetTagSubOptions: [], orderSubTypes: [opt('100', 'Elétrica'), opt('101', 'Mecânica')],
    responsibleTeamOptions: [
        { value: 'company:1', label: 'Prestadora', isGroup: true },
        { value: '7', label: 'Equipe 7', parentId: 'company:1' },
        { value: '8', label: 'Equipe 8', parentId: 'company:1' },
    ],
};
const chips = (applied: FilterValues, requireContract = true, over: Partial<FilterFieldsInput> = {}) =>
    buildChips(buildFilterFields({ ...input, ...over }, applied), applied, requireContract);
const keys = (values: FilterValues, over: Partial<FilterFieldsInput> = {}) => buildFilterFields({ ...input, ...over }, values).map(f => f.key);

describe('buildChips', () => {
    it('um item mostra o nome; vários, a quantidade', () => {
        expect(chips({ contractId: ['1'], orderTypeId: ['10'] })).toContainEqual({ key: 'orderTypeId', label: 'Tipo OS', value: 'Corretiva', removable: true });
        expect(chips({ contractId: ['1'], unitId: ['1', '2'] })).toContainEqual(expect.objectContaining({ key: 'unitId', value: '2' }));
    });

    it('contrato obrigatório com todos marcados: visível, sem ✕, fora do número', () => {
        const applied = { contractId: ['1', '2'] };
        expect(chips(applied)).toEqual([{ key: 'contractId', label: 'Contrato', value: 'Todos', removable: false }]);
        expect(countInUse(buildFilterFields(input, applied), applied)).toBe(0);
    });

    it('contrato com um marcado conta no número e segue sem ✕', () => {
        const applied = { contractId: ['1'] };
        expect(chips(applied)).toEqual([{ key: 'contractId', label: 'Contrato', value: 'Contrato A', removable: false }]);
        expect(countInUse(buildFilterFields(input, applied), applied)).toBe(1);
    });

    it('contrato obrigatório ainda vazio pede a escolha; opcional vazio não aparece', () => {
        expect(chips({})).toEqual([{ key: 'contractId', label: 'Contrato', value: 'Selecione', removable: false }]);
        expect(chips({}, false)).toEqual([]);
        expect(chips({ contractId: ['1'] }, false)[0].removable).toBe(true);
    });

    it('todos os sistemas marcados = sem etiqueta', () => {
        expect(chips({ contractId: ['1'], systemParentId: ['5', '6'] }).map(c => c.key)).toEqual(['contractId']);
    });

    it('lista com um item só: o item marcado continua à vista (menos em Sistema, que limpa marcando todos)', () => {
        const one = { filterSelectOptions: { ...input.filterSelectOptions, units: [opt('1', 'EBAT 1')], systems: [opt('5', 'Água')] } };
        expect(chips({ unitId: ['1'], systemParentId: ['5'] }, false, one).map(c => c.key)).toEqual(['unitId']);
    });

    it('item desconhecido mostra a quantidade', () => {
        expect(chips({ contractId: ['1'], orderTypeId: ['999'] })[1].value).toBe('1');
    });

    it('opções ainda não carregadas: quantidade, sem erro', () => {
        expect(chips({ contractId: ['1'], unitId: ['3'] }, true, { filterSelectOptions: {} }).map(c => c.value)).toEqual(['1', '1']);
    });

    it('documento mostra o texto', () => {
        expect(chips({ requestedServicesDoc: ' ABC ' }, false, { showDocumentFilter: true })).toEqual([{ key: 'requestedServicesDoc', label: 'Documento', value: 'ABC', removable: true }]);
    });

    it('grupo de empresa não conta como item', () => {
        expect(chips({ responsibleTeamId: ['company:1', '7'] }, false)[0].value).toBe('Equipe 7');
        const all = { responsibleTeamId: ['7', '8'] };
        const field = buildFilterFields(input, all).find(f => f.key === 'responsibleTeamId')!;
        expect(isFieldInUse(field, all)).toBe(false);
    });
});

describe('buildFilterFields', () => {
    it('filho só aparece com o pai preenchido', () => {
        expect(keys({})).not.toEqual(expect.arrayContaining(['systemId']));
        expect(keys({ systemParentId: ['5'], orderTypeId: 10 })).toEqual(expect.arrayContaining(['systemId', 'orderTypeSubId']));
    });

    it('hiddenFilters some; PMP e Documento só quando pedidos', () => {
        expect(keys({}, { hiddenFilters: ['contractId'] })).not.toContain('contractId');
        expect(keys({})).not.toContain('maintenancePlanId');
        expect(keys({})).not.toContain('requestedServicesDoc');
        expect(keys({}, { showMaintenancePlanFilter: true, showDocumentFilter: true })).toEqual(expect.arrayContaining(['maintenancePlanId', 'requestedServicesDoc']));
    });
});

it('FILTER_KEYS tem todos os campos', () => {
    const parents = { systemParentId: ['1'], unitTypeParentId: ['1'], orderTypeId: ['1'], assetTagId: ['1'] };
    expect(keys(parents, { showMaintenancePlanFilter: true, showDocumentFilter: true })).toEqual(FILTER_KEYS);
});

it('toIds aceita lista, valor único e vazio', () => {
    expect(toIds(7)).toEqual(['7']);
    expect(toIds([1, '2'])).toEqual(['1', '2']);
    expect([null, undefined, '', []].map(toIds)).toEqual([[], [], [], []]);
});

it.each([[[100, 100, 100], 320, 3], [[100, 100, 100], 319, 2], [[400], 300, 0], [[], 300, 0]])(
    'fitChips %o em %i → %i', (widths, available, n) => expect(fitChips(widths, available, 44, 10)).toBe(n));

describe('layoutChips', () => {
    const layout = (widths: number[], available: number) => layoutChips(widths, available, 48, 8);
    it('cabendo tudo, mostra tudo e sem "+N"', () => expect(layout([100, 100], 208)).toEqual({ visible: 2, showMore: false }));
    it('celular: a primeira aparece encurtada em vez de sumir', () => {
        expect(layout([250, 100], 172)).toEqual({ visible: 1, showMore: true });
        expect(layout([250], 120)).toEqual({ visible: 1, showMore: false });
    });
    it('pouco espaço: só o "+N"', () => expect(layout([250, 100], 70)).toEqual({ visible: 0, showMore: true }));
    it('sem espaço nem para o "+N": nada (o botão Filtros já traz o número)', () => expect(layout([250, 100], 0)).toEqual({ visible: 0, showMore: false }));
    it('sem medida (testes): mostra tudo', () => expect(layout([0, 0], 0)).toEqual({ visible: 2, showMore: false }));
});
