/**
 * A tabela de Utilização lista as linhas de odômetro do mês AO VIVO, mas a taxa por km vem da
 * competência já apurada (aluguel ÷ km apurados). Se uma linha entrou ou mudou depois da apuração,
 * a soma de km da tabela deixa de bater com os km apurados e os valores por visita passam do total.
 */
export type UtilizationMismatch = { listedKm: number; apportionedKm: number; diffKm: number };

export const getUtilizationMismatch = (
    rows: { kmDiff: number }[],
    apportionedKm: number | null | undefined,
): UtilizationMismatch | null => {
    if (rows.length === 0) return null;
    if (apportionedKm == null || !Number.isFinite(apportionedKm)) return null;
    // O banco apura km como inteiro (bigint): compara inteiros para não avisar por fração.
    const listedKm = Math.round(rows.reduce((sum, r) => sum + r.kmDiff, 0));
    const apportioned = Math.round(apportionedKm);
    const diffKm = listedKm - apportioned;
    return diffKm === 0 ? null : { listedKm, apportionedKm: apportioned, diffKm };
};
