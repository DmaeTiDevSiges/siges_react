import type { Supplier } from '../../../../types';

const plain = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

/**
 * Cada palavra precisa aparecer (em qualquer ordem) no nome, documento, contato,
 * telefone ou e-mail, sem diferenciar acentos. CNPJ/CPF aceita pontuação.
 */
export const filterSuppliers = (suppliers: Supplier[], term: string): Supplier[] => {
    const words = plain(term).split(/\s+/).filter(Boolean);
    if (words.length === 0) return suppliers;
    return suppliers.filter(s => {
        const text = plain([s.name, s.document, s.contactName, s.phone, s.email].filter(Boolean).join(' '));
        return words.every(w => text.includes(/^[\d./-]+$/.test(w) ? w.replace(/\D/g, '') : w));
    });
};
