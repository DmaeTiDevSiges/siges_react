import { availabilityOf, type AvailabilityByTeam, type ShiftType } from './dailyScheduleAvailability';

/**
 * O clique deixaria sem turno uma equipe com OS no dia? (o banco também recusa).
 * Sem disponibilidade carregada devolve false: quem decide é o banco.
 */
export const removesLastShiftWithOrders = ({ teamId, shift, active, availability, teams, columns }: {
    teamId: string;
    shift: ShiftType;
    active: boolean;
    availability: AvailabilityByTeam;
    /** Colunas do quadro: a mesma equipe pode ter uma por líder. */
    teams: Array<{ id: string; teamId: string }>;
    columns: Record<string, unknown[]>;
}): boolean => {
    if (active) return false;
    const current = availabilityOf(availability, teamId);
    if (current.status !== 'available' || current.shifts.some(s => s !== shift)) return false;
    return teams.some(t => t.teamId === teamId && (columns[t.id]?.length ?? 0) > 0);
};

/** O banco recusou a programação porque a equipe está sem turno no dia (migration 20261216)? */
export const isShiftRuleRejection = (err: unknown): boolean =>
    String((err as { message?: unknown } | undefined)?.message ?? '').includes('está sem turno em');
