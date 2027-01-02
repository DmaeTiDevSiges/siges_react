import {
    budgetsBlock, centralTitle, companyCounts, daysText, fieldSummary, materialsBlock, overdueBlock, scheduleSummary, maintenanceBlock, visitsBlock,
    type MaterialMovement, type OverdueOrders, type VisitToApprove,
} from './managementCentral';

const nbsp = (s: string) => s.replace(/\s/g, ' ');
const overdue = (extra: Partial<OverdueOrders> = {}): OverdueOrders => ({ total: 0, highPriority: 0, withoutDate: 0, items: [], ...extra });
const visit = (extra: Partial<VisitToApprove>): VisitToApprove =>
    ({ id: '1', mask: 'V-1', unit: 'Estação', leader: 'Ana', company: { name: 'Alfa' }, stage: 'technical', since: null, ...extra });

it('dias por extenso', () => {
    expect([null, 0, 1, 12].map(daysText)).toEqual(['Sem data', 'Hoje', '1 dia', '12 dias']);
});

it('itens por empresa: a que tem mais vem primeiro; sem empresa também conta', () => {
    const item = (name?: string) => ({ id: '1', title: '', subtitle: '', value: '', company: name === undefined ? undefined : { name } });
    expect(companyCounts([item('Beta'), item('Alfa'), item(''), item('Beta')]))
        .toEqual([{ name: 'Beta', count: 2 }, { name: 'Alfa', count: 1 }, { name: 'Sem empresa', count: 1 }]);
    expect(companyCounts([item()])).toEqual([]);
});

describe('OS atrasadas', () => {
    it('conta todas e mostra a prioridade alta', () => {
        const block = overdueBlock(overdue({
            total: 7, highPriority: 2,
            items: [{ id: '5', mask: 'OS-5', unit: 'Estação', services: 'Revisão', priorityCode: 'AT', days: 58, company: { name: 'Alfa' } }],
        }));
        expect(block.total).toBe(7);
        expect(block.hint).toBe('Autorizadas há mais de 30 dias · 2 de prioridade alta');
        expect(block.items[0]).toMatchObject({ orderId: '5', company: { name: 'Alfa' }, title: 'OS-5', subtitle: 'Estação · Revisão · prioridade alta', value: '58 dias' });
        expect(block.note).toBeUndefined();
    });

    it('avisa das OS sem data de autorização, mesmo sem atrasadas', () => {
        expect(overdueBlock(overdue({ withoutDate: 1 })).note).toBe('1 OS aberta não tem data de autorização e não entra nesta conta.');
        expect(overdueBlock(overdue({ withoutDate: 3 })).note).toBe('3 OS abertas não têm data de autorização e não entram nesta conta.');
    });
});

it('ativos em manutenção: a dica usa o mais antigo', () => {
    const now = new Date('2026-12-31T15:00:00Z');
    const block = (since: string | null, extra = {}) => maintenanceBlock({ total: 1, items: [{ id: '1', code: '31061', description: 'Motobomba', place: 'Oficina', unit: 'Estação', since, ...extra }] }, now);
    expect(block('2026-12-19T00:00:00').hint).toBe('O mais antigo está em manutenção há 12 dias');
    expect(block('2026-12-19T00:00:00').items[0]).toMatchObject({ assetId: '1', title: '31061 - Motobomba', subtitle: 'Estação · Oficina', value: '12 dias' });
    expect(block(null, { code: '0' }).items[0]).toMatchObject({ title: 'Sem código - Motobomba', subtitle: 'Estação · Oficina' });
    expect(block('2026-12-31T00:00:00').hint).toBe('Em manutenção desde hoje');
    expect(block(null).hint).toBe('Em manutenção agora');
});

it('visitas: mais antiga primeiro, sem data por último, dia virando em São Paulo', () => {
    // 02:30 UTC do dia 31 ainda é dia 30 em São Paulo.
    const block = visitsBlock([
        visit({ id: 'a' }),
        visit({ id: 'b', since: '2026-12-30T23:00:00' }),
        visit({ id: 'c', since: '2026-12-27T08:00:00', stage: 'financial' }),
    ], new Date('2026-12-31T02:30:00Z'));
    expect(block.items.map(i => [i.id, i.value])).toEqual([['c', '3 dias'], ['b', 'Hoje'], ['a', 'Sem data']]);
    expect(block.hint).toBe('2 técnicas · 1 financeira');
    expect(block.items[0].subtitle).toBe('V-1 · Ana · aprovação financeira');
    expect(block.items[0].company).toEqual({ name: 'Alfa' });
});

describe('materiais', () => {
    const m = (id: string, quantity: number, minStock: number) => ({ id, description: id, unit: 'UN', warehouse: 'Central', quantity, minStock, unitCost: 10 });
    const move = (id: string, stage: MaterialMovement['stage'], date: string | null): MaterialMovement =>
        ({ id, stage, description: id, unit: 'UN', quantity: 2, total: 100, detail: 'Ana', date });
    const now = new Date('2026-12-31T13:00:00Z');

    it('soma estoque baixo e compras em andamento; entradas não entram no número', () => {
        const block = materialsBlock({
            belowMin: [m('no mínimo', 10, 10), m('metade', 2, 4), m('zerado', 0, 6)],
            movements: [
                move('nova', 'pending', '2026-12-30T08:00:00'), move('antiga', 'pending', '2026-12-20T08:00:00'), move('ok', 'authorized', '2026-12-31T08:00:00'),
                move('e1', 'entry', '2026-12-01T08:00:00'), move('e2', 'entry', '2026-12-15T08:00:00'),
            ],
        }, now);
        expect(block.total).toBe(6);
        expect(block.hint).toBe('3 no mínimo ou abaixo · 2 compras pendentes · 1 autorizada');
        expect(block.sections?.map(s => [s.label, s.items.map(i => i.id)])).toEqual([
            ['Materiais no mínimo ou abaixo', ['zerado', 'metade', 'no mínimo']],
            ['Compras Pendentes', ['antiga', 'nova']],
            ['Compras Autorizadas', ['ok']],
            ['Entradas nos últimos 60 dias', ['e2', 'e1']],
        ]);
        // Repor até o mínimo: 0 + 2 + 6 unidades a R$ 10.
        expect(block.sections?.map(s => nbsp(s.amount))).toEqual(['R$ 80,00 para repor', 'R$ 200,00', 'R$ 100,00', 'R$ 200,00']);
        expect(block.items[0]).toMatchObject({ subtitle: 'Central · mínimo 6 UN', value: 'Saldo 0' });
        expect(nbsp(block.sections![1].items[0].subtitle)).toBe('2 UN · R$ 100,00 · Ana');
        expect(block.sections![3].items[0].value).toBe('15/12/2026');
    });
});

it('orçamentos: soma e tempo de espera', () => {
    const b = (id: string, total: number, submittedAt?: string) => ({ id, orderId: '9', orderMask: 'OS-9', description: id, total, submittedAt });
    const block = budgetsBlock([b('novo', 0.1, '2026-12-31T08:00:00'), b('antigo', 0.2, '2026-12-26T08:00:00')], '2026-12-31');
    expect(nbsp(block.hint)).toBe('Somam R$ 0,30');
    expect(block.items.map(i => [i.id, i.value])).toEqual([['antigo', '5 dias'], ['novo', 'Hoje']]);
});

it('programação: cancelada sai da conta e suspensa não é "não iniciada"', () => {
    expect(scheduleSummary([8, 8, 5, 3, 4, 6, 7])).toEqual({ total: 6, done: 2, running: 1, suspended: 1, pending: 2 });
});

it('campo: equipes distintas e a visita mais longa', () => {
    const now = new Date('2026-12-31T13:20:00Z'); // 10h20 em São Paulo
    const v = (id: string, teamKey: string, startedAt: string | null) => ({ id, unit: `U${id}`, teamKey, startedAt });
    expect(fieldSummary([v('1', 't1', '2026-12-31T08:00:00'), v('2', 't1', '2026-12-31T04:40:00'), v('3', 't2', null)], now))
        .toEqual({ teams: 2, longest: { visitId: '2', unit: 'U2', duration: '5h40' } });
    expect(fieldSummary([v('1', 't1', '2026-12-27T08:00:00')], now).longest?.duration).toBe('4 dias');
    expect(fieldSummary([], now)).toEqual({ teams: 0, longest: null });
});

it('título só diz que está em dia quando tudo foi verificado', () => {
    expect(centralTitle({ total: 0, loading: false, failed: false })).toBe('Nada pendente agora');
    expect(centralTitle({ total: 0, loading: false, failed: true })).toBe('Não foi possível verificar tudo');
    expect(centralTitle({ total: 0, loading: true, failed: false })).toBe('Verificando a operação');
    expect(centralTitle({ total: 1, loading: true, failed: true })).toBe('1 item precisa de você');
});
