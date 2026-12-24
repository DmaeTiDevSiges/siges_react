const mockCalls: { table: string; op: string; arg?: any }[] = [];
let mockRow: any = null;
let mockError: unknown = null;

jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const q: any = {
                select: () => { mockCalls.push({ table, op: 'select' }); return q; },
                eq: (col: string, v: any) => { mockCalls.push({ table, op: 'eq', arg: [col, v] }); return q; },
                is: (col: string, v: any) => { mockCalls.push({ table, op: 'is', arg: [col, v] }); return q; },
                single: () => q,
                update: (p: any) => { mockCalls.push({ table, op: 'update', arg: p }); return q; },
                then: (ok: any, fail: any) => Promise.resolve({ data: mockRow, error: mockError }).then(ok, fail),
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

beforeEach(() => { mockCalls.length = 0; mockRow = null; mockError = null; });

describe('visitsService.getVisitSetupConfirmation', () => {
    it('visita sem confirmação devolve nulos', async () => {
        mockRow = { ov_setup_confirmed_at: null, ov_setup_confirmed_by: null };
        expect(await visitsService.getVisitSetupConfirmation('5')).toEqual({ confirmedAt: null, confirmedBy: null });
    });

    it('visita confirmada devolve data e usuário como texto', async () => {
        mockRow = { ov_setup_confirmed_at: '2026-12-02T08:00:00', ov_setup_confirmed_by: 9 };
        expect(await visitsService.getVisitSetupConfirmation('5')).toEqual({ confirmedAt: '2026-12-02T08:00:00', confirmedBy: '9' });
    });
});

describe('visitsService.confirmVisitSetup', () => {
    it.each([
        ['à noite, quando já é o dia seguinte em UTC', '2026-12-25T02:30:00Z', '2026-12-24T23:30:00'],
        ['logo após a meia-noite', '2026-12-25T03:15:00Z', '2026-12-25T00:15:00'],
    ])('grava a hora de São Paulo, sem fuso: %s', async (_name, now, expected) => {
        jest.useFakeTimers({ now: new Date(now), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
        try {
            await visitsService.confirmVisitSetup('5', '9');
        } finally {
            jest.useRealTimers();
        }
        const upd = mockCalls.find(c => c.op === 'update')!;
        expect(upd.arg.ov_setup_confirmed_at).toBe(expected);
    });

    it('grava o líder só se ainda não houver confirmação (idempotente)', async () => {
        await visitsService.confirmVisitSetup('5', '9');
        const upd = mockCalls.find(c => c.op === 'update')!;
        expect(upd.table).toBe('orders_visits');
        expect(upd.arg).toMatchObject({ ov_setup_confirmed_by: 9 });
        expect(typeof upd.arg.ov_setup_confirmed_at).toBe('string');
        expect(mockCalls).toContainEqual({ table: 'orders_visits', op: 'eq', arg: ['id', 5] });
        expect(mockCalls).toContainEqual({ table: 'orders_visits', op: 'is', arg: ['ov_setup_confirmed_at', null] });
    });

    it('relança erro do banco', async () => {
        mockError = { message: 'falhou' };
        await expect(visitsService.confirmVisitSetup('5', '9')).rejects.toBeTruthy();
    });
});
