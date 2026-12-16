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
): any[] => lines.map(line => {
    if (line.cost_type !== 'odometer' && line.cost_type !== 'rate') return line;
    const cost = costByVehicleMonth[`${line.vehicle_id}|${monthByLine[String(line.id)]}`];
    if (cost == null) return line;
    return { ...line, value_unit: cost, value_total: Number(line.amount || 0) * cost };
});
