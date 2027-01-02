const mockFrom = jest.fn();
const mockRpc = jest.fn();
jest.mock('./supabase', () => ({ supabase: { from: (t: string) => mockFrom(t), rpc: (...a: unknown[]) => mockRpc(...a) } }));

jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (path?: string, name?: string) => (name ? `${path}/${name}` : '') }));

import { managementCentralService as service } from './managementCentralService';

/** Consulta encadeável; cada `await` consome o próximo resultado (o último se repete). */
const chain = (...results: { data?: unknown; error?: unknown }[]) => {
    let call = 0;
    const query: any = {
        then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null, ...results[Math.min(call++, results.length - 1)] }).then(ok, fail),
    };
    for (const name of ['select', 'eq', 'in', 'not', 'or', 'gt', 'gte', 'lte', 'is', 'order', 'range']) query[name] = jest.fn(() => query);
    return query;
};
const tables = (map: Record<string, any>) => mockFrom.mockImplementation((t: string) => map[t]);
const user = { id: '1', isAdminSuper: false };
const boss = { id: '2', isAdminSuper: true };
const failure = { error: new Error('sem rede') };

const shifts = { companyId: '1', departmentId: '2', today: '2026-12-31', normalHours: 10, extraHours: 5 };

beforeEach(() => jest.clearAllMocks());

it('toda leitura propaga o erro em vez de devolver vazio', async () => {
    mockRpc.mockResolvedValue({ data: null, ...failure });
    mockFrom.mockImplementation(() => chain(failure));
    await expect(service.getCentralOverdueOrders(30)).rejects.toThrow('sem rede');
    await expect(service.getCentralMaintenanceAssets('2026-12-31')).rejects.toThrow('sem rede');
    await expect(service.getCentralVisitsToApprove(user)).rejects.toThrow('sem rede');
    await expect(service.getCentralVisitsToApprove(boss)).rejects.toThrow('sem rede');
    await expect(service.getCentralMaterialsBelowMin()).rejects.toThrow('sem rede');
    await expect(service.getCentralMaterialMovements('2026-12-31')).rejects.toThrow('sem rede');
    await expect(service.getCentralBudgetsWaiting(boss)).rejects.toThrow('sem rede');
    await expect(service.getCentralSchedule('2026-12-31')).rejects.toThrow('sem rede');
    await expect(service.getCentralVisitsInProgress(boss)).rejects.toThrow('sem rede');
    await expect(service.getCentralOrdersMonth()).rejects.toThrow('sem rede');
    await expect(service.getCentralAvailabilityMonth()).rejects.toThrow('sem rede');
    await expect(service.getCentralVisitsMonth(boss, '2026-12-31')).rejects.toThrow('sem rede');
    await expect(service.getCentralRequestsWaiting()).rejects.toThrow('sem rede');
    await expect(service.getCentralAuthorizedOrders()).rejects.toThrow('sem rede');
    await expect(service.getCentralTransportExpenses('2026-12-31')).rejects.toThrow('sem rede');
    await expect(service.getCentralContractsExpiring('2026-12-31')).rejects.toThrow('sem rede');
    await expect(service.getCentralEvaluationsPending(boss)).rejects.toThrow('sem rede');
    await expect(service.getCentralIdleness(shifts)).rejects.toThrow('sem rede');
    await expect(service.getCentralTeamsTotal(boss)).rejects.toThrow('sem rede');
});

it('ativos em manutenção: cada ativo conta uma vez, pela visita mais recente, do mais antigo ao mais novo', async () => {
    const visits = chain({ data: [
        { id: 1, asset_id: 4, after_status_at: '2026-10-01T00:00:00' },
        { id: 2, asset_id: 4, after_status_at: '2026-12-20T00:00:00' },
        { id: 3, asset_id: 5, after_status_at: '2026-12-01T00:00:00' },
    ] });
    const assets = chain({ data: [
        { id: 4, code: 'A-4', description: 'Motobomba', tag_description: 'Bombeamento', tag_sub_description: 'GMB 02', unit_description: 'EBAP 18' },
        { id: 5, code: 'A-5', description: 'Motor' },
    ] });
    tables({ orders_visits_assets: visits, v_assets: assets });
    expect(await service.getCentralMaintenanceAssets('2026-12-31')).toEqual({ total: 2, items: [
        { id: '5', code: 'A-5', description: 'Motor', place: '', unit: '', since: '2026-12-01T00:00:00' },
        { id: '4', code: 'A-4', description: 'Motobomba', place: 'Bombeamento - GMB 02', unit: 'EBAP 18', since: '2026-12-20T00:00:00' },
    ] });
    for (const filter of [['is_deleted', false], ['after_status_id', 3], ['is_moved', true], ['processing_id', 5], ['assets.status_id', 3], ['assets.is_deleted', false]]) expect(visits.eq).toHaveBeenCalledWith(...filter);
    expect(visits.lte).toHaveBeenCalledWith('after_status_at', '2026-12-31T23:59:59.999');
});

it('ativos em manutenção: falha ao buscar os nomes também vira erro', async () => {
    tables({ orders_visits_assets: chain({ data: [{ id: 1, asset_id: 4, after_status_at: '2026-10-01T00:00:00' }] }), v_assets: chain(failure) });
    await expect(service.getCentralMaintenanceAssets('2026-12-31')).rejects.toThrow('sem rede');
});

it('OS atrasadas: vêm todas, com a empresa executora', async () => {
    mockRpc.mockResolvedValue({ error: null, data: { total: 2, high_priority: 1, without_date: 0, items: [{ id: 5, mask: 'OS-5', days: 58 }, { id: 6, mask: 'OS-6', days: 40 }] } });
    const orders = chain({ data: [{ id: 5, provider_company_description: 'Alfa', provider_company_img_file_path: 'logos', provider_company_img_file_name: 'a.png' }] });
    tables({ v_orders: orders });
    const { total, items } = await service.getCentralOverdueOrders(30);
    expect(total).toBe(2);
    expect(items.map(o => [o.id, o.company])).toEqual([['5', { name: 'Alfa', logo: 'logos/a.png' }], ['6', { name: '', logo: undefined }]]);
    expect(orders.in).toHaveBeenCalledWith('id', ['5', '6']);
    tables({ v_orders: chain(failure) });
    await expect(service.getCentralOverdueOrders(30)).rejects.toThrow('sem rede');
});

it('visitas: só os contratos do usuário', async () => {
    const visits = chain({ data: [
        { id: 1, ov_processing_id: 3, ov_revised_at: 'r', ov_costs_waiting_at: null, o_provider_company_description: 'Alfa', o_provider_company_img_file_path: 'logos', o_provider_company_img_file_name: 'a.png' },
        { id: 2, ov_processing_id: 5, ov_revised_at: 'r', ov_costs_waiting_at: 'w' },
    ] });
    tables({ contracts_managers: chain({ data: [{ contract_id: 7 }, { contract_id: 7 }] }), v_orders_visits: visits });
    const rows = await service.getCentralVisitsToApprove(user);
    expect(rows.map(v => [v.id, v.stage, v.since])).toEqual([['1', 'technical', 'r'], ['2', 'financial', 'w']]);
    expect(rows.map(v => v.company)).toEqual([{ name: 'Alfa', logo: 'logos/a.png' }, { name: '', logo: undefined }]);
    expect(visits.in).toHaveBeenCalledWith('o_contract_id', ['7']);
});

it('sem contrato não há visita nem orçamento, e o banco nem é consultado', async () => {
    tables({ contracts_managers: chain({ data: [] }) });
    await expect(service.getCentralVisitsToApprove(user)).resolves.toEqual([]);
    await expect(service.getCentralBudgetsWaiting(user)).resolves.toEqual([]);
});

it('orçamentos: fora dos contratos do usuário ficam de fora; super admin vê todos', async () => {
    const row = (id: number, contract_id: number | null) => ({ id, order_id: 9, description: 'x', initial_services: '10.50', initial_materials: '1', initial_vehicles: '0', orders: { order_mask: 'OS-9', contract_id } });
    tables({ contracts_managers: chain({ data: [{ contract_id: 7 }] }), orders_budgets: chain({ data: [row(1, 7), row(2, 8), row(3, null)] }) });
    expect((await service.getCentralBudgetsWaiting(user)).map(b => [b.id, b.total])).toEqual([['1', 11.5]]);
    expect(await service.getCentralBudgetsWaiting(boss)).toHaveLength(3);
});

it('materiais: no mínimo ou abaixo, sem excluídos, lendo além da primeira página', async () => {
    const row = (id: number, quantity: number, is_deleted = false) => ({ id, quantity, min_stock: 5, materials: { description: `M${id}`, is_deleted } });
    const full = Array.from({ length: 1000 }, (_, i) => row(i + 1, 9));
    tables({ warehouses_materials: chain({ data: full }, { data: [row(1001, 5), row(1002, 6), row(1003, 0, true)] }) });
    expect((await service.getCentralMaterialsBelowMin()).map(m => m.id)).toEqual(['1001']);

    const stock = (id: number, cost_avg: number) => ({ id, quantity: 0, min_stock: 5, cost_avg, materials: { description: 'x', price_unit: 7 } });
    tables({ warehouses_materials: chain({ data: [stock(1, 3), stock(2, 0)] }) });
    expect((await service.getCentralMaterialsBelowMin()).map(m => m.unitCost)).toEqual([3, 7]);
});

it('compras e entradas: cada situação com a sua data, e notas de compra direta entre as entradas', async () => {
    const row = { material_description: 'Cabo', material_unit: 'M', quantity: 2, total_price: 100, requester_name: 'Ana', warehouse_description: 'Central', created_at: 'c', authorized_at: 'a', concluded_at: 'e' };
    const purchases = chain({ data: [1, 2, 3].map(n => ({ ...row, id: n, status_id: n })) });
    const invoices = chain({ data: [{ id: 1, quantity: 3, unit_price: 10, material: { description: 'Fita', unit: 'UN' }, invoice: { number: '77', finalized_at: 'f', supplier: { name: 'Loja' } } }] });
    tables({ v_materials_purchases: purchases, materials_invoices_items: invoices });
    expect((await service.getCentralMaterialMovements('2026-12-31')).map(m => [m.id, m.stage, m.date, m.detail, m.total])).toEqual([
        ['compra-1', 'pending', 'c', 'Ana', 100], ['compra-2', 'authorized', 'a', 'Ana', 100], ['compra-3', 'entry', 'e', 'Central', 100], ['nota-1', 'entry', 'f', 'NF 77 · Loja', 30],
    ]);
    expect(purchases.or).toHaveBeenCalledWith('status_id.in.(1,2),and(status_id.eq.3,concluded_at.gte.2026-11-01)');
    expect(invoices.gte).toHaveBeenCalledWith('invoice.finalized_at', '2026-11-01');
});

it('programação: OS repetida conta uma vez', async () => {
    const orders = chain({ data: [{ id: 1, status_id: 8 }, { id: 2, status_id: 5 }] });
    tables({ orders_daily_schedules_items: chain({ data: [{ order_id: 1 }, { order_id: 1 }, { order_id: 2 }] }), v_orders: orders });
    await expect(service.getCentralSchedule('2026-12-31')).resolves.toMatchObject({ total: 2, done: 1, running: 1 });
    expect(orders.in).toHaveBeenCalledWith('id', [1, 2]);
});

it('custo das visitas: mês até hoje e o mesmo período do mês anterior, nos contratos do usuário', async () => {
    tables({ contracts_managers: chain({ data: [{ contract_id: 7 }] }) });
    mockRpc.mockResolvedValueOnce({ data: { all: { total: 90, count: 3 } } }).mockResolvedValueOnce({ data: { all: { total: 60, count: 2 } } });
    await expect(service.getCentralVisitsMonth(user, '2026-12-31')).resolves.toEqual({ cost: 90, costPrevious: 60, visits: 3 });
    expect(mockRpc.mock.calls.map(c => [c[1].p_start, c[1].p_end, c[1].p_filters])).toEqual([
        ['2026-12-01', '2026-12-31', { contractId: ['7'] }], ['2026-11-01', '2026-11-30', { contractId: ['7'] }],
    ]);
});

it('avaliações a preencher: só contrato com requisito e visita sem avaliação', async () => {
    tables({
        v_orders_visits: chain({ data: [{ id: 1, o_contract_id: 7 }, { id: 2, o_contract_id: 7 }, { id: 3, o_contract_id: 8 }] }),
        contracts_evaluation_requirements: chain({ data: [{ id: 1, contract_id: 7 }] }),
        orders_visits_evaluations: chain({ data: [{ id: 1, ov_id: 2 }] }),
    });
    await expect(service.getCentralEvaluationsPending(boss)).resolves.toBe(1);
});

it('ociosidade: média das equipes avaliáveis; sem turno lançado não há número', async () => {
    const visits = { data: [{ id: 1, o_team_id: 1, ov_started_at: '2026-12-01T08:00:00', ov_ended_at: '2026-12-01T13:00:00' }] };
    const teams = { data: [{ id: 1 }, { id: 2, is_evaluable: true }, { id: 3, is_evaluable: false }] };
    const mock = (records: unknown[]) => tables({ cfg_teams: chain(teams), v_orders_visits: chain(visits), teams_shifts_records: chain({ data: records }) });
    mock([{ id: 1, team_id: 1, normal_shifts: 1 }, { id: 2, team_id: 2, normal_shifts: 1, extra_shifts: 1 }]);
    await expect(service.getCentralIdleness(shifts)).resolves.toBe(75);
    mock([]);
    await expect(service.getCentralIdleness(shifts)).resolves.toBeNull();
    await expect(service.getCentralIdleness({ ...shifts, departmentId: undefined })).resolves.toBeNull();
});
