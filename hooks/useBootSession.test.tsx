import { act, renderHook } from '@testing-library/react';
import { useBootSession } from './useBootSession';

let storedId: string | null;
jest.mock('../services/core/supabase', () => ({ readStoredSessionUserId: () => Promise.resolve(storedId) }));

const start = async () => {
    const hook = renderHook(({ loading }) => useBootSession(loading), { initialProps: { loading: true } });
    expect(hook.result.current).toBe('checking');
    await act(async () => {});
    return hook;
};

describe('useBootSession', () => {
    it('reconhece o login salvo enquanto a verificação roda', async () => {
        storedId = 'uuid';
        expect((await start()).result.current).toBe('saved');
    });

    it('sem login salvo, não pede a splash', async () => {
        storedId = null;
        expect((await start()).result.current).toBe('none');
    });

    it('vale só para a abertura: um novo login sem recarregar não conta', async () => {
        storedId = 'uuid';
        const { result, rerender } = await start();
        await act(async () => { rerender({ loading: false }); });
        await act(async () => { rerender({ loading: true }); });
        expect(result.current).toBe('none');
    });
});
