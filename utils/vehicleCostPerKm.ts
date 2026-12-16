/** R$ Custo/Km da competência: Aluguel/Km + Despesas/Km + Fixo/Km (mesma fórmula de Custos Mensais). */
export const vehicleCostPerKm = ({ rentalValue, expensesValue, totalKm, fixedPerKm }: {
    rentalValue: number; expensesValue: number; totalKm: number; fixedPerKm: number;
}): number | null => (totalKm > 0 ? (rentalValue + expensesValue) / totalKm + fixedPerKm : null);

/**
 * Aplica o custo/Km aos lançamentos de Km das visitas.
 * `monthByLine`: id do lançamento -> 'YYYY-MM'; `costByVehicleMonth`: 'veículo|YYYY-MM' -> R$/Km.
 * Sem custo apurado, o lançamento fica como está gravado.
 */
export const applyVehicleCostPerKm = (
    lines: any[],
    monthByLine: Record<string, string>,
    costByVehicleMonth: Record<string, number>
): any[] => {
    const absorbed = new Set<string>();
    const costed = lines.map(line => {
        if (line.cost_type !== 'odometer' && line.cost_type !== 'rate') return line;
        const cost = costByVehicleMonth[`${line.vehicle_id}|${monthByLine[String(line.id)]}`];
        if (cost == null) return line;
        absorbed.add(`${line.ov_id}|${line.vehicle_id}`);
        return { ...line, value_unit: cost, value_total: Number(line.amount || 0) * cost };
    });
    // Rateio antigo gravava aluguel e despesas em linhas próprias: o custo/Km já os inclui
    return costed.filter(line => !(
        (line.cost_type === 'rental' || line.cost_type === 'variable') && absorbed.has(`${line.ov_id}|${line.vehicle_id}`)
    ));
};

/** Transporte de uma visita pelo custo/Km. */
export interface VisitTransportCost {
    /** Total por id do lançamento; lançamento ausente foi absorvido pelo custo/Km. */
    totalByLine: Record<string, number>;
    /** Diferença em relação ao valor gravado na visita. */
    delta: number;
    /** Ativos da visita (o transporte é rateado entre eles). */
    assetsAmount: number;
}

export const summarizeVisitTransport = (
    recorded: any[],
    costed: any[],
    assetsByVisit: Record<string, number>
): Record<string, VisitTransportCost> => {
    const result: Record<string, VisitTransportCost> = {};
    const of = (ovId: any) => (result[String(ovId)] ??= {
        totalByLine: {}, delta: 0, assetsAmount: assetsByVisit[String(ovId)] || 1
    });
    recorded.forEach(l => { of(l.ov_id).delta -= Number(l.value_total || 0); });
    costed.forEach(l => {
        const visit = of(l.ov_id);
        visit.delta += Number(l.value_total || 0);
        visit.totalByLine[String(l.id)] = Number(l.value_total || 0);
    });
    return result;
};

/** Soma a diferença de transporte aos valores da visita (ou do ativo, com `share` = nº de ativos). */
export const withTransportCost = <T extends { vehiclesValue?: number; totalValue?: number }>(
    item: T, cost: VisitTransportCost | undefined, share = 1
): T => (cost && cost.delta !== 0 ? {
    ...item,
    vehiclesValue: Number(item.vehiclesValue || 0) + cost.delta / share,
    totalValue: Number(item.totalValue || 0) + cost.delta / share
} : item);

/** Lançamentos do relatório com o total pelo custo/Km, sem os que ele absorveu. */
export const withTransportLines = <T extends { id: string; valueTotal?: number }>(
    vehicles: T[], cost: VisitTransportCost | undefined
): T[] => (cost
    ? vehicles.filter(v => v.id in cost.totalByLine).map(v => ({ ...v, valueTotal: cost.totalByLine[v.id] }))
    : vehicles);
