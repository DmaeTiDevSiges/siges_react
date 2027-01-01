import { availabilityMetric, costMetric, doneMetric, leadMetric, monthPeriods, queueTitle, shortCurrency, weekLabel } from './managementCentralMonth';

const orders = { open: 0, done: 10, donePrevious: 12, lead: 5, leadPrevious: 2, weeks: [] };

it('compara os mesmos dias do mês anterior, sem passar do fim dele', () => {
    expect(monthPeriods('2026-12-31')).toEqual({ start: '2026-12-01', previousStart: '2026-11-01', previousEnd: '2026-11-30' });
    expect(monthPeriods('2027-01-05')).toEqual({ start: '2027-01-01', previousStart: '2026-12-01', previousEnd: '2026-12-05' });
    expect(monthPeriods('2027-03-30').previousEnd).toBe('2027-02-28');
});

it('moeda curta', () => {
    expect([86_400, 999_960, 2_500_000].map(shortCurrency)).toEqual(['R$ 86,4 mil', 'R$ 1 mi', 'R$ 2,5 mi']);
});

it('textos e tons da comparação', () => {
    expect(availabilityMetric({ current: 94.2, previous: 91.2 }, 'novembro')).toEqual({ value: '94,2%', delta: '3 pontos a mais', tone: 'success' });
    expect(availabilityMetric({ current: 94.2, previous: null }, 'novembro').delta).toBe('Sem dados de novembro');
    expect(availabilityMetric({ current: null, previous: 90 }, 'novembro').value).toBe('—');
    expect(doneMetric(orders, 'novembro')).toMatchObject({ value: '10', delta: '2 a menos', tone: 'warning' });
    expect(leadMetric(orders, 'novembro')).toMatchObject({ value: '5 dias', delta: '3 dias mais lento', tone: 'warning' });
    expect(costMetric({ cost: 1080, costPrevious: 1000, visits: 1 }, 'novembro')).toMatchObject({ delta: '8% a mais', tone: 'warning' });
    expect(costMetric({ cost: 1080, costPrevious: 0, visits: 1 }, 'novembro')).toMatchObject({ delta: 'Sem dados de novembro' });
});

it('fila: só as duas últimas semanas', () => {
    const week = (opened: number, done: number) => ({ start: '2026-12-28', opened, done });
    expect(queueTitle([week(90, 0), week(24, 18), week(21, 15)])).toBe('A fila cresceu 12 OS nas duas últimas semanas');
    expect(queueTitle([week(1, 2), week(0, 2)])).toBe('A fila diminuiu 3 OS nas duas últimas semanas');
    expect(queueTitle([week(1, 1), week(0, 0)])).toBe('A fila ficou estável nas duas últimas semanas');
    expect(weekLabel('2026-12-28')).toBe('28/12');
});
