import type { Order } from '../types';
import { daysSince } from './orderAttention';

/** Períodos das SS's não programadas: contados e filtrados sobre a lista já carregada, para os números sempre baterem. */
export const SS_PERIODS = [
    { id: 'all', label: 'Todas', icon: 'select_all' },
    { id: 'upTo7', label: 'Até 7 dias', icon: 'today' },
    { id: 'from8To30', label: '8-30 dias', icon: 'date_range' },
    { id: 'over30', label: '> 30 dias', icon: 'calendar_month' },
] as const;

export type SSPeriod = typeof SS_PERIODS[number]['id'];

/** Mesma conta de dias do "Aberta há N dias" do cartão. Sem data válida: só em "Todas". */
export const filterBySSPeriod = <T extends Pick<Order, 'requestedAt'>>(orders: T[], period: SSPeriod, now?: Date): T[] => {
    if (period === 'all') return orders;
    return orders.filter(order => {
        const days = daysSince(order.requestedAt, now);
        if (days === null) return false;
        if (period === 'upTo7') return days <= 7;
        return period === 'over30' ? days > 30 : days > 7 && days <= 30;
    });
};

export interface SectorCount { id: string; label: string; count: number }

export const countBySector = (orders: Pick<Order, 'assetTagId' | 'assetTagDescription'>[]): SectorCount[] => {
    const sectors = new Map<string, SectorCount>();
    orders.forEach(order => {
        const id = order.assetTagId != null ? String(order.assetTagId) : 'null';
        const sector = sectors.get(id) ?? { id, label: order.assetTagDescription || 'Sem setor', count: 0 };
        sector.count += 1;
        sectors.set(id, sector);
    });
    return [...sectors.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
};
