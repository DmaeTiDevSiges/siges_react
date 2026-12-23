const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));

import { assetsManagementService } from './assetsManagementService';

const period = { start: '2026-01-01', end: '2026-12-31' };
beforeEach(() => mockRpc.mockReset());

describe('getAssetsManagement', () => {
    it('envia o período e os contratos como número; sem contrato, null', async () => {
        mockRpc.mockResolvedValue({ data: null, error: null });
        await assetsManagementService.getAssetsManagement(period, []);
        expect(mockRpc).toHaveBeenLastCalledWith('fn_assets_management', { p_start: '2026-01-01', p_end: '2026-12-31', p_contract_ids: null });
        await assetsManagementService.getAssetsManagement(period, ['7', '8']);
        expect(mockRpc).toHaveBeenLastCalledWith('fn_assets_management', { p_start: '2026-01-01', p_end: '2026-12-31', p_contract_ids: [7, 8] });
    });

    it('converte ids em texto e custos em número', async () => {
        mockRpc.mockResolvedValue({ error: null, data: {
            failures: [{ assetId: 1, orderId: 9, providerId: null, cost: '12.50', cause: 'CORRETIVA' }],
            costs: [{ assetId: 1, unitId: 3, cost: '100.00', isEquipment: true }],
            alerts: [{ id: 5, assetId: 1, description: 'Vazamento' }],
            previousCost: '7.00', ordersWithoutCause: 2,
        } });
        const data = await assetsManagementService.getAssetsManagement(period, []);
        expect(data.failures[0]).toMatchObject({ assetId: '1', orderId: '9', providerId: null, cost: 12.5, cause: 'CORRETIVA' });
        expect(data.costs[0]).toMatchObject({ assetId: '1', unitId: '3', cost: 100, isEquipment: true });
        expect(data.alerts[0]).toMatchObject({ id: '5', assetId: '1' });
        expect(data).toMatchObject({ previousCost: 7, ordersWithoutCause: 2 });
    });

    it('resposta nula vira listas vazias e zeros', async () => {
        mockRpc.mockResolvedValue({ data: null, error: null });
        await expect(assetsManagementService.getAssetsManagement(period, [])).resolves
            .toEqual({ failures: [], costs: [], alerts: [], previousCost: 0, ordersWithoutCause: 0 });
    });

    it('erro do banco é lançado', async () => {
        mockRpc.mockResolvedValue({ data: null, error: new Error('Sem permissão') });
        await expect(assetsManagementService.getAssetsManagement(period, [])).rejects.toThrow('Sem permissão');
    });
});

describe('getAssetsManagementOrders', () => {
    it('envia o agrupamento e converte os itens', async () => {
        mockRpc.mockResolvedValue({ error: null, data: { total: 350, items: [{ orderId: 9, orderMask: '9.1', cost: '10.00' }] } });
        const result = await assetsManagementService.getAssetsManagementOrders(period, ['7'], 'brand', 'X');
        expect(mockRpc).toHaveBeenCalledWith('fn_assets_management_orders', { p_start: '2026-01-01', p_end: '2026-12-31', p_contract_ids: [7], p_group: 'brand', p_key: 'X' });
        expect(result).toEqual({ total: 350, items: [{ orderId: '9', orderMask: '9.1', cost: 10 }] });
    });

    it('nulo vira vazio; erro é lançado', async () => {
        mockRpc.mockResolvedValue({ data: null, error: null });
        await expect(assetsManagementService.getAssetsManagementOrders(period, [], 'all', null)).resolves.toEqual({ total: 0, items: [] });
        mockRpc.mockResolvedValue({ data: null, error: new Error('falhou') });
        await expect(assetsManagementService.getAssetsManagementOrders(period, [], 'all', null)).rejects.toThrow('falhou');
    });
});
