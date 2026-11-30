import { act, renderHook } from '@testing-library/react';
import { useShiftThenRun } from './useShiftThenRun';

const deferred = () => {
    let resolve: (v: boolean) => void = () => {};
    const promise = new Promise<boolean>(r => { resolve = r; });
    return { promise, resolve };
};

describe('useShiftThenRun', () => {
    it('grava o turno e depois executa uma vez', async () => {
        const toggle = jest.fn().mockResolvedValue(true);
        const run = jest.fn();
        const { result } = renderHook(() => useShiftThenRun(toggle, 'c:d'));
        await act(() => result.current('2', 'TN', run));
        expect(toggle).toHaveBeenCalledWith('2', 'TN', true);
        expect(run).toHaveBeenCalledTimes(1);
    });

    it('falha no turno não executa', async () => {
        const run = jest.fn();
        const { result } = renderHook(() => useShiftThenRun(jest.fn().mockResolvedValue(false), 'c:d'));
        await act(() => result.current('2', 'TN', run));
        expect(run).not.toHaveBeenCalled();
    });

    it('dia ou contrato trocado durante a gravação não executa', async () => {
        const saving = deferred();
        const run = jest.fn();
        const { result, rerender } = renderHook(({ scope }) => useShiftThenRun(() => saving.promise, scope), {
            initialProps: { scope: 'c:d1' },
        });
        let done: Promise<void> = Promise.resolve();
        act(() => { done = result.current('2', 'TN', run); });
        rerender({ scope: 'c:d2' });
        await act(async () => { saving.resolve(true); await done; });
        expect(run).not.toHaveBeenCalled();
    });

    it('clique repetido grava e executa uma vez', async () => {
        const saving = deferred();
        const toggle = jest.fn(() => saving.promise);
        const run = jest.fn();
        const { result } = renderHook(() => useShiftThenRun(toggle, 'c:d'));
        await act(async () => {
            const first = result.current('2', 'TN', run);
            const second = result.current('2', 'TE', run);
            saving.resolve(true);
            await Promise.all([first, second]);
        });
        expect(toggle).toHaveBeenCalledTimes(1);
        expect(run).toHaveBeenCalledTimes(1);
    });
});
