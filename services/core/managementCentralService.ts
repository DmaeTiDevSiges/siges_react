import { addBrazilCalendarDays, parseBrazilDate } from '../../utils/formatters';
import { monthPeriods, type CentralAvailabilityMonth, type CentralOrdersMonth, type CentralVisitsMonth } from '../../utils/managementCentralMonth';
import { calculateIdlePercent } from '../../utils/teamShifts';
import { getPublicImageUrl } from '../media/imageUtils';
import { supabase } from './supabase';
import {
    ENTRIES_DAYS, MAINTENANCE_STATUS_ID, scheduleSummary,
    type BudgetWaiting, type CentralCompany, type CentralSchedule, type MaterialBelowMin, type MaterialMovement, type OverdueOrders,
    type MaintenanceAssets, type VisitInProgress, type VisitToApprove,
} from '../../utils/managementCentral';

/**
 * Leituras da Central de Gestão (docs/PLANO_CENTRAL_GESTAO.md).
 * Todas LANÇAM o erro: lista vazia numa falha viraria "Operação em dia".
 */

export interface CentralUser { id: string; isAdminSuper: boolean }

/** Etapa do relatório do ativo: aprovado (a movimentação já foi para o cadastro). */
const APPROVED_PROCESSING_ID = 5;
/** `fn_central_orders_overdue` exige um limite; este traz todas. */
const ALL_ORDERS = 10_000;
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

/** Empresa executora para o avatar. */
const companyOf = (name?: string | null, path?: string | null, file?: string | null): CentralCompany => ({
    name: name ?? '',
    logo: getPublicImageUrl(path, file, { width: 100, height: 100, resize: 'contain' }) || undefined,
});

/** Linhas de uma view pelos ids, em lotes, indexadas pelo id. */
const fetchByIds = async (view: string, columns: string, ids: string[]): Promise<Map<string, any>> => {
    const rows = new Map<string, any>();
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
        const { data, error } = await supabase.from(view).select(columns).in('id', ids.slice(i, i + ID_CHUNK));
        if (error) throw error;
        (data ?? []).forEach((row: any) => rows.set(String(row.id), row));
    }
    return rows;
};

const numberOrNull = (value: unknown): number | null => (value == null ? null : Number(value));

const exactCount = async (query: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> => {
    const { count, error } = await query;
    if (error) throw error;
    return count ?? 0;
};

export const managementCentralService = {
    async getCentralOverdueOrders(days: number): Promise<OverdueOrders> {
        const { data, error } = await supabase.rpc('fn_central_orders_overdue', { p_days: days, p_limit: ALL_ORDERS });
        if (error) throw error;
        // A função não devolve a empresa.
        const orders = await fetchByIds(
            'v_orders',
            'id, provider_company_description, provider_company_img_file_path, provider_company_img_file_name',
            data.items.map((o: any) => String(o.id)),
        );
        return {
            total: Number(data.total),
            highPriority: Number(data.high_priority),
            withoutDate: Number(data.without_date),
            items: data.items.map((o: any) => {
                const order = orders.get(String(o.id));
                return {
                    id: String(o.id), mask: o.mask ?? '', unit: o.unit ?? '', services: o.services ?? '',
                    priorityCode: o.priority_code ?? '', days: Number(o.days),
                    company: companyOf(order?.provider_company_description, order?.provider_company_img_file_path, order?.provider_company_img_file_name),
                };
            }),
        };
    },

    /**
     * Ativos que uma movimentação aprovada deixou em Manutenção (`after_status_id`), desde o `after_status_at`
     * mais recente. Sem movimentação aprovada, a data é só uma cópia do cadastro, que tem datas erradas.
     * O cadastro precisa continuar em Manutenção: sem isso, quem já voltou ao uso seguiria na conta.
     */
    async getCentralMaintenanceAssets(today: string): Promise<MaintenanceAssets> {
        const rows = await fetchAll((from, to) => supabase.from('orders_visits_assets')
            .select('id, asset_id, after_status_at, assets!inner(status_id, is_deleted)')
            .eq('is_deleted', false).eq('after_status_id', MAINTENANCE_STATUS_ID)
            .eq('is_moved', true).eq('processing_id', APPROVED_PROCESSING_ID)
            .lte('after_status_at', `${today}T23:59:59.999`)
            .eq('assets.status_id', MAINTENANCE_STATUS_ID).eq('assets.is_deleted', false)
            .order('id').range(from, to));
        const since = new Map<string, string>();
        for (const row of rows) {
            const id = String(row.asset_id);
            if (row.after_status_at > (since.get(id) ?? '')) since.set(id, row.after_status_at);
        }
        const oldest = [...since].sort(([a, x], [b, y]) => x.localeCompare(y) || Number(a) - Number(b));

        const details = await fetchByIds(
            'v_assets', 'id, code, description, tag_description, tag_sub_description, unit_description', oldest.map(([id]) => id),
        );
        return {
            total: since.size,
            items: oldest.map(([id, at]) => {
                const a = details.get(id);
                return {
                    id, code: a?.code ?? '', description: a?.description ?? '',
                    place: [a?.tag_description, a?.tag_sub_description].filter(Boolean).join(' - '),
                    unit: a?.unit_description ?? '', since: at,
                };
            }),
        };
    },

    /** Etapa 3 = aprovação técnica; etapa 5 com custos 'waiting' = aprovação financeira. */
    async getCentralVisitsToApprove(user: CentralUser): Promise<VisitToApprove[]> {
        const rows = await fetchVisits(
            user,
            'id, ov_mask, ov_processing_id, ov_revised_at, ov_costs_waiting_at, ov_team_leader_name_short, o_unit_description, o_provider_company_description, o_provider_company_img_file_path, o_provider_company_img_file_name',
            query => query.or('ov_processing_id.eq.3,and(ov_processing_id.eq.5,ov_costs_status.eq.waiting)'),
        );
        return rows.map(v => {
            const technical = Number(v.ov_processing_id) === 3;
            return {
                id: String(v.id), mask: v.ov_mask ?? '', unit: v.o_unit_description ?? '', leader: v.ov_team_leader_name_short ?? '',
                company: companyOf(v.o_provider_company_description, v.o_provider_company_img_file_path, v.o_provider_company_img_file_name),
                stage: technical ? 'technical' as const : 'financial' as const,
                since: (technical ? v.ov_revised_at : v.ov_costs_waiting_at) ?? null,
            };
        });
    },

    /** Mesma regra do painel Materiais: saldo no mínimo ou abaixo dele. */
    async getCentralMaterialsBelowMin(): Promise<MaterialBelowMin[]> {
        const rows = await fetchAll((from, to) => supabase.from('warehouses_materials')
            .select('id, quantity, min_stock, cost_avg, materials!inner(description, unit, price_unit, is_deleted), warehouses(description)')
            .gt('min_stock', 0).order('id').range(from, to));
        return rows
            .filter(r => !r.materials?.is_deleted && Number(r.quantity ?? 0) <= Number(r.min_stock))
            .map(r => ({
                id: String(r.id), description: r.materials?.description ?? '', unit: r.materials?.unit ?? '',
                warehouse: r.warehouses?.description ?? '', quantity: Number(r.quantity ?? 0), minStock: Number(r.min_stock),
                // Saldo que nunca teve entrada não tem custo médio: vale o preço do cadastro.
                unitCost: Number(r.cost_avg) || Number(r.materials?.price_unit) || 0,
            }));
    },

    /**
     * Compras pendentes e autorizadas, mais as entradas no estoque dos últimos ENTRIES_DAYS dias: compras
     * concluídas e, nas empresas de compra direta, itens das notas finalizadas (sem saldo inicial nem ajuste).
     */
    async getCentralMaterialMovements(today: string): Promise<MaterialMovement[]> {
        const since = addBrazilCalendarDays(today, -ENTRIES_DAYS);
        const [purchases, invoiceItems] = await Promise.all([
            fetchAll((from, to) => supabase.from('v_materials_purchases')
                .select('id, status_id, material_description, material_unit, quantity, total_price, requester_name, warehouse_description, created_at, authorized_at, concluded_at')
                .or(`status_id.in.(1,2),and(status_id.eq.3,concluded_at.gte.${since})`).order('id').range(from, to)),
            fetchAll((from, to) => supabase.from('materials_invoices_items')
                .select('id, quantity, unit_price, material:materials(description, unit), invoice:materials_invoices!inner(number, finalized_at, supplier:materials_suppliers(name))')
                .eq('invoice.status', 'finalized').eq('invoice.is_opening', false).eq('invoice.is_adjustment', false)
                .gte('invoice.finalized_at', since).order('id').range(from, to)),
        ]);
        const stages = {
            1: { stage: 'pending', date: 'created_at' }, 2: { stage: 'authorized', date: 'authorized_at' }, 3: { stage: 'entry', date: 'concluded_at' },
        } as const;
        return [
            ...purchases.map((p): MaterialMovement => {
                const { stage, date } = stages[Number(p.status_id) as 1 | 2 | 3];
                return {
                    id: `compra-${p.id}`, stage, description: p.material_description ?? '', unit: p.material_unit ?? '',
                    quantity: Number(p.quantity), total: Number(p.total_price), detail: (stage === 'entry' ? p.warehouse_description : p.requester_name) ?? '', date: p[date] ?? null,
                };
            }),
            ...invoiceItems.map((i): MaterialMovement => ({
                id: `nota-${i.id}`, stage: 'entry', description: i.material?.description ?? '', unit: i.material?.unit ?? '',
                quantity: Number(i.quantity), total: Number(i.quantity) * Number(i.unit_price),
                detail: [`NF ${i.invoice.number}`, i.invoice.supplier?.name].filter(Boolean).join(' · '), date: i.invoice.finalized_at,
            })),
        ];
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

    /** OS em aberto, concluídas, prazo e as 6 últimas semanas (migration 20261306). */
    async getCentralOrdersMonth(): Promise<CentralOrdersMonth> {
        const { data, error } = await supabase.rpc('fn_central_orders_month');
        if (error) throw error;
        return {
            open: Number(data.open), done: Number(data.done), donePrevious: Number(data.done_prev),
            lead: numberOrNull(data.lead), leadPrevious: numberOrNull(data.lead_prev),
            weeks: data.weeks.map((w: any) => ({ start: String(w.start), opened: Number(w.opened), done: Number(w.done) })),
        };
    },

    async getCentralAvailabilityMonth(): Promise<CentralAvailabilityMonth> {
        const { data, error } = await supabase.rpc('fn_central_availability_month');
        if (error) throw error;
        return { current: numberOrNull(data.current), previous: numberOrNull(data.previous) };
    },

    /** Custo e quantidade de visitas: o mesmo total do painel Visitas (todas as etapas). `today`: YYYY-MM-DD. */
    async getCentralVisitsMonth(user: CentralUser, today: string): Promise<CentralVisitsMonth> {
        const contracts = await contractScope(user);
        if (contracts?.length === 0) return { cost: 0, costPrevious: 0, visits: 0 };
        const read = async (start: string, end: string) => {
            const { data, error } = await supabase.rpc('fn_orders_visits_dashboard_summary', {
                p_filters: contracts ? { contractId: contracts } : {},
                p_start: start, p_end: end, p_search: null, p_selection: [], p_is_all: true,
            });
            if (error) throw error;
            return data.all;
        };
        const period = monthPeriods(today);
        const [current, previous] = await Promise.all([read(period.start, today), read(period.previousStart, period.previousEnd)]);
        return { cost: Number(current.total), costPrevious: Number(previous.total), visits: Number(current.count) };
    },

    /** SS não programadas, ainda sem OS gerada. */
    async getCentralRequestsWaiting(): Promise<number> {
        return exactCount(supabase.from('v_orders').select('id', { count: 'exact', head: true }).eq('status_id', 1).is('parent_id', null));
    },

    /** OS autorizadas que ainda não foram agendadas nem iniciadas. */
    async getCentralAuthorizedOrders(): Promise<number> {
        return exactCount(supabase.from('v_orders').select('id', { count: 'exact', head: true }).eq('status_id', 3).not('parent_id', 'is', null));
    },

    /** Total de despesas dos veículos no mês, como no painel Transportes. */
    async getCentralTransportExpenses(today: string): Promise<number> {
        const { data, error } = await supabase.rpc('fc_vehicle_rental_summary', { p_reference_month: monthPeriods(today).start });
        if (error) throw error;
        return (data ?? []).reduce((sum: number, row: any) => sum + (Number(row.variable_value) || 0), 0);
    },

    /** Contratos ativos que terminam nos próximos 30 dias. */
    async getCentralContractsExpiring(today: string): Promise<number> {
        const limit = new Date(`${today}T00:00:00Z`);
        limit.setUTCDate(limit.getUTCDate() + 30);
        return exactCount(supabase.from('contracts').select('id', { count: 'exact', head: true })
            .eq('is_available', true).not('is_deleted', 'is', true)
            .gte('date_end', `${today} 00:00:00`).lte('date_end', `${limit.toISOString().slice(0, 10)} 23:59:59`));
    },

    /** Visitas em aprovação técnica, de contrato com requisitos de avaliação, ainda sem avaliação. */
    async getCentralEvaluationsPending(user: CentralUser): Promise<number> {
        const visits = await fetchVisits(user, 'id, o_contract_id', query => query.eq('ov_processing_id', 3));
        if (visits.length === 0) return 0;
        const required = await fetchAll((from, to) => supabase.from('contracts_evaluation_requirements')
            .select('id, contract_id').eq('is_available', true).order('id').range(from, to));
        const contracts = new Set(required.map(r => String(r.contract_id)));
        const ids = visits.filter(v => contracts.has(String(v.o_contract_id))).map(v => Number(v.id));
        const evaluated = new Set<number>();
        for (let i = 0; i < ids.length; i += ID_CHUNK) {
            const chunk = ids.slice(i, i + ID_CHUNK);
            const rows = await fetchAll((from, to) => supabase.from('orders_visits_evaluations')
                .select('id, ov_id').in('ov_id', chunk).order('id').range(from, to));
            rows.forEach(r => evaluated.add(Number(r.ov_id)));
        }
        return ids.filter(id => !evaluated.has(id)).length;
    },

    /**
     * Ociosidade média do mês, com a conta do painel Ociosidade: turnos lançados x visitas aprovadas.
     * `null` = usuário sem departamento, sem equipes ou nenhum turno lançado.
     */
    async getCentralIdleness(params: { companyId?: string; departmentId?: string; today: string; normalHours: number; extraHours: number }): Promise<number | null> {
        const { companyId, departmentId, today, normalHours, extraHours } = params;
        if (!companyId || !departmentId) return null;
        const { start } = monthPeriods(today);
        const [teams, records, visits] = await Promise.all([
            fetchAll((from, to) => supabase.from('cfg_teams').select('id, is_evaluable')
                .eq('is_available', true).eq('company_id', companyId).eq('department_id', departmentId).order('id').range(from, to)),
            fetchAll((from, to) => supabase.from('teams_shifts_records').select('id, team_id, normal_shifts, extra_shifts')
                .eq('reference_month', start).order('id').range(from, to)),
            fetchAll((from, to) => supabase.from('v_orders_visits').select('id, o_team_id, ov_started_at, ov_ended_at')
                .eq('o_provider_company_id', companyId).eq('ov_processing_id', 5)
                .gte('ov_started_at', `${start} 00:00:00`).lte('ov_started_at', `${today} 23:59:59`).order('id').range(from, to)),
        ]);
        const minutes = new Map<string, number>();
        visits.forEach(v => {
            const spent = (parseBrazilDate(v.ov_ended_at ?? '').getTime() - parseBrazilDate(v.ov_started_at ?? '').getTime()) / 60_000;
            if (v.ov_ended_at && spent > 0) minutes.set(String(v.o_team_id), (minutes.get(String(v.o_team_id)) ?? 0) + Math.round(spent));
        });
        const available = new Map(records.map(r => [String(r.team_id),
            ((Number(r.normal_shifts) || 0) * normalHours + (Number(r.extra_shifts) || 0) * extraHours) * 60]));
        const ids = teams.filter(t => t.is_evaluable !== false).map(t => String(t.id));
        if (!ids.some(id => (available.get(id) ?? 0) > 0)) return null;
        const total = ids.reduce((sum, id) => sum + calculateIdlePercent(minutes.get(id) ?? 0, available.get(id) ?? 0), 0);
        return Math.round((total / ids.length) * 10) / 10;
    },

    /** Equipes de campo ativas das prestadoras dos contratos do usuário. */
    async getCentralTeamsTotal(user: CentralUser): Promise<number> {
        const contracts = await contractScope(user);
        if (contracts?.length === 0) return 0;
        let companies: string[] | null = null;
        if (contracts) {
            const { data, error } = await supabase.from('contracts').select('provider_company_id').in('id', contracts);
            if (error) throw error;
            companies = [...new Set<string>((data ?? []).filter((c: any) => c.provider_company_id).map((c: any) => String(c.provider_company_id)))];
            if (companies.length === 0) return 0;
        }
        const query = supabase.from('cfg_teams').select('id', { count: 'exact', head: true })
            .eq('is_available', true).not('is_deleted', 'is', true).not('is_evaluable', 'is', false);
        return exactCount(companies ? query.in('company_id', companies) : query);
    },
};
