import type { AssetCost, AssetFailure, AssetOpenAlert, AssetsManagementData, ReturnWindow } from '../types/assetsManagement';
import {
    attentionItems, causeCounts, costRows, costTotals, defaultPeriod, failureRows, previousPeriod, providerRows, variation,
} from './assetsManagement';

let nextOrder = 1;
const f = (assetId: string, start: string, end: string, extra: Partial<AssetFailure> = {}): AssetFailure => ({
    assetId, assetName: `Ativo ${assetId}`, unitName: 'Unidade', typeName: 'BOMBA', brand: 'X', orderId: String(nextOrder++), orderMask: 'OS',
    startedAt: `${start}T08:00:00`, endedAt: `${end}T17:00:00`, cause: 'CORRETIVA', kind: 'corrective',
    providerId: 'A', providerName: 'A', cost: 10, ...extra,
});
const c = (assetId: string, cost: number, extra: Partial<AssetCost> = {}): AssetCost => ({
    assetId, assetName: `Ativo ${assetId}`, unitId: '1', unitName: 'Unidade 1', typeName: 'BOMBA', brand: 'X', isEquipment: true, cost, ...extra,
});
const alert = (assetId: string, date: string): AssetOpenAlert => ({
    id: `${assetId}-${date}`, assetId, assetName: `Ativo ${assetId}`, unitName: 'Unidade', description: 'Vazamento', createdAt: `${date}T08:00:00`,
});
const year = { start: '2026-01-01', end: '2026-12-31' };
const returns = (list: AssetFailure[], window: ReturnWindow = 30) => failureRows(list, year, window)[0].returns;

describe('retorno', () => {
    it('conta no limite do prazo e não um dia depois', () => {
        expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-03-31', '2026-03-31')])).toBe(1);
        expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-04-01', '2026-04-01')])).toBe(0);
        expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-04-01', '2026-04-01')], 60)).toBe(1);
    });

    it('mesmo dia e OS sobrepostas são um problema só', () => {
        expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-03-01', '2026-03-02')])).toBe(0);
        const list = [f('1', '2026-03-01', '2026-03-20'), f('1', '2026-03-05', '2026-03-06'), f('1', '2026-03-15', '2026-03-15')];
        expect(failureRows(list, year, 30)[0]).toMatchObject({ failures: 3, returns: 0, averageGap: null });
    });

    it('falha anterior ao período gera retorno, mas não é contada', () => {
        const [row] = failureRows([f('1', '2025-12-20', '2025-12-20'), f('1', '2026-01-05', '2026-01-05')], year, 30);
        expect(row).toMatchObject({ failures: 1, returns: 1, averageGap: 16 });
        expect(row.events).toHaveLength(1);
    });

    it('ativo com falha só antes do período não aparece', () => {
        expect(failureRows([f('1', '2025-12-20', '2025-12-20')], year, 30)).toEqual([]);
    });

    it('eventos vêm do mais recente ao mais antigo, com o intervalo', () => {
        const [row] = failureRows([f('1', '2026-03-01', '2026-03-02'), f('1', '2026-03-12', '2026-03-12'), f('1', '2026-08-01', '2026-08-01')], year, 30);
        expect(row.events.map(e => [e.startedAt.slice(0, 10), e.gapDays, e.isReturn])).toEqual([
            ['2026-08-01', 142, false], ['2026-03-12', 10, true], ['2026-03-01', null, false],
        ]);
        expect(row).toMatchObject({ averageGap: 76, cost: 30 });
    });

    it('ordena por retornos, falhas e custo', () => {
        const list = [
            f('caro', '2026-02-01', '2026-02-01', { cost: 999 }), f('barato', '2026-02-01', '2026-02-01'),
            f('duas', '2026-02-01', '2026-02-01'), f('duas', '2026-09-01', '2026-09-01'),
            f('volta', '2026-02-01', '2026-02-01'), f('volta', '2026-02-10', '2026-02-10'),
        ];
        expect(failureRows(list, year, 30).map(r => r.assetId)).toEqual(['volta', 'duas', 'caro', 'barato']);
    });
});

describe('reparos por prestadora', () => {
    const by = (id: string) => ({ providerId: id, providerName: id });

    it('o retorno é da OS anterior, só entre corretivas e com o prazo completo', () => {
        const list = [
            f('1', '2026-03-01', '2026-03-01', by('A')), f('1', '2026-03-10', '2026-03-10', by('B')),
            f('2', '2026-03-01', '2026-03-01', by('A')), f('2', '2026-03-10', '2026-03-10', { ...by('B'), kind: 'other' }),
            f('3', '2026-12-20', '2026-12-20', by('A')),
        ];
        const rows = providerRows(list, year, 30, '2026-12-31');
        expect(rows.find(r => r.providerId === 'A')).toMatchObject({ repairs: 2, returned: 1, percent: null });
        expect(rows.find(r => r.providerId === 'B')).toMatchObject({ repairs: 1, returned: 0, percent: null });
    });

    it('guarda as OS que formaram a conta, dizendo qual voltou', () => {
        const list = [
            f('1', '2026-03-01', '2026-03-01', { ...by('A'), orderMask: 'R1' }), f('1', '2026-03-10', '2026-03-10', { ...by('B'), orderMask: 'R2' }),
            f('2', '2026-04-01', '2026-04-01', { ...by('A'), orderMask: 'R3' }),
        ];
        const items = providerRows(list, year, 30, '2026-12-31').find(r => r.providerId === 'A')!.items;
        expect(items.map(i => [i.orderMask, i.note])).toEqual([['R3', 'Não voltou no prazo'], ['R1', 'Voltou em 9 dias, na OS R2']]);
    });

    it('conta o retorno que veio depois do fim do período', () => {
        const list = [f('1', '2025-12-20', '2025-12-20'), f('1', '2026-01-05', '2026-01-05')];
        expect(providerRows(list, { start: '2025-01-01', end: '2025-12-31' }, 30, '2026-12-31')[0]).toMatchObject({ repairs: 1, returned: 1 });
    });

    it('percentual só a partir de 5 reparos', () => {
        const list = ['1', '2', '3', '4', '5'].map(id => f(id, '2026-03-01', '2026-03-01', by('A')));
        expect(providerRows(list.slice(0, 4), year, 30, '2026-12-31')[0]).toMatchObject({ repairs: 4, percent: null });
        const back = f('1', '2026-03-10', '2026-03-10', by('B'));
        expect(providerRows([...list, back], year, 30, '2026-12-31').find(r => r.providerId === 'A')).toMatchObject({ repairs: 5, returned: 1, percent: 20 });
    });

    it('OS sobrepostas de duas prestadoras: o reparo é de quem terminou por último', () => {
        const list = [f('1', '2026-03-01', '2026-03-05', by('A')), f('1', '2026-03-02', '2026-03-03', by('B')), f('1', '2026-03-15', '2026-03-15', by('C'))];
        expect(providerRows(list, year, 30, '2026-12-31').filter(r => r.returned)).toMatchObject([{ providerId: 'A', name: 'A', repairs: 1, returned: 1, percent: null }]);
    });

    it('reparo sem prestadora aparece identificado', () => {
        expect(providerRows([f('1', '2026-03-01', '2026-03-01', { providerId: null, providerName: '' })], year, 30, '2026-12-31')[0])
            .toMatchObject({ providerId: '', name: 'Sem prestadora' });
    });
});

it('causas do período, da mais comum à menos comum', () => {
    const list = [f('1', '2025-06-01', '2025-06-01'), f('1', '2026-02-01', '2026-02-01', { cause: 'VANDALISMO' }), f('1', '2026-03-01', '2026-03-01'), f('2', '2026-03-01', '2026-03-01')];
    const causes = causeCounts(list, year);
    expect(causes).toMatchObject([{ cause: 'CORRETIVA', count: 2 }, { cause: 'VANDALISMO', count: 1 }]);
    expect(causes.map(item => item.items.length)).toEqual([2, 1]);
});

describe('precisa de atenção', () => {
    const data = (failures: AssetFailure[], alerts: AssetOpenAlert[] = []): AssetsManagementData => ({ failures, costs: [], alerts, previousCost: 0, ordersWithoutCause: 0 });
    const today = '2026-12-31';

    it('entra com 2 falhas em 90 dias ou alerta com mais de 30 dias', () => {
        const items = attentionItems(data(
            [f('2x', '2026-12-01', '2026-12-01'), f('2x', '2026-12-27', '2026-12-27'), f('1x', '2026-12-20', '2026-12-20'), f('velha', '2026-10-01', '2026-10-01'), f('velha', '2026-12-05', '2026-12-05')],
            [alert('a31', '2026-11-30'), alert('a30', '2026-12-01')],
        ), today);
        expect(items).toEqual([
            { assetId: '2x', assetName: 'Ativo 2x', unitName: 'Unidade', recentFailures: 2, daysSinceLast: 4, alertDays: null },
            { assetId: 'a31', assetName: 'Ativo a31', unitName: 'Unidade', recentFailures: 0, daysSinceLast: null, alertDays: 31 },
        ]);
    });

    it('junta falhas e o alerta mais antigo do mesmo ativo', () => {
        const items = attentionItems(data([f('1', '2026-12-01', '2026-12-01'), f('1', '2026-12-20', '2026-12-20')], [alert('1', '2026-11-01'), alert('1', '2026-10-01')]), today);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ recentFailures: 2, alertDays: 91 });
    });

    it('no máximo 10, os com mais falhas primeiro', () => {
        const list = Array.from({ length: 12 }, (_, i) => [f(String(i), '2026-12-01', '2026-12-01'), f(String(i), '2026-12-20', '2026-12-20')]).flat();
        const items = attentionItems(data([...list, f('11', '2026-12-28', '2026-12-28')]), today);
        expect(items).toHaveLength(10);
        expect(items[0]).toMatchObject({ assetId: '11', recentFailures: 3 });
    });
});

describe('custos', () => {
    const list = [
        c('1', 100), c('1', 50, { unitId: '2', unitName: 'Unidade 2' }), c('2', 120, { brand: '', typeName: '' }),
        c('3', 500, { isEquipment: false, typeName: 'DIVERSOS' }),
    ];

    it('agrupa só equipamentos, do maior ao menor', () => {
        expect(costRows(list, 'asset')).toEqual([{ key: '1', name: 'Ativo 1', cost: 150 }, { key: '2', name: 'Ativo 2', cost: 120 }]);
        expect(costRows(list, 'unit')).toEqual([{ key: '1', name: 'Unidade 1', cost: 220 }, { key: '2', name: 'Unidade 2', cost: 50 }]);
        expect(costRows(list, 'brand')).toEqual([{ key: 'X', name: 'X', cost: 150 }, { key: '', name: 'Sem marca', cost: 120 }]);
        expect(costRows(list, 'type')[1]).toEqual({ key: '', name: 'Sem tipo', cost: 120 });
    });

    it('total separa o que não é equipamento', () => {
        expect(costTotals(list)).toEqual({ total: 770, equipment: 270, other: 500 });
    });
});

describe('períodos e variação', () => {
    it('padrão é de 12 meses até hoje', () => {
        expect(defaultPeriod('2026-12-23')).toEqual({ start: '2025-12-24', end: '2026-12-23' });
    });
    it('período anterior tem a mesma duração e termina na véspera', () => {
        expect(previousPeriod({ start: '2026-03-01', end: '2026-03-31' })).toEqual({ start: '2026-01-29', end: '2026-02-28' });
    });
    it('variação sem base anterior é nula', () => {
        expect(variation(10, 0)).toBeNull();
        expect(variation(15, 10)).toBe(50);
        expect(variation(0, 10)).toBe(-100);
    });
});
