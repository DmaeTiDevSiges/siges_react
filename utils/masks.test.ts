import { isValidCpfCnpj, maskCpfCnpj, maskPhone } from './masks';

describe('maskCpfCnpj', () => {
    it.each([
        ['qwweee', ''], ['529', '529'], ['5299', '529.9'], ['52998224725', '529.982.247-25'],
        ['112223330001', '11.222.333/0001'], ['11222333000181', '11.222.333/0001-81'], ['11222333000181999', '11.222.333/0001-81'],
    ])('%s → "%s"', (entrada, saida) => expect(maskCpfCnpj(entrada)).toBe(saida));
});

describe('isValidCpfCnpj', () => {
    it.each(['529.982.247-25', '11.222.333/0001-81', '12345678000195'])('aceita %s', v => expect(isValidCpfCnpj(v)).toBe(true));
    it.each(['', '123', '529.982.247-24', '11.222.333/0001-80', '111.111.111-11', '00.000.000/0000-00'])('recusa "%s"', v => expect(isValidCpfCnpj(v)).toBe(false));
});

describe('maskPhone', () => {
    it.each([
        ['abc', ''], ['5', '(5'], ['51', '(51'], ['513333', '(51) 3333'], ['5133334444', '(51) 3333-4444'],
        ['51999990000', '(51) 99999-0000'], ['5199999000012', '(51) 99999-0000'],
    ])('%s → "%s"', (entrada, saida) => expect(maskPhone(entrada)).toBe(saida));
});
