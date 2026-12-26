import type { DailyAvailabilityAsset, DailyAvailabilityDay } from '../types';

/** Um dia de uma unidade ou do setor. */
export interface DailyCell {
    day: string;
    /** 0 a 100, inteiro; null = sem dados. */
    percentage: number | null;
    /** Nenhum informe novo no dia: vale a última situação conhecida. */
    isCarried: boolean;
    isEstimated: boolean;
    /** Hoje, ainda em andamento. */
    isPartial: boolean;
}

export interface DailyUnitRow {
    unitId: string;
    description: string;
    cells: DailyCell[];
    average: number | null;
}

export interface DailySummary {
    days: DailyCell[];
    units: DailyUnitRow[];
    average: number | null;
    /** Maior e menor % do setor no mês; no empate, o primeiro dia. */
    best: { day: string; percentage: number } | null;
    worst: { day: string; percentage: number } | null;
}

const sum = (values: number[]) => values.reduce((acc, v) => acc + v, 0);
const mean = (values: (number | null)[]): number | null => {
    const known = values.filter((v): v is number => v !== null);
    return known.length > 0 ? sum(known) / known.length : null;
};
const round = (value: number | null) => (value === null ? null : Math.round(value));

/** % da unidade no dia: peso dos disponíveis, proporcional aos ativos que já tinham informe. */
const unitPercentage = (infos: DailyAvailabilityDay[]): number | null => {
    const known = infos.filter(d => d.isAvailable !== null);
    if (known.length === 0) return null;
    const knownRate = sum(known.map(d => d.rate));
    if (knownRate <= 0) return 0;
    const available = sum(known.filter(d => d.isAvailable).map(d => d.rate));
    return Math.max(0, Math.min(100, (available * sum(infos.map(d => d.rate)) / knownRate) * 100));
};

/** Percentuais por dia, por unidade e do setor (média das unidades). `today`: "2026-12-26". */
export function buildDailySummary(assets: DailyAvailabilityAsset[], today: string): DailySummary {
    const days = assets[0]?.days.map(d => d.day) ?? [];
    const byUnit = new Map<string, DailyAvailabilityAsset[]>();
    assets.filter(a => a.days.some(d => d.isCountable)).forEach(a => {
        byUnit.set(a.unitId, [...(byUnit.get(a.unitId) ?? []), a]);
    });

    // Valores exatos aqui; o arredondamento fica só na saída.
    const exact = Array.from(byUnit.values()).map(unitAssets => ({
        unitId: unitAssets[0].unitId,
        description: unitAssets[0].unitDescription,
        cells: days.map((day, i): DailyCell => {
            const infos = unitAssets.map(a => a.days[i]).filter(d => d.isCountable);
            const percentage = unitPercentage(infos);
            return {
                day,
                percentage,
                isCarried: percentage !== null && !infos.some(d => d.reportedAt?.slice(0, 10) === day),
                isEstimated: infos.some(d => d.isEstimated),
                isPartial: day === today,
            };
        }),
    })).sort((a, b) => a.description.localeCompare(b.description, 'pt-BR'));

    const sector = days.map((day, i): DailyCell => {
        const known = exact.map(u => u.cells[i]).filter(c => c.percentage !== null);
        return {
            day,
            percentage: mean(known.map(c => c.percentage)),
            isCarried: known.length > 0 && known.every(c => c.isCarried),
            isEstimated: exact.some(u => u.cells[i].isEstimated),
            isPartial: day === today,
        };
    });

    const roundCells = (cells: DailyCell[]) => cells.map(c => ({ ...c, percentage: round(c.percentage) }));
    const roundedDays = roundCells(sector);
    const pickDay = (isBetter: (candidate: number, current: number) => boolean) =>
        roundedDays.reduce<DailySummary['best']>((acc, c) =>
            c.percentage !== null && (!acc || isBetter(c.percentage, acc.percentage)) ? { day: c.day, percentage: c.percentage } : acc, null);

    return {
        days: roundedDays,
        units: exact.map(u => ({ ...u, cells: roundCells(u.cells), average: round(mean(u.cells.map(c => c.percentage))) })),
        average: round(mean(sector.map(c => c.percentage))),
        best: pickDay((candidate, current) => candidate > current),
        worst: pickDay((candidate, current) => candidate < current),
    };
}

/** Ativos parados no fim do dia (os que contam no percentual). */
export function getUnavailableAssets(assets: DailyAvailabilityAsset[], day: string, unitId?: string): { asset: DailyAvailabilityAsset; info: DailyAvailabilityDay }[] {
    return assets
        .filter(asset => !unitId || asset.unitId === unitId)
        .flatMap(asset => {
            const info = asset.days.find(d => d.day === day);
            return info?.isCountable && info.isAvailable === false ? [{ asset, info }] : [];
        });
}
