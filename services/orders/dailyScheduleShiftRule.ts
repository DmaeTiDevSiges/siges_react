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
