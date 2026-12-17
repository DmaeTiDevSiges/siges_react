import type { LaunchOrigin } from '../types';

export interface OriginGroup {
    supplierName: string;
    lines: { invoiceId?: string; invoiceNumber: string; unitPrice: number; quantity: number }[];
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
        const line = group.lines.find(l => l.invoiceId === o.invoiceId && l.invoiceNumber === o.invoiceNumber && l.unitPrice === o.unitPrice);
        // Arredonda para a soma de frações não virar 0,30000000000000004.
        if (line) line.quantity = Math.round((line.quantity + o.quantity) * 10000) / 10000;
        else group.lines.push({ invoiceId: o.invoiceId, invoiceNumber: o.invoiceNumber, unitPrice: o.unitPrice, quantity: o.quantity });
    }
    return groups;
};

export const invoiceTitle = (invoiceNumber: string): string => (invoiceNumber === 'Saldo inicial' || invoiceNumber === 'Ajuste' ? invoiceNumber : `NF ${invoiceNumber}`);

/**
 * Relatório de visita: acrescenta a cada material as linhas "Fornecedor · NF".
 * A origem é complemento — sem acesso às notas ou sem internet, o relatório sai
 * sem ela.
 */
export const attachOriginLines = async <T extends { id?: string }>(
    materials: T[],
    load: (ids: string[]) => Promise<LaunchOrigin[]>,
): Promise<(T & { originLines: string[] })[]> => {
    let origins: LaunchOrigin[] = [];
    try {
        origins = (await load(materials.map(m => String(m.id)))) || [];
    } catch (error) {
        console.warn('Relatório sem a origem dos materiais:', error);
    }
    return materials.map(m => {
        const groups = groupOrigins(origins.filter(o => o.ovamId === String(m.id)));
        const several = groups.reduce((count, g) => count + g.lines.length, 0) > 1;
        const originLines = groups.flatMap(g => g.lines.map(l => [
            g.supplierName, invoiceTitle(l.invoiceNumber), several && `qtde ${l.quantity.toLocaleString('pt-BR')}`,
        ].filter(Boolean).join(' · ')));
        return { ...m, originLines };
    });
};
