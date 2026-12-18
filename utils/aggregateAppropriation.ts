/**
 * Resumo consolidado dos painéis: uma linha por código + descrição + valor
 * unitário + A/D, somando quantidade e total. O A/D tem quatro casas.
 * Cada linha guarda em `details` os lançamentos que a compõem.
 */
export const aggregateAppropriation = (items: any[], codeKey: string, descKey: string): any[] => {
    const map = new Map<string, any>();
    items.forEach(item => {
        const code = item[codeKey] || 'N/A';
        const description = item[descKey] || item.description || 'Sem descrição';
        const key = `${code}_${description}_${Number(item.value_unit || 0).toFixed(2)}_${Number(item.discount || 1).toFixed(4)}`;
        const existing = map.get(key);
        if (existing) {
            existing.amount += Number(item.amount || 0);
            existing.value_total += Number(item.value_total || 0);
            existing.details.push(item);
        } else {
            map.set(key, {
                ...item,
                code,
                description,
                amount: Number(item.amount || 0),
                value_total: Number(item.value_total || 0),
                value_unit: Number(item.value_unit || 0),
                discount: Number(item.discount || 1),
                // Linhas de origem (uma por lançamento na visita), para o detalhamento.
                details: [item],
            });
        }
    });
    return Array.from(map.values()).sort((a, b) => (a.description || '').localeCompare(b.description || '', 'pt-BR'));
};
