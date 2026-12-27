import { act, renderHook, waitFor } from '@testing-library/react';

jest.mock('../services/core/supabase', () => ({
    supabase: { auth: { getSession: async () => ({ data: { session: null }, error: null }) } },
    readStoredSessionUserId: async () => null,
}));

import { getOutbox, initOfflineSync } from '../services/offline/offlineSync';
import { useSuspensionHold } from './useSuspensionHold';

const enqueue = (method: string) => getOutbox()!.enqueue({ method, args: ['1'], userUuid: 'u1', visitId: 'tmp:abc' });
const clear = async () => { for (const op of await getOutbox()!.list()) await getOutbox()!.remove(op.id); };

describe('useSuspensionHold', () => {
    beforeAll(() => initOfflineSync({}));
    beforeEach(() => act(clear));

    it('fila vazia ou com outras alterações não segura', async () => {
        const { result } = renderHook(() => useSuspensionHold('u1', jest.fn()));
        expect(result.current).toBe(false);
        await act(async () => { await enqueue('updateVehicleKm'); });
        expect(result.current).toBe(false);
    });

    it('segura até o início da visita chegar e o cadastro ser relido', async () => {
        let finish = () => {};
        const reload = jest.fn(() => new Promise<void>(r => { finish = r; }));
        const { result } = renderHook(() => useSuspensionHold('u1', reload));
        await act(async () => { await enqueue('startOrderVisit'); });
        expect(result.current).toBe(true);
        expect(reload).not.toHaveBeenCalled();
        await act(clear);
        await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
        expect(result.current).toBe(true);
        await act(async () => { finish(); });
        expect(result.current).toBe(false);
    });

    it('visita de outra pessoa na fila do mesmo aparelho não segura', async () => {
        const { result } = renderHook(() => useSuspensionHold('u2', jest.fn()));
        await act(async () => { await enqueue('startOrderVisit'); });
        expect(result.current).toBe(false);
    });

    it('início recusado pelo servidor deixa de segurar, mas continua na fila', async () => {
        const { result } = renderHook(() => useSuspensionHold('u1', async () => {}));
        await act(async () => { const op = await enqueue('startOrderVisit'); await getOutbox()!.update(op.id, { status: 'error' }); });
        await waitFor(() => expect(result.current).toBe(false));
        expect(await getOutbox()!.list()).toHaveLength(1);
    });
});
