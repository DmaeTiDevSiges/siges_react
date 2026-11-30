import { act, renderHook } from '@testing-library/react';

let mockNetwork: (s: { isConnected: boolean }) => void;
let mockSync: (s: any) => void;
jest.mock('../services/core/networkService', () => ({
    networkService: { isConnected: () => true, subscribe: (l: any) => { mockNetwork = l; return () => {}; } },
}));
jest.mock('../services/offline/offlineSync', () => ({
    getOfflineSyncState: () => ({ lastSyncAt: 1 }),
    subscribeOfflineSync: (l: any) => { mockSync = l; l({ lastSyncAt: 1, lastResult: { sent: 1 } }); return () => {}; },
}));

import { useReloadAfterSync } from './useReloadAfterSync';

const setup = () => {
    const reload = jest.fn();
    renderHook(() => useReloadAfterSync(reload));
    return reload;
};

describe('useReloadAfterSync', () => {
    it('não recarrega ao abrir a tela', () => {
        const reload = setup();
        act(() => mockNetwork({ isConnected: true }));
        expect(reload).not.toHaveBeenCalled();
    });

    it('recarrega quando a conexão volta', () => {
        const reload = setup();
        act(() => mockNetwork({ isConnected: false }));
        expect(reload).not.toHaveBeenCalled();
        act(() => mockNetwork({ isConnected: true }));
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('recarrega uma vez por rodada que enviou algo', () => {
        const reload = setup();
        act(() => mockSync({ lastSyncAt: 2, lastResult: { sent: 0 } }));
        expect(reload).not.toHaveBeenCalled();
        act(() => mockSync({ lastSyncAt: 3, lastResult: { sent: 2 } }));
        act(() => mockSync({ lastSyncAt: 3, lastResult: { sent: 2 } }));
        expect(reload).toHaveBeenCalledTimes(1);
    });
});
