import type { DailyScheduleTeam } from './dailyScheduleService';
import { availabilityOf, type AvailabilityByTeam } from './dailyScheduleAvailability';

const AVAILABILITY_RANK = { available: 0, unavailable: 1, unknown: 2 };

const byLeaderName = (a: DailyScheduleTeam, b: DailyScheduleTeam) =>
    a.leaderName.localeCompare(b.leaderName, 'pt-BR', { sensitivity: 'base' })
    || a.code.localeCompare(b.code, 'pt-BR', { sensitivity: 'base' });

/**
 * Ordem de exibição das colunas de líderes na programação diária: primeiro quem tem OS
 * programada, depois quem não tem. Entre os sem OS: disponíveis, indisponíveis e
 * sem informação. Depois, ordem alfabética pelo nome do líder (desempate pelo código da
 * equipe). Não altera a lista de origem.
 */
export const sortTeamsByScheduledLoad = (
    teams: DailyScheduleTeam[],
    columns: Record<string, unknown[] | undefined>,
    availability: AvailabilityByTeam = {},
): DailyScheduleTeam[] => {
    const hasOrders = (t: DailyScheduleTeam) => (columns[t.id]?.length ?? 0) > 0;
    const rank = (t: DailyScheduleTeam) => (hasOrders(t) ? 0 : AVAILABILITY_RANK[availabilityOf(availability, t.teamId).status]);
    return [...teams].sort((a, b) => Number(hasOrders(b)) - Number(hasOrders(a)) || rank(a) - rank(b) || byLeaderName(a, b));
};
