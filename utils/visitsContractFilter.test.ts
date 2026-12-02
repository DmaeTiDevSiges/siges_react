import { pickSingleContractId } from './visitsContractFilter';

const contracts = [{ id: 4 }, { id: 5 }, { id: 6 }] as any[];

describe('pickSingleContractId', () => {
    it('sem contratos disponíveis devolve null', () => {
        expect(pickSingleContractId(['4'], [])).toBeNull();
    });
    it('mantém o contrato atual quando ainda é válido', () => {
        expect(pickSingleContractId(['5'], contracts)).toBe('5');
    });
    it('filtro antigo com vários contratos colapsa no primeiro válido', () => {
        expect(pickSingleContractId(['9', '6', '5'], contracts)).toBe('6');
    });
    it('sem seleção ou seleção inválida usa o primeiro da lista', () => {
        expect(pickSingleContractId(undefined, contracts)).toBe('4');
        expect(pickSingleContractId(['99'], contracts)).toBe('4');
        expect(pickSingleContractId('', contracts)).toBe('4');
    });
    it('aceita valor escalar', () => {
        expect(pickSingleContractId(5, contracts)).toBe('5');
    });
});
