import { countBySector, filterBySSPeriod, SS_PERIODS } from './ssPeriods';

const now = new Date('2027-01-02T15:00:00Z');
const list = [
    { id: 'hoje', requestedAt: '2027-01-02T08:00:00' },
    { id: 'd7', requestedAt: '2026-12-26T00:10:00' },
    { id: 'd8', requestedAt: '2026-12-25T23:50:00' },
    { id: 'd12', requestedAt: '2026-12-21T12:31:00' },
    { id: 'd30', requestedAt: '2026-12-03T08:00:00' },
    { id: 'd31', requestedAt: '2026-12-02T15:02:00' },
];
const ids = (period: any) => filterBySSPeriod(list, period, now).map(o => o.id);

it('cada SS cai em um período só, e a soma bate com "Todas"', () => {
    expect(ids('upTo7')).toEqual(['hoje', 'd7']);
    expect(ids('from8To30')).toEqual(['d8', 'd12', 'd30']);
    expect(ids('over30')).toEqual(['d31']);
    const total = SS_PERIODS.filter(p => p.id !== 'all').reduce((sum, p) => sum + ids(p.id).length, 0);
    expect(total).toBe(ids('all').length);
});

it('conta por setor, em ordem alfabética', () => {
    expect(countBySector([
        { assetTagId: '2', assetTagDescription: 'UNIDADE' },
        { assetTagId: '1', assetTagDescription: 'BOMBEAMENTO' },
        { assetTagId: '2', assetTagDescription: 'UNIDADE' },
        {},
    ] as any[])).toEqual([
        { id: '1', label: 'BOMBEAMENTO', count: 1 },
        { id: 'null', label: 'Sem setor', count: 1 },
        { id: '2', label: 'UNIDADE', count: 2 },
    ]);
});
