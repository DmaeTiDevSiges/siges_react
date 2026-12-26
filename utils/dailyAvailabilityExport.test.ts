import { buildDailyExcelRows } from './dailyAvailabilityExport';
import type { DailyCell, DailySummary } from './dailyAvailability';

const cells = (count: number, percentage: number | null): DailyCell[] => Array.from({ length: count }, (_, i) => ({
    day: `2026-12-${String(i + 1).padStart(2, '0')}`, percentage, isCarried: false, isEstimated: false, isPartial: false,
}));
const summary = (count: number): DailySummary => ({
    days: cells(count, 75), average: 75, best: { day: '2026-12-01', percentage: 75 }, worst: { day: '2026-12-01', percentage: 75 },
    units: [
        { unitId: '1', description: 'EBAB Norte', cells: cells(count, 50), average: 50 },
        { unitId: '2', description: 'EBAT Sul', cells: cells(count, null), average: null },
    ],
});

describe('buildDailyExcelRows', () => {
    it('mantém os dias em ordem, entre a unidade e a média', () => {
        const days = Array.from({ length: 31 }, (_, i) => `${String(i + 1).padStart(2, '0')}/12`);
        expect(Object.keys(buildDailyExcelRows(summary(31))[0])).toEqual(['Unidade', ...days, 'Média']);
    });
    it('usa números, deixa vazio o dia sem dados e termina com o setor', () => {
        expect(buildDailyExcelRows(summary(1))).toEqual([
            { Unidade: 'EBAB Norte', '01/12': 50, 'Média': 50 },
            { Unidade: 'EBAT Sul', '01/12': '', 'Média': '' },
            { Unidade: 'Unidades', '01/12': 75, 'Média': 75 },
        ]);
    });
});
