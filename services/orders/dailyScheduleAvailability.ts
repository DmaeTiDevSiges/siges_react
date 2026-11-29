// Disponibilidade das equipes no dia da Programação (calendário da tela Ociosidade).
export type ShiftType = 'TN' | 'TE';

export interface TeamDayAvailabilityRow {
    teamId: string;
    shifts: ShiftType[];
    /** O departamento tem alguma marcação no mês. */
    monthFilled: boolean;
}

export type TeamAvailability =
    | { status: 'available'; shifts: ShiftType[] }
    | { status: 'unavailable' }
    | { status: 'unknown' };

/** Chave: cfg_teams.id. Só equipes avaliáveis vêm na resposta. */
export type AvailabilityByTeam = Record<string, TeamAvailability>;

const UNKNOWN: TeamAvailability = { status: 'unknown' };

const toAvailability = ({ shifts, monthFilled }: TeamDayAvailabilityRow): TeamAvailability => {
    if (shifts.length > 0) return { status: 'available', shifts };
    return monthFilled ? { status: 'unavailable' } : UNKNOWN;
};

export const toAvailabilityByTeam = (rows: TeamDayAvailabilityRow[]): AvailabilityByTeam =>
    Object.fromEntries(rows.map(row => [row.teamId, toAvailability(row)]));

export const availabilityOf = (map: AvailabilityByTeam, teamId: string): TeamAvailability => map[teamId] ?? UNKNOWN;
