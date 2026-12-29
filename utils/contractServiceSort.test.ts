import { sortContractServicesByCode } from './contractServiceSort';

const s = (serviceCode?: string) => ({ serviceCode }) as any;

it('ordena pelo código com números por valor e deixa sem código no fim', () => {
    const list = [s(undefined), s('1.1.10.'), s('1.2.1.'), s('1.1.2.')];
    expect(sortContractServicesByCode(list).map(x => x.serviceCode)).toEqual(['1.1.2.', '1.1.10.', '1.2.1.', undefined]);
    expect(list[1].serviceCode).toBe('1.1.10.');
});
