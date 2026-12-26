const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));

import { dailyAvailabilityService } from './dailyAvailabilityService';

const row = {
    id: 8, unit_id: 13, unit_description: 'EBAB Norte', unit_type_parent_id: 2, tag_sub_description: 'GMB 1',
    days: [{ day: '2026-12-01', is_available: false, rate: 0.5, is_countable: true, reported_at: '2026-12-01T08:00:00', is_estimated: true, since: '2026-11-30T08:00:00', reason: 'Queimado', comments: 'x' }],
};

describe('getDailyAvailability', () => {
    it('chama a função do banco e converte o resultado', async () => {
        mockRpc.mockResolvedValue({ data: [row], error: null });
        await expect(dailyAvailabilityService.getDailyAvailability('9', '3', '2026-12')).resolves.toEqual([{
            id: '8', unitId: '13', unitDescription: 'EBAB Norte', unitTypeParentId: '2', subDescription: 'GMB 1',
            days: [{ day: '2026-12-01', isAvailable: false, rate: 0.5, isCountable: true, reportedAt: '2026-12-01T08:00:00', isEstimated: true, since: '2026-11-30T08:00:00', reason: 'Queimado', comments: 'x' }],
        }]);
        expect(mockRpc).toHaveBeenCalledWith('fn_units_assets_tags_daily_availability', { p_system_parent_id: 9, p_asset_tag_id: 3, p_month: '2026-12-01' });
    });

    it('lança o erro do banco em vez de devolver lista vazia', async () => {
        mockRpc.mockResolvedValue({ data: null, error: new Error('Sem permissão') });
        await expect(dailyAvailabilityService.getDailyAvailability('9', '3', '2026-12')).rejects.toThrow('Sem permissão');
    });
});
