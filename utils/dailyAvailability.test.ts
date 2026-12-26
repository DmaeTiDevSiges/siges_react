import { buildDailySummary, getUnavailableAssets } from './dailyAvailability';
import type { DailyAvailabilityAsset, DailyAvailabilityDay } from '../types';

/** true/false = situação; null = sem dados; um dia por item, a partir de 01/11. */
const asset = (id: string, unitId: string, rate: number, states: (boolean | null)[], extra: Partial<DailyAvailabilityDay> = {}): DailyAvailabilityAsset => ({
    id, unitId, unitDescription: `Unidade ${unitId}`, unitTypeParentId: '1', subDescription: `GMB ${id}`,
    days: states.map((isAvailable, i) => {
        const day = `2026-11-0${i + 1}`;
        return {
            day, isAvailable, rate, isCountable: true, isEstimated: false, reason: null, comments: null,
            reportedAt: isAvailable === null ? null : `${day}T08:00:00`,
            since: isAvailable === false ? `${day}T08:00:00` : null, ...extra,
        };
    }),
});
const summary = (...assets: DailyAvailabilityAsset[]) => buildDailySummary(assets, '2026-12-26');
const firstUnitDay = (...assets: DailyAvailabilityAsset[]) => summary(...assets).units[0].cells[0].percentage;

describe('percentual da unidade no dia', () => {
    it('soma o peso dos ativos disponíveis', () => {
        expect(firstUnitDay(asset('1', 'A', 0.5, [true]), asset('2', 'A', 0.5, [false]))).toBe(50);
    });
    it('não passa de 100 quando os pesos somam mais', () => {
        expect(firstUnitDay(asset('1', 'A', 0.5, [true]), asset('2', 'A', 0.5, [true]), asset('3', 'A', 0.5, [true]))).toBe(100);
    });
    it('com pesos zerados dá 0, nunca NaN', () => {
        expect(firstUnitDay(asset('1', 'A', 0, [true]))).toBe(0);
    });
    it('é proporcional aos ativos que já tinham informe', () => {
        expect(firstUnitDay(asset('1', 'A', 0.5, [true]), asset('2', 'A', 0.5, [null]))).toBe(100);
    });
    it('fica sem dados quando nenhum ativo tem informe', () => {
        expect(firstUnitDay(asset('1', 'A', 0.5, [null]))).toBeNull();
    });
    it('ignora ativo que não conta', () => {
        expect(firstUnitDay(asset('1', 'A', 0.5, [true]), asset('2', 'A', 0.5, [false], { isCountable: false }))).toBe(50);
    });
});

describe('resumo do setor', () => {
    it('é a média das unidades com dados', () => {
        const s = summary(asset('1', 'A', 1, [true]), asset('2', 'B', 0.5, [true]), asset('3', 'B', 0.5, [false]), asset('4', 'C', 1, [null]));
        expect(s.days[0].percentage).toBe(75);
    });
    it('calcula a média do mês e fica com o primeiro pior dia', () => {
        const rates = [0.4, 0.2, 0.2, 0.2].map((rate, i) => asset(String(i), 'A', rate, [[true, true, true], [true, true, true], [true, false, false], [false, false, false]][i]));
        const s = summary(...rates);
        expect(s.days.map(d => d.percentage)).toEqual([80, 60, 60]);
        expect(s.average).toBe(67);
        expect(s.units[0].average).toBe(67);
        expect(s.worst).toEqual({ day: '2026-11-02', percentage: 60 });
        expect(s.best).toEqual({ day: '2026-11-01', percentage: 80 });
    });
    it('no empate, o melhor dia é o primeiro', () => {
        expect(summary(asset('1', 'A', 1, [null, false, true, true])).best).toEqual({ day: '2026-11-03', percentage: 100 });
    });
    it('sem dados no mês, média, melhor e pior dia ficam vazios', () => {
        expect(summary(asset('1', 'A', 1, [null, null]))).toMatchObject({ average: null, best: null, worst: null });
    });
    it('lista vazia dá resumo vazio', () => {
        expect(summary()).toEqual({ days: [], units: [], average: null, best: null, worst: null });
    });
    it('ordena as unidades em português', () => {
        const named = (id: string, unitDescription: string) => ({ ...asset(id, id, 1, [true]), unitDescription });
        expect(summary(named('1', 'Zona'), named('2', 'Água'), named('3', 'Belém')).units.map(u => u.description)).toEqual(['Água', 'Belém', 'Zona']);
    });
    it('não lista unidade em que nenhum ativo conta no mês', () => {
        expect(summary(asset('1', 'A', 1, [true], { isCountable: false })).units).toEqual([]);
    });
});

describe('marcas do dia', () => {
    it('marca como repetido o dia sem informe novo', () => {
        const s = summary(asset('1', 'A', 1, [true, true], { reportedAt: '2026-11-01T08:00:00' }));
        expect(s.units[0].cells.map(c => c.isCarried)).toEqual([false, true]);
        expect(s.days.map(c => c.isCarried)).toEqual([false, true]);
    });
    it('não marca como repetido o dia sem dados', () => {
        expect(summary(asset('1', 'A', 1, [null])).units[0].cells[0].isCarried).toBe(false);
    });
    it('marca hoje como parcial e o peso presumido como estimado', () => {
        const s = buildDailySummary([asset('1', 'A', 1, [true, true], { isEstimated: true })], '2026-11-02');
        expect(s.days.map(c => c.isPartial)).toEqual([false, true]);
        expect(s.days[0].isEstimated).toBe(true);
    });
});

describe('getUnavailableAssets', () => {
    const assets = [asset('1', 'A', 1, [false]), asset('2', 'A', 1, [true]), asset('3', 'B', 1, [false]), asset('4', 'A', 1, [false], { isCountable: false }), asset('5', 'A', 1, [null])];
    it('devolve só os parados que contam', () => {
        expect(getUnavailableAssets(assets, '2026-11-01').map(u => u.asset.id)).toEqual(['1', '3']);
    });
    it('filtra a unidade', () => {
        expect(getUnavailableAssets(assets, '2026-11-01', 'B').map(u => u.asset.id)).toEqual(['3']);
    });
});
