import { supabase } from '../core/supabase';
import type { Order } from '../../types';

const SUSPENDED = 6;
/** Limite de ids por consulta (vão na URL). */
const CHUNK = 100;

export const inChunks = async <T>(ids: number[], fetch: (part: number[]) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> => {
    const parts = Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));
    const results = await Promise.all(parts.map(fetch));
    return results.flatMap(({ data, error }) => {
        if (error) throw error;
        return data || [];
    });
};

/**
 * Preenche `suspendedReasonDescription` das OS e SS suspensas.
 * O encerramento da visita grava o motivo na visita (ov_o_suspended_reason_id), não na OS: vale o da última
 * visita que suspendeu a OS. A SS usa o da OS suspensa mais recente. Falha na consulta não impede a lista.
 */
export const withSuspendedReasons = async (orders: Order[]): Promise<Order[]> => {
    const suspended = orders.filter(o => Number(o.statusId) === SUSPENDED && o.id);
    if (suspended.length === 0) return orders;
    try {
        const parentIds = suspended.filter(o => !o.parentId).map(o => Number(o.id));
        const children = await inChunks<{ id: number; parent_id: number }>(parentIds, part => supabase
            .from('orders').select('id, parent_id').in('parent_id', part).eq('status_id', SUSPENDED).not('is_deleted', 'is', true));
        const parentOf = new Map(children.map(c => [String(c.id), String(c.parent_id)]));

        const orderIds = [...new Set([...suspended.map(o => Number(o.id)), ...children.map(c => Number(c.id))])];
        const visits = await inChunks<{ o_id: number; ov_ended_at: string | null; ov_o_suspended_reason_id: number | null }>(orderIds, part => supabase
            .from('orders_visits').select('o_id, ov_ended_at, ov_o_suspended_reason_id')
            .in('o_id', part).eq('ov_o_status_id', SUSPENDED).not('ov_ended_at', 'is', null).not('is_deleted', 'is', true)
            .order('ov_ended_at', { ascending: false }));
        visits.sort((a, b) => String(b.ov_ended_at).localeCompare(String(a.ov_ended_at)));

        // Só a visita mais recente de cada OS (e, na SS, a mais recente entre as OS dela).
        const reasonOf = new Map<string, number | null>();
        for (const visit of visits) {
            for (const id of [String(visit.o_id), parentOf.get(String(visit.o_id))]) {
                if (id && !reasonOf.has(id)) reasonOf.set(id, visit.ov_o_suspended_reason_id);
            }
        }

        const reasonIds = [...new Set([...reasonOf.values()].filter((id): id is number => !!id))];
        const reasons = await inChunks<{ id: number; description: string }>(reasonIds, part => supabase
            .from('cfg_orders_suspended_reasons').select('id, description').in('id', part));
        const descriptionOf = new Map(reasons.map(r => [String(r.id), r.description]));

        return orders.map(order => {
            if (Number(order.statusId) !== SUSPENDED) return order;
            const description = descriptionOf.get(String(reasonOf.get(String(order.id))));
            return description ? { ...order, suspendedReasonDescription: description } : order;
        });
    } catch (error) {
        console.warn('Motivo da suspensão não carregado:', error);
        return orders;
    }
};
