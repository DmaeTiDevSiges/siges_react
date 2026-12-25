import type { User } from '../types';

export type TrackerPosition = Pick<User, 'id' | 'latitude' | 'longitude' | 'trackerHeartbeatAt' | 'trackerAccuracy'>;

/**
 * Atualiza a posição de cada usuário só quando a recebida é mais nova: a recarga geral e a
 * consulta rápida correm ao mesmo tempo, e a mais lenta faria o marcador voltar.
 * Sem novidade devolve a mesma lista (não redesenha o mapa).
 */
export const mergeNewerPositions = (users: User[], positions: TrackerPosition[]): User[] => {
    const byId = new Map(positions.map(p => [String(p.id), p]));
    let changed = false;
    const merged = users.map(user => {
        const next = byId.get(String(user.id));
        // Mesmo formato vindo do banco (ISO, hora local): a ordem do texto é a ordem do tempo.
        if (!next?.trackerHeartbeatAt || next.trackerHeartbeatAt <= (user.trackerHeartbeatAt || '')) return user;
        changed = true;
        return {
            ...user,
            latitude: next.latitude,
            longitude: next.longitude,
            trackerHeartbeatAt: next.trackerHeartbeatAt,
            trackerAccuracy: next.trackerAccuracy,
        };
    });
    return changed ? merged : users;
};
