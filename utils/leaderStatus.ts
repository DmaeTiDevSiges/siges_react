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
