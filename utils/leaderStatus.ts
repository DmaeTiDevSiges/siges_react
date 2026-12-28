export type LeaderStatus = 'available' | 'busy' | 'unavailable';

export const LEADER_STATUS_COLORS: Record<LeaderStatus, string> = {
    available: '#22C55E',
    busy: '#EF4444',
    unavailable: '#64748B',
};

export const LEADER_STATUS_LABELS: Record<LeaderStatus, string> = {
    available: 'Disponível',
    busy: 'Em visita',
    unavailable: 'Indisponível',
};

/** Em visita vem antes da disponibilidade: ao iniciar a visita, o banco grava `is_available = false`. */
export const getLeaderStatus = (user?: { isAvailable?: boolean; ovIdInProgress?: string | number | null } | null): LeaderStatus => {
    if (Number(user?.ovIdInProgress) > 0) return 'busy';
    return user?.isAvailable ? 'available' : 'unavailable';
};

/** Borda do avatar do líder, igual na lista e no mapa. `visitColor`: cor da visita selecionada dele. */
export const leaderRingColor = (leader: Parameters<typeof getLeaderStatus>[0], visitColor?: string): string => {
    if (visitColor) return visitColor;
    const status = getLeaderStatus(leader);
    return status === 'busy' ? 'var(--color-brand)' : LEADER_STATUS_COLORS[status];
};
