/** Máscaras de digitação e validação de documentos brasileiros. */
import { isValidCPF } from './validators';

const digits = (value: string, max: number) => value.replace(/\D/g, '').slice(0, max);

/** Aplica o formato ("0" = dígito) enquanto houver dígitos; separadores só aparecem quando vem o próximo. */
const applyMask = (numbers: string, pattern: string): string => {
    let out = '';
    let i = 0;
    for (const char of pattern) {
        if (i >= numbers.length) break;
        out += char === '0' ? numbers[i++] : char;
    }
    return out;
};

/** Até 11 dígitos é CPF; acima, CNPJ. Letras são descartadas. */
export const maskCpfCnpj = (value: string): string => {
    const n = digits(value, 14);
    return applyMask(n, n.length <= 11 ? '000.000.000-00' : '00.000.000/0000-00');
};

const isValidCNPJ = (n: string): boolean => {
    if (n.length !== 14 || /^(\d)\1+$/.test(n)) return false;
    const checkDigit = (length: number) => {
        let weight = length - 7;
        let sum = 0;
        for (let i = 0; i < length; i++) {
            sum += Number(n[i]) * weight--;
            if (weight < 2) weight = 9;
        }
        return sum % 11 < 2 ? 0 : 11 - (sum % 11);
    };
    return checkDigit(12) === Number(n[12]) && checkDigit(13) === Number(n[13]);
};

export const isValidCpfCnpj = (value: string): boolean => {
    const n = value.replace(/\D/g, '');
    return n.length === 11 ? isValidCPF(n) : isValidCNPJ(n);
};

/** Telefone fixo "(51) 3333-4444" ou celular "(51) 99999-0000". */
export const maskPhone = (value: string): string => {
    const n = digits(value, 11);
    return applyMask(n, n.length <= 10 ? '(00) 0000-0000' : '(00) 00000-0000');
};
