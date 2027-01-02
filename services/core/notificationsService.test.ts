const USER = { data: { id: 7 }, error: null };
let userResult: unknown = USER;
let listResult: unknown;
jest.mock('./supabase', () => ({
    supabase: {
        from: (table: string) => {
            const query: any = {
                select: () => query,
                eq: () => query,
                order: () => query,
                range: () => query,
                maybeSingle: async () => userResult,
                then: (resolve: (value: unknown) => void) => resolve(table === 'users' ? userResult : listResult),
            };
            return query;
        },
    },
}));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => '' }));

import { notificationsService } from './notificationsService';

const failure = { message: 'sem conexão' };
beforeEach(() => { userResult = USER; });

it('devolve a contagem, inclusive zero', async () => {
    listResult = { count: 3, error: null };
    await expect(notificationsService.getNotificationsCount('u')).resolves.toBe(3);
    listResult = { count: 0, error: null };
    await expect(notificationsService.getNotificationsCount('u')).resolves.toBe(0);
});

it.each([
    ['consulta com erro', { count: null, data: null, error: failure }],
    ['resposta sem contagem', { count: null, data: null, error: null }],
])('contagem: %s lança erro em vez de devolver zero', async (_name, result) => {
    listResult = result;
    await expect(notificationsService.getNotificationsCount('u')).rejects.toBeDefined();
});

it('lista com erro lança em vez de devolver vazia', async () => {
    listResult = { data: null, error: failure };
    await expect(notificationsService.getNotifications(0, 10, 'u')).rejects.toBe(failure);
});

it('falha ao buscar o usuário também lança', async () => {
    userResult = { data: null, error: failure };
    await expect(notificationsService.getNotificationsCount('u')).rejects.toBe(failure);
    await expect(notificationsService.getNotifications(0, 10, 'u')).rejects.toBe(failure);
});
