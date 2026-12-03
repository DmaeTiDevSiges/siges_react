import { READ_DEADLINE_MS, withDeadline } from './deadline';

const after = <T>(ms: number, value: T) => new Promise<T>(r => setTimeout(() => r(value), ms));
const failAfter = (ms: number, error: Error) => new Promise<never>((_r, j) => setTimeout(() => j(error), ms));

describe('withDeadline', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('servidor responde dentro do prazo', async () => {
        const fallback = jest.fn(async () => 'cópia');
        const p = withDeadline(() => after(100, 'servidor'), fallback);
        await jest.advanceTimersByTimeAsync(100);
        expect(await p).toBe('servidor');
        await jest.advanceTimersByTimeAsync(READ_DEADLINE_MS);
        expect(fallback).not.toHaveBeenCalled();
    });

    it('prazo estoura com cópia', async () => {
        const onLate = jest.fn();
        const served = jest.fn();
        const p = withDeadline(() => after(5000, 'servidor').then(v => { served(); return v; }), async () => 'cópia', undefined, onLate);
        await jest.advanceTimersByTimeAsync(2000);
        expect(await p).toBe('cópia');
        expect(onLate).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(3000);
        expect(served).toHaveBeenCalled();
    });

    it('prazo estoura sem cópia: espera o servidor', async () => {
        const p = withDeadline(() => after(5000, 'servidor'), async () => undefined);
        await jest.advanceTimersByTimeAsync(5000);
        expect(await p).toBe('servidor');
    });

    it.each([[[]], [null]])('cópia vazia é cópia (%p)', async empty => {
        const p = withDeadline<any>(() => after(5000, 'servidor'), async () => empty);
        await jest.advanceTimersByTimeAsync(2000);
        expect(await p).toEqual(empty);
    });

    it('erro dentro do prazo sobe', async () => {
        const p = expect(withDeadline(() => failAfter(100, new Error('negado')), async () => 'cópia')).rejects.toThrow('negado');
        await jest.advanceTimersByTimeAsync(100);
        await p;
    });

    it('erro depois do prazo fica com a cópia', async () => {
        const p = withDeadline<string>(() => failAfter(5000, new Error('caiu')), async () => 'cópia');
        await jest.advanceTimersByTimeAsync(6000);
        expect(await p).toBe('cópia');
    });

    it('cópia que falha ao ler: vale o servidor', async () => {
        const p = withDeadline(() => after(5000, 'servidor'), async () => { throw new Error('ilegível'); });
        await jest.advanceTimersByTimeAsync(5000);
        expect(await p).toBe('servidor');
    });
});
