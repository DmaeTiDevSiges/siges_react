import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { dataService } from '../services/dataService';
import { networkService } from '../services/core/networkService';
import { clearAccessSuspended } from '../services/core/accessSuspension';

const MIN_INTERVAL_MS = 30_000;

/**
 * Confere se a situação do usuário mudou ao voltar ao primeiro plano e ao
 * reconectar — o tempo real não entrega o que aconteceu com o app parado.
 */
export const useAccessCheck = ({ userUuid, statusId, onChange }: {
    userUuid?: string;
    statusId?: number;
    onChange: () => void;
}): void => {
    const latest = useRef({ statusId, onChange });
    latest.current = { statusId, onChange };
    const lastAnswerAt = useRef(0);

    useEffect(() => {
        if (userUuid && statusId !== undefined && statusId !== 3) clearAccessSuspended();
    }, [userUuid, statusId]);

    useEffect(() => {
        if (!userUuid) return;
        let isActive = true;
        let isRunning = false;
        lastAnswerAt.current = 0;

        const check = async () => {
            if (isRunning || Date.now() - lastAnswerAt.current < MIN_INTERVAL_MS) return;
            isRunning = true;
            try {
                const current = await dataService.getMyStatusId();
                if (!isActive || current === null) return;
                lastAnswerAt.current = Date.now();
                if (current !== latest.current.statusId) latest.current.onChange();
            } catch (e) {
                console.warn('[acesso] não foi possível conferir a situação:', e);
            } finally {
                isRunning = false;
            }
        };

        const onVisible = () => {
            if (document.visibilityState === 'visible') void check();
        };
        document.addEventListener('visibilitychange', onVisible);
        const stopNetwork = networkService.subscribe(s => {
            if (s.isConnected) void check();
        });
        const resume = Capacitor.isNativePlatform() ? App.addListener('resume', () => void check()) : null;

        return () => {
            isActive = false;
            document.removeEventListener('visibilitychange', onVisible);
            stopNetwork();
            resume?.then(l => l.remove()).catch(() => undefined);
        };
    }, [userUuid]);
};
