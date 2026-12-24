const mockUpdates: any[] = [];
jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => {
            const q: any = {
                select: () => q, eq: () => q, single: () => q,
                update: (payload: any) => { mockUpdates.push(payload); return q; },
                then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null }).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

beforeEach(() => {
    mockUpdates.length = 0;
    jest.spyOn(visitsService, 'getOrderVisitIdByAssetId').mockResolvedValue(null);
    // 23h30 de 24/12 em São Paulo: já é dia 25 em UTC.
    jest.useFakeTimers({ now: new Date('2026-12-25T02:30:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

describe('visitsService.updateOrderVisitAssetProcessingStatus — revisor', () => {
    it('revisar registra quem revisou e quando, no horário de São Paulo', async () => {
        await visitsService.updateOrderVisitAssetProcessingStatus('5', 3, '2');
        expect(mockUpdates).toHaveLength(1);
        expect(mockUpdates[0]).toMatchObject({ processing_id: 3, revised_user_id: '2' });
        expect(mockUpdates[0].revised_at).toMatch(/^2026-12-24[T ]23:30:00/);
        expect(mockUpdates[0].revised_at).not.toMatch(/(Z|[+-]\d\d:?\d\d)$/);
    });

    it.each([['voltar para rascunho', 1], ['aprovar', 5]])('%s não mexe no registro da revisão', async (_name, status) => {
        await visitsService.updateOrderVisitAssetProcessingStatus('5', status, '2');
        expect(mockUpdates[0].processing_id).toBe(status);
        expect(mockUpdates[0]).not.toHaveProperty('revised_user_id');
        expect(mockUpdates[0]).not.toHaveProperty('revised_at');
    });
});
