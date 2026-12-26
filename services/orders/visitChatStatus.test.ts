const mockRows: Record<string, any> = {};
jest.mock('../core/supabase', () => {
    const query = (table: string) => {
        const q: any = {};
        for (const m of ['select', 'eq', 'order', 'limit', 'update']) q[m] = () => q;
        q.single = q.maybeSingle = async () => ({ data: mockRows[table] ?? null, error: null });
        q.then = (resolve: any) => resolve({ data: null, error: null });
        return q;
    };
    return { supabase: { from: query } };
});

jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => '' }));

import { visitChatService } from './visitChatService';

const load = (creator: number | null, firstSender: number | null) => {
    mockRows.orders_visits = { chat_status: 'open', chat_created_user_id: creator };
    mockRows.orders_visits_chat = firstSender ? { user_id: firstSender } : null;
    mockRows.users = { name_short: 'Tiago' };
    return visitChatService.getVisitChatStatus('9');
};

it('dono igual ao autor da primeira mensagem: aberta', async () => {
    expect(await load(1, 1)).toMatchObject({ chatOwnerName: 'Tiago', chatReopened: false });
});

it('dono diferente do autor da primeira mensagem: reaberta', async () => {
    expect(await load(2, 1)).toMatchObject({ chatOwnerName: 'Tiago', chatReopened: true });
});

it('sem dono gravado: vale quem mandou a primeira mensagem', async () => {
    expect(await load(null, 1)).toMatchObject({ chatCreatedUserId: '1', chatReopened: false });
});

it('chat sem mensagens: ninguém abriu', async () => {
    expect(await load(null, null)).toMatchObject({ chatCreatedUserId: null, chatOwnerName: null, chatReopened: false });
});
