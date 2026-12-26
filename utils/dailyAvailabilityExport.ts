import type { DailyCell, DailySummary } from './dailyAvailability';

type ExcelRow = Record<string, string | number>;

/** Linhas do Excel: uma por unidade e a média delas ("Unidades") no fim. O título do dia é "01/12": só "10" iria para antes da unidade. `scopeLabel`: filtro ativo. */
export function buildDailyExcelRows(summary: DailySummary, scopeLabel = ''): ExcelRow[] {
    const toRow = (description: string, cells: DailyCell[], average: number | null): ExcelRow => ({
        Unidade: description,
        ...Object.fromEntries(cells.map(c => [`${c.day.slice(8, 10)}/${c.day.slice(5, 7)}`, c.percentage ?? ''])),
        'Média': average ?? '',
    });
    return [
        ...summary.units.map(u => toRow(u.description, u.cells, u.average)),
        toRow(scopeLabel ? `Unidades (${scopeLabel})` : 'Unidades', summary.days, summary.average),
    ];
}
