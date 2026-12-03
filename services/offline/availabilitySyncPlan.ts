/**
 * O que baixar da base de disponibilidade (função pura).
 * Com as versões do banco (20261221) baixa só o que mudou; sem elas vale a
 * regra por prazo (completa a cada 6 h, situação ao reconectar).
 */
import type { OfflineDataVersions } from './offlineVersionsService';

export interface AvailabilityVersions {
    cadastros: string;
    units: Record<string, string>;
}

export type AvailabilityPlan =
    | { action: 'none' }
    | { action: 'full' }
    | { action: 'status' }
    | { action: 'units'; unitIds: string[] };

/** Acima disso, baixar a situação de todas de uma vez sai mais barato. */
export const MAX_UNITS_PER_ROUND = 50;

const HOUR_MS = 60 * 60 * 1000;
const MAX_AGE_WITHOUT_VERSIONS_MS = 6 * HOUR_MS;
/** Garantia contra alguma tabela fora do monitoramento. */
const MAX_AGE_WITH_VERSIONS_MS = 7 * 24 * HOUR_MS;

export const toAvailabilityVersions = (v: OfflineDataVersions): AvailabilityVersions | null =>
    v.supported ? { cadastros: v.groups.disp_cadastros?.['0'] ?? '0', units: v.groups.disp_unidade ?? {} } : null;

export const planAvailability = (input: {
    hasBase: boolean;
    savedAt?: number;
    saved?: AvailabilityVersions;
    remote: AvailabilityVersions | null;
    now: number;
    reconnect: boolean;
}): AvailabilityPlan => {
    const { hasBase, savedAt, saved, remote, now, reconnect } = input;
    const expired = (maxAge: number) => savedAt === undefined || now - savedAt >= maxAge;

    if (!remote) {
        if (!hasBase || expired(MAX_AGE_WITHOUT_VERSIONS_MS)) return { action: 'full' };
        return reconnect ? { action: 'status' } : { action: 'none' };
    }
    if (!hasBase || !saved || expired(MAX_AGE_WITH_VERSIONS_MS) || saved.cadastros !== remote.cadastros) {
        return { action: 'full' };
    }
    const unitIds = Array.from(new Set([...Object.keys(saved.units), ...Object.keys(remote.units)]))
        .filter(id => saved.units[id] !== remote.units[id])
        .sort((a, b) => Number(a) - Number(b));
    if (!unitIds.length) return { action: 'none' };
    return unitIds.length > MAX_UNITS_PER_ROUND ? { action: 'status' } : { action: 'units', unitIds };
};
