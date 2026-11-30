const mockRpc = jest.fn();
const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({
    supabase: { rpc: (...a: unknown[]) => mockRpc(...a), from: (...a: unknown[]) => mockFrom(...a) },
}));

jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService, AssetTransitionError } from './visitsService';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
});

describe('visitsService.transitionOrderVisitAsset', () => {
    it('chama o RPC com o payload esperado e devolve processingId', async () => {
        mockRpc.mockResolvedValue({ data: { success: true, message: 'ok', processing_id: 4 }, error: null });
        const res = await visitsService.transitionOrderVisitAsset({
            ovaId: '12', action: 'reject', expectedFrom: 2, notes: 'x', reasonId: 1, clientUuid: 'abc',
        });
        expect(mockRpc).toHaveBeenCalledWith('flow_order_visit_asset_transition_v1', {
            payload: { ova_id: 12, action: 'reject', expected_from: 2, notes: 'x', reason_id: 1, client_uuid: 'abc' },
        });
        expect(res).toEqual({ processingId: 4 });
    });

    it('gera client_uuid quando não informado', async () => {
        mockRpc.mockResolvedValue({ data: { success: true, processing_id: 2 }, error: null });
        await visitsService.transitionOrderVisitAsset({ ovaId: '12', action: 'report', expectedFrom: 1 });
        expect(mockRpc.mock.calls[0][1].payload.client_uuid).toMatch(UUID_RE);
    });

    it('success:false com code vira AssetTransitionError com o code e a mensagem do banco', async () => {
        mockRpc.mockResolvedValue({ data: { success: false, code: 'conflict', message: 'O relatório mudou de etapa.' }, error: null });
        const p = visitsService.transitionOrderVisitAsset({ ovaId: '12', action: 'review', expectedFrom: 2 });
        await expect(p).rejects.toBeInstanceOf(AssetTransitionError);
        await expect(p).rejects.toMatchObject({ code: 'conflict', message: 'O relatório mudou de etapa.' });
    });

    it('success:false sem code é erro técnico (code undefined)', async () => {
        mockRpc.mockResolvedValue({ data: { success: false, message: 'duplicate key' }, error: null });
        await expect(visitsService.transitionOrderVisitAsset({ ovaId: '12', action: 'approve', expectedFrom: 2 }))
            .rejects.toMatchObject({ code: undefined, message: 'duplicate key' });
    });

    it('relança o erro do supabase como veio', async () => {
        const err = new Error('rede');
        mockRpc.mockResolvedValue({ data: null, error: err });
        await expect(visitsService.transitionOrderVisitAsset({ ovaId: '12', action: 'report', expectedFrom: 1 })).rejects.toBe(err);
    });
});

describe('visitsService.getOrderVisitAssetProcessingLogs', () => {
    it('ordena por created_at asc (desempate por id) e mapeia changed_fields e nome do usuário', async () => {
        const orderById = jest.fn().mockResolvedValue({
            data: [{
                id: 5, action: 'reject', from_processing_id: 2, to_processing_id: 4, user_id: 7, notes: 'n',
                reason_id: 1, changed_fields: ['before'], created_at: '2026-11-20T10:00:00',
            }, {
                id: 6, action: 'file', from_processing_id: 5, to_processing_id: 5, user_id: null, notes: null,
                reason_id: null, changed_fields: null, created_at: '2026-11-20T11:00:00',
            }],
            error: null,
        });
        const order = jest.fn().mockReturnValue({ order: orderById });
        const eq = jest.fn().mockReturnValue({ order });
        const select = jest.fn().mockReturnValue({ eq });
        const inFn = jest.fn().mockResolvedValue({ data: [{ id: 7, name_short: 'Ana' }], error: null });
        const selectUsers = jest.fn().mockReturnValue({ in: inFn });
        const selectCfg = jest.fn().mockResolvedValue({ data: [{ id: 1, description: 'Fotos do antes' }], error: null });
        mockFrom.mockImplementation((t: string) => {
            if (t === 'users') return { select: selectUsers };
            if (t === 'cfg_orders_visits_assets_rejection_reasons') return { select: selectCfg };
            return { select };
        });

        const logs = await visitsService.getOrderVisitAssetProcessingLogs('12');
        expect(mockFrom).toHaveBeenCalledWith('orders_visits_assets_processing_logs');
        expect(eq).toHaveBeenCalledWith('ova_id', 12);
        expect(order).toHaveBeenCalledWith('created_at', { ascending: true });
        expect(orderById).toHaveBeenCalledWith('id', { ascending: true });
        expect(inFn).toHaveBeenCalledWith('id', [7]);
        expect(logs[0]).toEqual({
            id: '5', action: 'reject', fromProcessingId: 2, toProcessingId: 4, userId: '7', userName: 'Ana',
            notes: 'n', reasonId: 1, reasonDescription: 'Fotos do antes', changedFields: ['before'],
            createdAt: '2026-11-20T10:00:00',
        });
        expect(logs[1]).toMatchObject({ id: '6', action: 'file', userId: '' });
        expect(logs[1].changedFields).toBeUndefined();
    });
});

describe('visitsService.getOvaRejectionReasons', () => {
    it('lista motivos disponíveis ordenados', async () => {
        const order = jest.fn().mockResolvedValue({ data: [{ id: 1, description: 'Fotos do antes', section: 'before' }, { id: 99, description: 'Outro', section: null }], error: null });
        const eq2 = jest.fn().mockReturnValue({ order });
        const eq1 = jest.fn().mockReturnValue({ eq: eq2 });
        mockFrom.mockReturnValue({ select: jest.fn().mockReturnValue({ eq: eq1 }) });
        const res = await visitsService.getOvaRejectionReasons();
        expect(mockFrom).toHaveBeenCalledWith('cfg_orders_visits_assets_rejection_reasons');
        expect(res).toEqual([{ id: 1, description: 'Fotos do antes', section: 'before' }, { id: 99, description: 'Outro', section: null }]);
    });
});

describe('updateOrderVisitAssetProcessingStatus (caminho antigo)', () => {
    it('ao revisar (3) grava revised_user_id e revised_at', async () => {
        const update = jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) });
        mockFrom.mockReturnValue({ update });
        jest.spyOn(visitsService, 'getOrderVisitIdByAssetId').mockResolvedValue(null as any);
        await visitsService.updateOrderVisitAssetProcessingStatus('9', 3, '7');
        expect(update).toHaveBeenCalledWith(expect.objectContaining({
            processing_id: 3, revised_user_id: '7',
            // horário de São Paulo sem fuso (coluna timestamp without time zone)
            revised_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/),
        }));
    });
});
