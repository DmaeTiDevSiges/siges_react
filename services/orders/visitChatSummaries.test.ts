let mockRows: any[] = [];
let mockError: Error | null = null;
jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => {
            let ids: string[] = [];
            const q: any = { select: () => q, order: () => q, in: (_c: string, v: string[]) => { ids = v; return q; } };
            q.range = async (from: number, to: number) => ({ data: mockError ? null : mockRows.filter(r => ids.includes(String(r.ov_id))).slice(from, to + 1), error: mockError });
            return q;
        },
    },
}));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => '' }));

import { visitChatService } from './visitChatService';

beforeEach(() => { mockRows = []; mockError = null; });

it('conta por visita; excluídas e de outra OS (visita transferida) ficam fora', async () => {
    mockRows = [
        { ov_id: 1, o_id: null }, { ov_id: 1, o_id: 7 }, { ov_id: 1, o_id: 6 }, { ov_id: 1, o_id: null, is_deleted: true },
        { ov_id: 2, o_id: 6 },
    ];
    expect(await visitChatService.getVisitChatSummaries([{ id: '1', oId: '7' }, { id: '2', oId: '8' }, { id: '3', oId: '9' }])).toEqual({ 1: { messages: 2 } });
});

it('passa do limite de 1000 linhas por resposta', async () => {
    mockRows = [...Array.from({ length: 1000 }, () => ({ ov_id: 1, o_id: null })), { ov_id: 2, o_id: null }];
    expect(await visitChatService.getVisitChatSummaries([{ id: '1' }, { id: '2' }])).toEqual({ 1: { messages: 1000 }, 2: { messages: 1 } });
});

it('erro da consulta é lançado', async () => {
    mockError = new Error('x');
    await expect(visitChatService.getVisitChatSummaries([{ id: '1' }])).rejects.toThrow('x');
});
