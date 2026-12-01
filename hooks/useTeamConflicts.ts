import { useQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import type { OrderVisit, OrderVisitTeam } from '../types';

/**
 * Membros da equipe que também estão em OUTRA visita em aberto (vínculos duplicados).
 * Só consulta quando a visita está em aberto. Retorna userId → máscaras das outras visitas.
 */
export const useTeamConflicts = (visit: Pick<OrderVisit, 'id' | 'ovStatusId'>, team: OrderVisitTeam[]) => {
    const userIds = team.map(m => String(m.userId)).sort();
    const enabled = Number(visit.ovStatusId) === 1 && userIds.length > 0;
    const { data } = useQuery({
        queryKey: ['visit-team-conflicts', String(visit.id), userIds.join(',')],
        queryFn: () => dataService.getOpenVisitConflicts(userIds, String(visit.id)),
        enabled,
        staleTime: 60_000,
    });
    return (userId: string): string | undefined => {
        const list = data?.[String(userId)];
        return list?.length ? list.map(c => c.mask).join(', ') : undefined;
    };
};
