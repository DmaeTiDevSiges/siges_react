const mockGte = jest.fn();
jest.mock('../core/supabase', () => ({
    supabase: { from: () => ({ select: () => ({ gte: (...args: unknown[]) => mockGte(...args) }) }), auth: {} },
}));

import { usersService } from './usersService';

afterEach(() => jest.useRealTimers());

it('conectados: presença nos últimos 7 minutos, no horário de São Paulo', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-25T10:56:00Z') });
    mockGte.mockResolvedValue({ data: [{ user_id: 11 }], error: null });
    await expect(usersService.getOnlineUserIds()).resolves.toEqual(['11']);
    expect(mockGte).toHaveBeenCalledWith('last_online_at', '2026-12-25T07:49');
});

it('falha na consulta não vira lista vazia', async () => {
    mockGte.mockResolvedValue({ data: null, error: new Error('sem acesso') });
    await expect(usersService.getOnlineUserIds()).rejects.toThrow('sem acesso');
});
