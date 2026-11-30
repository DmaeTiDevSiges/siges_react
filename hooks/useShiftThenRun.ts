import { useCallback, useRef } from 'react';
import type { ShiftType } from '../services/orders/dailyScheduleAvailability';

/**
 * Lança o turno da equipe e só então programa. Não executa se o turno falhar ou se o
 * dia/contrato (`scopeKey`) mudar durante a gravação; clique repetido é ignorado.
 * `run` roda depois da gravação: deve ler o estado atual (por ref), não o do clique.
 */
export const useShiftThenRun = (
    toggleShift: (teamId: string, shift: ShiftType, active: boolean) => Promise<boolean>,
    scopeKey: string,
) => {
    const scope = useRef(scopeKey);
    scope.current = scopeKey;
    const busy = useRef(false);

    return useCallback(async (teamId: string, shift: ShiftType, run: () => void): Promise<void> => {
        if (busy.current) return;
        busy.current = true;
        const startedIn = scope.current;
        try {
            if (await toggleShift(teamId, shift, true) && scope.current === startedIn) run();
        } finally {
            busy.current = false;
        }
    }, [toggleShift]);
};
