import { liveRead, markDeviceWrite, usesDeadline } from './liveRead';
import { cacheKey, type ReadCacheDeps } from './readCache';
import { createMemoryStore } from './store/memoryStore';
import { OFFLINE_COLLECTIONS } from './store/offlineStore';

const setup = async (copy?: string) => {
    const store = createMemoryStore();
    const state = { online: true };
    const deps: ReadCacheDeps = { store, isOnline: () => state.online, failureCount: () => 0 };
    if (copy !== undefined) await store.put(OFFLINE_COLLECTIONS.reads, cacheKey('getX', ['1']), { value: copy, savedAt: 1 });
    const cached = async () => (await store.get<{ value: string }>(OFFLINE_COLLECTIONS.reads, cacheKey('getX', ['1'])))?.value;
    return { deps, state, cached };
};
const slow = () => new Promise<string>(r => setTimeout(() => r('novo'), 5000));
const read = (deps: ReadCacheDeps, fetcher: () => Promise<string>, hasPending = () => false) =>
    liveRead(deps, 'getX', ['1'], fetcher, hasPending);

describe('liveRead', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const lateRead = async (during: () => void = () => {}, hasPending = () => false) => {
        const ctx = await setup('cópia');
        const p = read(ctx.deps, slow, hasPending);
        await jest.advanceTimersByTimeAsync(2000);
        expect(await p).toBe('cópia');
        during();
        await jest.advanceTimersByTimeAsync(3000);
        return ctx.cached();
    };

    it('servidor lento com cópia: devolve a cópia e depois atualiza o aparelho', async () => {
        expect(await lateRead()).toBe('novo');
    });

    it('gravação durante a leitura atrasada: não sobrescreve', async () => {
        expect(await lateRead(markDeviceWrite)).toBe('cópia');
    });

    it('operação pendente: não sobrescreve', async () => {
        expect(await lateRead(undefined, () => true)).toBe('cópia');
    });

    it('resposta no prazo com gravação no meio grava como hoje', async () => {
        const { deps, cached } = await setup('cópia');
        const p = read(deps, () => new Promise(r => setTimeout(() => r('novo'), 100)));
        markDeviceWrite();
        await jest.advanceTimersByTimeAsync(100);
        expect(await p).toBe('novo');
        await jest.advanceTimersByTimeAsync(1);
        expect(await cached()).toBe('novo');
    });

    it('sem cópia espera o servidor', async () => {
        const { deps } = await setup();
        const p = read(deps, slow);
        await jest.advanceTimersByTimeAsync(5000);
        expect(await p).toBe('novo');
    });

    it('sem conexão devolve a cópia', async () => {
        const { deps, state } = await setup('cópia');
        state.online = false;
        const fetcher = jest.fn(slow);
        expect(await read(deps, fetcher)).toBe('cópia');
        expect(fetcher).not.toHaveBeenCalled();
    });

    it('erro de permissão no prazo sobe', async () => {
        const { deps } = await setup('cópia');
        await expect(read(deps, async () => { throw new Error('negado'); })).rejects.toThrow('negado');
    });

    it('quais leituras têm prazo', () => {
        expect(usesDeadline('getOrderVisitAssets')).toBe(true);
        expect(usesDeadline('getUserPermissions')).toBe(false);
        expect(usesDeadline('getUsers')).toBe(false);
    });
});
