import { supabase } from './supabase';
import {
    CENTRAL_ITEMS_LIMIT, scheduleSummary,
    type BudgetWaiting, type CentralSchedule, type MaterialBelowMin, type OverdueOrders,
    type UnavailableAssets, type VisitInProgress, type VisitToApprove,
} from '../../utils/managementCentral';

/**
 * Leituras da Central de Gestão (docs/PLANO_CENTRAL_GESTAO.md).
 * Todas LANÇAM o erro: lista vazia numa falha viraria "Operação em dia".
 */

export interface CentralUser { id: string; isAdminSuper: boolean }

const PAGE = 1000;
const ID_CHUNK = 200;

/** A API corta a resposta em 1000 linhas: busca página a página. */
const fetchAll = async (page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<any[]> => {
    const rows: any[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await page(from, from + PAGE - 1);
        if (error) throw error;
        const list = (data ?? []) as any[];
        rows.push(...list);
        if (list.length < PAGE) return rows;
    }
};

/** Mesmo recorte dos painéis de Visitas e Orçamentos. `null` = todos (super admin). */
const contractScope = async (user: CentralUser): Promise<string[] | null> => {
    if (user.isAdminSuper) return null;
    const { data, error } = await supabase.from('contracts_managers').select('contract_id')
        .eq('manager_id', user.id).eq('is_deleted', false).in('role', ['manager', 'viewer']);
    if (error) throw error;
    return [...new Set<string>((data ?? []).map((row: any) => String(row.contract_id)))];
};

/** Visitas não arquivadas dos contratos do usuário. */
const fetchVisits = async (user: CentralUser, columns: string, filter: (query: any) => any): Promise<any[]> => {
    const contracts = await contractScope(user);
    if (contracts?.length === 0) return [];
    return fetchAll((from, to) => {
        const query = filter(supabase.from('v_orders_visits').select(columns)).not('ov_is_filed', 'is', true);
        // Sem contrato = OS fora do alcance do usuário (a view traz a visita com a OS em branco).
        return (contracts ? query.in('o_contract_id', contracts) : query.not('o_contract_id', 'is', null))
            .order('id').range(from, to);
    });
};

export const managementCentralService = {
    async getCentralOverdueOrders(days: number): Promise<OverdueOrders> {
        const { data, error } = await supabase.rpc('fn_central_orders_overdue', { p_days: days, p_limit: CENTRAL_ITEMS_LIMIT });
        if (error) throw error;
        return {
            total: Number(data.total),
            highPriority: Number(data.high_priority),
            withoutDate: Number(data.without_date),
            items: data.items.map((o: any) => ({
                id: String(o.id), mask: o.mask ?? '', unit: o.unit ?? '', services: o.services ?? '',
                priorityCode: o.priority_code ?? '', days: Number(o.days),
            })),
        };
    },

    async getCentralUnavailableAssets(): Promise<UnavailableAssets> {
        const { data, error } = await supabase.rpc('fn_central_assets_unavailable', { p_limit: CENTRAL_ITEMS_LIMIT });
        if (error) throw error;
        return {
            total: Number(data.total),
            items: data.items.map((a: any) => ({
                id: String(a.id), position: a.position ?? '', unit: a.unit ?? '', reason: a.reason ?? '',
                days: a.days == null ? null : Number(a.days),
            })),
        };
    },

    /** Etapa 3 = aprovação técnica; etapa 5 com custos 'waiting' = aprovação financeira. */
    async getCentralVisitsToApprove(user: CentralUser): Promise<VisitToApprove[]> {
        const rows = await fetchVisits(
            user,
            'id, ov_mask, ov_processing_id, ov_revised_at, ov_costs_waiting_at, ov_team_leader_name_short, o_unit_description',
            query => query.or('ov_processing_id.eq.3,and(ov_processing_id.eq.5,ov_costs_status.eq.waiting)'),
        );
        return rows.map(v => {
            const technical = Number(v.ov_processing_id) === 3;
            return {
                id: String(v.id), mask: v.ov_mask ?? '', unit: v.o_unit_description ?? '', leader: v.ov_team_leader_name_short ?? '',
                stage: technical ? 'technical' as const : 'financial' as const,
                since: (technical ? v.ov_revised_at : v.ov_costs_waiting_at) ?? null,
            };
        });
    },

    /** Mesma regra do painel Materiais: saldo no mínimo ou abaixo dele. */
    async getCentralMaterialsBelowMin(): Promise<MaterialBelowMin[]> {
        const rows = await fetchAll((from, to) => supabase.from('warehouses_materials')
            .select('id, quantity, min_stock, materials!inner(description, unit, is_deleted), warehouses(description)')
            .gt('min_stock', 0).order('id').range(from, to));
        return rows
            .filter(r => !r.materials?.is_deleted && Number(r.quantity ?? 0) <= Number(r.min_stock))
            .map(r => ({
                id: String(r.id), description: r.materials?.description ?? '', unit: r.materials?.unit ?? '',
                warehouse: r.warehouses?.description ?? '', quantity: Number(r.quantity ?? 0), minStock: Number(r.min_stock),
            }));
    },

    async getCentralBudgetsWaiting(user: CentralUser): Promise<BudgetWaiting[]> {
        const contracts = await contractScope(user);
        if (contracts?.length === 0) return [];
        const rows = await fetchAll((from, to) => supabase.from('orders_budgets')
            .select('id, order_id, description, submitted_at, initial_services, initial_materials, initial_vehicles, orders(order_mask, contract_id)')
            .eq('is_deleted', false).eq('status', 'waiting').order('id').range(from, to));
        return rows
            .filter(b => !contracts || contracts.includes(String(b.orders?.contract_id)))
            .map(b => ({
                id: String(b.id), orderId: String(b.order_id), orderMask: b.orders?.order_mask ?? '', description: b.description ?? '',
                total: Number(b.initial_services) + Number(b.initial_materials) + Number(b.initial_vehicles),
                submittedAt: b.submitted_at ?? undefined,
            }));
    },

    /** Andamento das OS programadas no dia (YYYY-MM-DD), de todos os contratos que o usuário enxerga. */
    async getCentralSchedule(date: string): Promise<CentralSchedule> {
        const items = await fetchAll((from, to) => supabase.from('orders_daily_schedules_items')
            .select('order_id, orders_daily_schedules!inner(schedule_date)')
            .eq('orders_daily_schedules.schedule_date', date).order('id').range(from, to));
        const ids = [...new Set(items.map(i => Number(i.order_id)))];
        const statuses: number[] = [];
        for (let i = 0; i < ids.length; i += ID_CHUNK) {
            const { data, error } = await supabase.from('v_orders').select('id, status_id').in('id', ids.slice(i, i + ID_CHUNK));
            if (error) throw error;
            statuses.push(...(data ?? []).map((o: any) => Number(o.status_id)));
        }
        return scheduleSummary(statuses);
    },

    async getCentralVisitsInProgress(user: CentralUser): Promise<VisitInProgress[]> {
        const rows = await fetchVisits(
            user,
            'id, ov_started_at, o_unit_description, o_team_id, ov_team_leader_id',
            query => query.eq('ov_status_id', 1).not('is_canceled', 'is', true),
        );
        return rows.map(v => ({
            id: String(v.id), unit: v.o_unit_description ?? '', startedAt: v.ov_started_at ?? null,
            teamKey: v.o_team_id ? `team-${v.o_team_id}` : `leader-${v.ov_team_leader_id ?? v.id}`,
        }));
    },
};
