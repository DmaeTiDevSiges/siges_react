import { useEffect, useRef } from 'react';
import { networkService } from '../services/core/networkService';
import { getOfflineSyncState, subscribeOfflineSync } from '../services/offline/offlineSync';

/**
 * Chama `reload` quando a conexão volta e quando a fila termina de enviar algo:
 * a tela que ficou aberta passa a mostrar os dados do servidor.
 */
export const useReloadAfterSync = (reload: () => void): void => {
    const latest = useRef(reload);
    latest.current = reload;

    useEffect(() => {
        let connected = networkService.isConnected();
        let seen = getOfflineSyncState().lastSyncAt;
        const offNetwork = networkService.subscribe(s => {
            const back = s.isConnected && !connected;
            connected = s.isConnected;
            if (back) latest.current();
        });
        const offSync = subscribeOfflineSync(s => {
            if (s.lastSyncAt === seen) return;
            seen = s.lastSyncAt;
            if (s.lastResult?.sent) latest.current();
        });
        return () => {
            offNetwork();
            offSync();
        };
    }, []);
};
