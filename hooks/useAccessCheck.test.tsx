import { act, renderHook } from '@testing-library/react';

const mockGetMyStatusId = jest.fn();
let mockNetworkCb: ((s: { isConnected: boolean }) => void) | null = null;
jest.mock('../services/dataService', () => ({ dataService: { getMyStatusId: () => mockGetMyStatusId() } }));
jest.mock('../services/core/networkService', () => ({
    networkService: { subscribe: (cb: (s: { isConnected: boolean }) => void) => { mockNetworkCb = cb; return () => { mockNetworkCb = null; }; } },
}));

import { isAccessSuspended, markAccessSuspended } from '../services/core/accessSuspension';
import { useAccessCheck } from './useAccessCheck';

const comeBack = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
const network = (isConnected: boolean) => act(async () => { mockNetworkCb?.({ isConnected }); });
const setup = (statusId: number | undefined = 2, userUuid: string | undefined = 'u1') => {
    const onChange = jest.fn();
    const hook = renderHook((p: { statusId?: number; userUuid?: string }) => useAccessCheck({ ...p, onChange }), { initialProps: { statusId, userUuid } });
    return { onChange, ...hook };
};

describe('useAccessCheck', () => {
    let now = 1_000_000;
    beforeEach(() => { mockGetMyStatusId.mockReset(); localStorage.clear(); now += 1_000_000; jest.spyOn(Date, 'now').mockImplementation(() => now); });
    afterEach(() => jest.restoreAllMocks());

    it('situação mudou enquanto o app estava em segundo plano: avisa', async () => {
        mockGetMyStatusId.mockResolvedValue(3);
        const { onChange } = setup();
        await comeBack();
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it.each([['igual', 2], ['desconhecida', null]])('situação %s não avisa', async (_n, value) => {
        mockGetMyStatusId.mockResolvedValue(value);
        const { onChange } = setup();
        await comeBack();
        expect(mockGetMyStatusId).toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('erro na conferência não avisa nem quebra', async () => {
        mockGetMyStatusId.mockRejectedValue(new Error('rede'));
        const { onChange } = setup();
        await comeBack();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('dois retornos em 30 s fazem uma consulta; depois confere de novo', async () => {
        mockGetMyStatusId.mockResolvedValue(2);
        setup();
        await comeBack();
        now += 29_000;
        await comeBack();
        expect(mockGetMyStatusId).toHaveBeenCalledTimes(1);
        now += 2_000;
        await comeBack();
        expect(mockGetMyStatusId).toHaveBeenCalledTimes(2);
    });

    it('conferência sem resposta não gasta o intervalo: ao reconectar confere na hora', async () => {
        mockGetMyStatusId.mockResolvedValueOnce(null).mockResolvedValueOnce(3);
        const { onChange } = setup();
        await comeBack();
        await network(false);
        expect(mockGetMyStatusId).toHaveBeenCalledTimes(1);
        await network(true);
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('sem usuário não consulta', async () => {
        renderHook(() => useAccessCheck({ onChange: jest.fn() }));
        await comeBack();
        expect(mockGetMyStatusId).not.toHaveBeenCalled();
    });

    it('usuário com acesso carregado limpa a marca antiga; suspenso mantém', () => {
        markAccessSuspended();
        const { rerender } = setup(3);
        expect(isAccessSuspended()).toBe(true);
        rerender({ statusId: 2, userUuid: 'u1' });
        expect(isAccessSuspended()).toBe(false);
    });
});
