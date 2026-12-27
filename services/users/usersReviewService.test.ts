const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (p: string, n: string) => `${p}/${n}` }));

import { usersReviewService as service } from './usersReviewService';

beforeEach(() => mockRpc.mockReset());

const ROW = {
    user_id: 7, user_uuid: 'uu', name: 'Ana', img_file_path: 'p', img_file_name: 'n.png', status_id: 2, is_team_leader: true,
    is_admin: false, is_self: false, in_visit: false, team_id: 1, home_team_id: 2, home_team_name: 'Eq 2', vehicle_id: 5,
    vehicle_label: 'ABC - Fiat', vehicle_shared_with: ['Caio'], has_no_vehicle: false, mobile: '51999998888', work_regime: '12X36',
    shift_reference_date: '2026-12-01', shift_start: '07:00:00', shift_end: '19:00:00', missing: ['MOBILE'], is_confirmed: false,
    confirmed_at: null, confirmed_by_name: null, version: 'v1', has_no_mobile: true,
};

it('getBoard junta equipes e pessoas', async () => {
    mockRpc.mockImplementation(async (fn: string) => ({
        data: fn === 'fn_users_review_teams' ? [{ team_id: 1, code: 'E1', name: 'Eq 1', is_available: true }] : [ROW], error: null,
    }));
    const board = await service.getBoard('100');
    expect(mockRpc).toHaveBeenCalledWith('fn_users_review_board', { p_company_id: 100 });
    expect(mockRpc).toHaveBeenCalledWith('fn_users_review_teams', { p_company_id: 100 });
    expect(board.teams).toEqual([{ id: '1', code: 'E1', name: 'Eq 1', isAvailable: true }]);
    expect(board.people[0]).toMatchObject({
        id: '7', uuid: 'uu', name: 'Ana', avatarUrl: 'p/n.png', teamId: '1', homeTeamId: '2', homeTeamName: 'Eq 2', vehicleId: '5',
        vehicleSharedWith: ['Caio'], workRegime: '12X36', missing: ['MOBILE'], isTeamLeader: true, version: 'v1', hasNoMobile: true,
    });
});

it('sem empresa, usa a de quem está logado', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    await service.getBoard();
    expect(mockRpc).toHaveBeenCalledWith('fn_users_review_board', { p_company_id: null });
});

it('save envia os números e nulo sem veículo', async () => {
    mockRpc.mockResolvedValue({ data: 'v2', error: null });
    await expect(service.save('7', { teamId: '1', vehicleId: null, hasNoVehicle: true, hasNoMobile: true, workRegime: 'SEG_SEX', shiftReferenceDate: null, shiftStart: '08:00', shiftEnd: '' }, 'v1')).resolves.toBe('v2');
    expect(mockRpc).toHaveBeenCalledWith('fn_users_review_save', {
        p_user_id: 7, p_team_id: 1, p_vehicle_id: null, p_has_no_vehicle: true, p_work_regime: 'SEG_SEX',
        p_shift_reference_date: null, p_shift_start: '08:00', p_shift_end: null, p_has_no_mobile: true, p_version: 'v1',
    });
});

it('move, inactivate, activate e confirm', async () => {
    mockRpc.mockResolvedValue({ data: 'v2', error: null });
    await expect(service.move('7', '2', 'v1')).resolves.toBe('v2');
    expect(mockRpc).toHaveBeenLastCalledWith('fn_users_review_move', { p_user_id: 7, p_team_id: 2, p_version: 'v1' });
    await service.inactivate('7');
    expect(mockRpc).toHaveBeenLastCalledWith('fn_users_review_inactivate', { p_user_id: 7 });
    mockRpc.mockResolvedValue({ data: ['MOBILE'], error: null });
    await expect(service.activate('7')).resolves.toEqual(['MOBILE']);
    mockRpc.mockResolvedValue({ data: [{ user_id: 7, is_confirmed: true, missing: [] }], error: null });
    await expect(service.confirm(['7'])).resolves.toEqual([{ userId: '7', isConfirmed: true, missing: [] }]);
    expect(mockRpc).toHaveBeenLastCalledWith('fn_users_review_confirm', { p_user_ids: [7] });
});

it.each([
    ['getBoard', () => service.getBoard()], ['move', () => service.move('7', '2', 'v1')], ['inactivate', () => service.inactivate('7')],
    ['activate', () => service.activate('7')], ['confirm', () => service.confirm(['7'])],
])('%s: a mensagem do banco chega à tela', async (_name, call) => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'A pessoa está com uma visita em andamento.' } });
    await expect(call()).rejects.toThrow('A pessoa está com uma visita em andamento.');
});
