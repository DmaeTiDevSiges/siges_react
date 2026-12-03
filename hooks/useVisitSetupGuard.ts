import { useQuery, type QueryClient } from '@tanstack/react-query';
import { dataService } from '../services/dataService';

const setupQuery = (visitId: string) => ({
    queryKey: ['visit-setup', visitId],
    queryFn: () => dataService.getVisitSetupConfirmation(visitId),
    retry: false,
});

/** Lê a confirmação junto com a visita, para a tela não esperar uma segunda ida ao servidor. */
export const prefetchVisitSetup = (client: QueryClient, visitId: string): Promise<void> =>
    client.prefetchQuery(setupQuery(visitId));

/** Já gravado: libera a visita na hora, sem reler. */
export const markVisitSetupConfirmed = (client: QueryClient, visitId: string, userId: string): void => {
    client.setQueryData(['visit-setup', visitId], { confirmedAt: new Date().toISOString(), confirmedBy: userId });
};

interface GuardVisit {
    id: string;
    ovTeamLeadId?: string;
    ovStatusId?: number | string;
    isFiled?: boolean;
}

/**
 * O líder de uma visita em andamento só entra nela depois de confirmar equipe e
 * transporte (VisitSetupWizard). Os demais usuários e visitas encerradas/arquivadas
 * não passam por isso. Se a confirmação não puder ser lida (sem rede e sem cópia no
 * aparelho), não trava o líder em campo.
 */
export const useVisitSetupGuard = (
    visit: GuardVisit | null | undefined,
    currentUserId?: string,
): { needsSetup: boolean; loading: boolean } => {
    const applies = !!visit && !!currentUserId
        && String(visit.ovTeamLeadId ?? '') === String(currentUserId)
        && Number(visit.ovStatusId) === 1
        && !visit.isFiled;

    const query = useQuery({
        ...setupQuery(String(visit?.id ?? '')),
        enabled: applies,
    });

    if (!applies) return { needsSetup: false, loading: false };
    if (query.isLoading) return { needsSetup: false, loading: true };
    return { needsSetup: !query.isError && !!query.data && query.data.confirmedAt === null, loading: false };
};
