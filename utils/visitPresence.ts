import { haversineDistance } from './geo';

/** Até esta distância do ponto marcado o líder conta como no local (as unidades têm pátio e acesso). */
export const ON_SITE_METERS = 300;
/** Posição mais antiga que isto não diz onde o líder está agora. */
export const FRESH_POSITION_MINUTES = 15;

export type VisitPresence =
    | { state: 'on-site' | 'away' | 'uncertain'; meters: number }
    | { state: 'stale'; meters: number; minutes: number }
    | { state: 'no-leader-position' | 'no-target' };

interface LeaderPosition {
    latitude?: number;
    longitude?: number;
    trackerHeartbeatAt?: string;
    trackerAccuracy?: number;
}

/**
 * Situação do líder em relação ao local da visita. Só afirma "no local" ou "longe"
 * quando a posição é recente e a margem de erro do GPS não muda a resposta.
 */
export const visitPresence = (
    leader: LeaderPosition | undefined,
    target: { lat: number; lng: number } | undefined,
    now: number = Date.now()
): VisitPresence => {
    if (!target) return { state: 'no-target' };
    if (!leader?.latitude || !leader?.longitude) return { state: 'no-leader-position' };

    const meters = haversineDistance(leader.latitude, leader.longitude, target.lat, target.lng);
    const minutes = leader.trackerHeartbeatAt
        ? (now - new Date(leader.trackerHeartbeatAt).getTime()) / 60_000
        : Infinity;
    if (!(minutes <= FRESH_POSITION_MINUTES)) return { state: 'stale', meters, minutes };

    const accuracy = Math.max(0, leader.trackerAccuracy || 0);
    if (meters - accuracy > ON_SITE_METERS) return { state: 'away', meters };
    if (meters + accuracy <= ON_SITE_METERS || (meters <= ON_SITE_METERS && accuracy <= ON_SITE_METERS)) {
        return { state: 'on-site', meters };
    }
    return { state: 'uncertain', meters };
};
