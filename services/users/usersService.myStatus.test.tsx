const mockEq = jest.fn();
const mockUid = jest.fn();
jest.mock('../core/supabase', () => ({
    supabase: { from: () => ({ select: () => ({ eq: (...a: unknown[]) => ({ maybeSingle: () => mockEq(...a) }) }) }) },
    readStoredSessionUserId: () => mockUid(),
}));

import { usersService } from './usersService';

describe('getMyStatusId', () => {
    beforeEach(() => { mockEq.mockReset(); mockUid.mockReset().mockResolvedValue('u1'); });

    it('devolve a situação de quem está na sessão', async () => {
        mockEq.mockResolvedValue({ data: { status_id: 3 }, error: null });
        expect(await usersService.getMyStatusId()).toBe(3);
        expect(mockEq).toHaveBeenCalledWith('uuid', 'u1');
    });

    it('erro, cadastro não encontrado ou sem sessão: null, nunca uma situação', async () => {
        mockEq.mockResolvedValueOnce({ data: null, error: { message: 'x' } }).mockResolvedValueOnce({ data: null, error: null });
        expect(await usersService.getMyStatusId()).toBeNull();
        expect(await usersService.getMyStatusId()).toBeNull();
        mockUid.mockResolvedValue(null);
        expect(await usersService.getMyStatusId()).toBeNull();
        expect(mockEq).toHaveBeenCalledTimes(2);
    });
});
