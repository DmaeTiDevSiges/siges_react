import { useEffect, useRef, useState } from 'react';
import { getOfflineSyncState, subscribeOfflineSync } from '../services/offline/offlineSync';

const hasPendingStart = (starters: string[], userUuid?: string) => !!userUuid && starters.includes(userUuid);

/**
 * Segura a tela de acesso suspenso enquanto o início de uma visita, feito sem
 * internet, não chega ao servidor: até lá o cadastro diz que não há visita e a
 * tela interromperia o trabalho. Depois do envio, relê o cadastro e só então solta.
 */
export const useSuspensionHold = (userUuid: string | undefined, reloadUser: () => Promise<void> | void): boolean => {
    const [isPending, setIsPending] = useState(() => hasPendingStart(getOfflineSyncState().pendingVisitStarters, userUuid));
    const [isHeld, setIsHeld] = useState(isPending);
    const reload = useRef(reloadUser);
    reload.current = reloadUser;

    useEffect(
        () => subscribeOfflineSync(s => setIsPending(hasPendingStart(s.pendingVisitStarters, userUuid))),
        [userUuid],
    );

    useEffect(() => {
        if (isPending) {
            setIsHeld(true);
            return;
        }
        if (!isHeld) return;
        let isActive = true;
        Promise.resolve(reload.current())
            .catch(() => undefined)
            .then(() => {
                if (isActive) setIsHeld(false);
            });
        return () => {
            isActive = false;
        };
    }, [isPending, isHeld]);

    return isPending || isHeld;
};
