import type { LaunchOrigin } from '../types';

export interface OriginGroup {
    supplierName: string;
    lines: { invoiceNumber: string; unitPrice: number; quantity: number }[];
}

/**
 * A baixa pode gerar várias parcelas da mesma nota (cada aumento de quantidade
 * cria uma). Na tela: um grupo por fornecedor e uma linha por nota + preço,
 * somando só a quantidade.
 */
export const groupOrigins = (origins: LaunchOrigin[]): OriginGroup[] => {
    const groups: OriginGroup[] = [];
    for (const o of origins) {
        let group = groups.find(g => g.supplierName === o.supplierName);
        if (!group) groups.push(group = { supplierName: o.supplierName, lines: [] });
        const line = group.lines.find(l => l.invoiceNumber === o.invoiceNumber && l.unitPrice === o.unitPrice);
        // Arredonda para a soma de frações não virar 0,30000000000000004.
        if (line) line.quantity = Math.round((line.quantity + o.quantity) * 10000) / 10000;
        else group.lines.push({ invoiceNumber: o.invoiceNumber, unitPrice: o.unitPrice, quantity: o.quantity });
    }
    return groups;
};

export const invoiceTitle = (invoiceNumber: string): string => (invoiceNumber === 'Saldo inicial' ? invoiceNumber : `NF ${invoiceNumber}`);
