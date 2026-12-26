import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderBudgetOverview, OrderBudgetStatus, User } from '../../types';
import { dataService } from '../../services/dataService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { formatPeriodLabel } from '../../components/filters/periodLabel';
import { TOOLBAR_FOCUS, TOOLBAR_PILL } from '../../components/ui/toolbarStyles';
import { Loading } from '../../components/ui/Loading';
import { DateRangeModal } from '../../components/ui/DateRangeModal';
import type { DateRange } from '../../components/ui/DateRangePicker';
import { FilterSelect } from '../../components/ui/FilterSelect';
import { FilterSelectionContent } from '../../components/ui/FilterSelectionContent';
import { Modal } from '../../components/ui/Modal';
import { contractFilterOptions } from '../../utils/contractFilterOption';
import { StatusBadge, type StatusType } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { OrderBudgetDecisionModal } from '../../components/orderBudgets/OrderBudgetDecisionModal';
import { OrderSealButton } from '../../components/orderRequests/OrderSealButton';
import { StatCard } from '../../components/dashboards/ordersVisitsAdmin/StatCard';
import { formatCurrency, formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';
import { budgetDifference, budgetTotal, formatDifference } from '../../utils/orderBudgets';
import {
    daysWaiting, defaultBudgetFilters, filterBudgets, summarizeOverview, type BudgetFilters, type SavingsGroup,
} from '../../utils/orderBudgetsDashboard';

/**
 * Aba Orçamentos (Gestão): o que espera aprovação e quanto se economizou.
 * Só leitura; aprovar e rejeitar continuam na aba Orçamentos da OS.
 */

type StatusFilter = OrderBudgetStatus | 'all';

const STATUS: Record<OrderBudgetStatus, { label: string; badge: StatusType }> = {
    draft: { label: 'Rascunho', badge: 'inactive' },
    waiting: { label: 'Em análise', badge: 'pending' },
    approved: { label: 'Aprovado', badge: 'active' },
    rejected: { label: 'Rejeitado', badge: 'error' },
};

const CARD = 'bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm';

const percent = (value: number | null) => (value === null ? '' : ` (${value.toFixed(1).replace('.', ',')}%)`);

/** Uma grade só para cabeçalho e linhas: as colunas ficam alinhadas. */
const GroupTable: React.FC<{ nameLabel: string; groups: SavingsGroup[] }> = ({ nameLabel, groups }) => {
    const cell = 'py-1 border-t border-slate-100 dark:border-slate-800';
    return (
        <section className={`${CARD} p-4`} aria-label={`Economia por ${nameLabel.toLowerCase()}`}>
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 text-[11px] sm:text-xs tabular-nums">
                <span className="pb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">{nameLabel}</span>
                <span className="pb-1 text-right text-[10px] font-black uppercase tracking-wider text-slate-400">Aprovados</span>
                <span className="pb-1 text-right text-[10px] font-black uppercase tracking-wider text-slate-400">Economia</span>
                {groups.length === 0 ? (
                    <p className={`${cell} col-span-3 text-slate-400`}>Nenhum orçamento aprovado no filtro.</p>
                ) : groups.map(group => (
                    <React.Fragment key={group.id}>
                        <span className={`${cell} min-w-0 break-words text-slate-600 dark:text-slate-300`}>{group.name}</span>
                        <span className={`${cell} text-right text-slate-600 dark:text-slate-300`}>{group.count}</span>
                        <span className={`${cell} text-right font-bold ${group.savings > 0 ? 'text-emerald-600 dark:text-emerald-400' : group.savings < 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300'}`}>
                            {formatCurrency(group.savings)}
                        </span>
                    </React.Fragment>
                ))}
            </div>
        </section>
    );
};

const BudgetRow: React.FC<{
    item: OrderBudgetOverview; today: string; onOpen: () => void;
    /** Presente quando o usuário pode aprovar/rejeitar e o orçamento está em análise. */
    onDecide?: (mode: 'approve' | 'reject') => void;
}> = ({ item, today, onOpen, onDecide }) => {
    const status = STATUS[item.status as keyof typeof STATUS];
    const initial = budgetTotal(item.initial);
    const final = item.final ? budgetTotal(item.final) : null;
    const difference = final === null ? null : budgetDifference(initial, final);
    return (
        <li className={`${CARD} p-3 flex items-start gap-3`}>
            <OrderSealButton orderMask={item.orderMask} typeCode={item.orderTypeCode} typeSubCode={item.orderTypeSubCode}
                objectCode={item.orderObjectCode} priorityCode={item.orderPriorityCode} onClick={onOpen} />
            <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-800 dark:text-white break-words">{item.description}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                            {[item.companyDescription, item.contractDescription].filter(Boolean).join(' · ')}
                        </p>
                    </div>
                    {status && <StatusBadge status={status.badge} label={status.label} size="sm" />}
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    <span>
                        {`Inicial ${formatCurrency(initial)}`}
                        {final !== null && ` · Final ${formatCurrency(final)}`}
                    </span>
                    {item.status === 'waiting' ? (
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                            {(() => { const days = daysWaiting(item.submittedAt, today); return days === 1 ? '1 dia em análise' : `${days} dias em análise`; })()}
                        </span>
                    ) : difference ? (
                        <span className={`font-bold ${difference.value < 0 ? 'text-emerald-600 dark:text-emerald-400' : difference.value > 0 ? 'text-amber-600 dark:text-amber-400' : ''}`}>
                            {formatDifference(difference)}
                        </span>
                    ) : item.decidedAt ? (
                        <span>{`Decidido em ${formatDateInBrazil(item.decidedAt, 'date')}`}</span>
                    ) : null}
                </div>
                {onDecide && (
                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                        <Button type="button" size="sm" variant="secondary" onClick={() => onDecide('reject')}>Rejeitar</Button>
                        <Button type="button" size="sm" onClick={() => onDecide('approve')}>Aprovar</Button>
                    </div>
                )}
            </div>
        </li>
    );
};

interface OrderBudgetsDashboardProps {
    currentUser: User | null;
    onOpenOrder: (orderId: string) => void;
}

export const OrderBudgetsDashboard: React.FC<OrderBudgetsDashboardProps> = ({ currentUser, onOpenOrder }) => {
    const { canView, loading } = usePermissions();
    if (loading) return <div className="py-16 flex justify-center"><Loading size="md" /></div>;
    if (!canView('dashboard_orders_budgets')) {
        return <p className="p-6 text-center text-sm text-slate-500">Seu perfil não tem permissão para ver a aba Orçamentos.</p>;
    }
    return <BudgetsOverview currentUser={currentUser} onOpenOrder={onOpenOrder} />;
};

const BudgetsOverview: React.FC<OrderBudgetsDashboardProps> = ({ currentUser, onOpenOrder }) => {
    const { canView } = usePermissions();
    const { isV2 } = useUiVersion();
    /** Mesma permissão da aba Orçamentos da OS; o banco confere de novo. */
    const canDecide = canView('orders_budgets_approve_disapprove');
    const queryClient = useQueryClient();
    const [decision, setDecision] = useState<{ budget: OrderBudgetOverview; mode: 'approve' | 'reject' } | null>(null);
    const closeDecision = (reload: boolean) => {
        const decided = decision;
        setDecision(null);
        if (!reload || !decided) return;
        void queryClient.invalidateQueries({ queryKey: ['order-budgets-overview'] });
        void queryClient.invalidateQueries({ queryKey: ['order-budgets', decided.budget.orderId] });
    };
    const today = getBrazilDateInputValue();
    const [filters, setFilters] = useState<BudgetFilters>(() => defaultBudgetFilters(today));
    /** Calendário aberto, com o período em edição. */
    const [editingPeriod, setEditingPeriod] = useState<DateRange | null>(null);
    const [choosingContract, setChoosingContract] = useState(false);
    const [status, setStatus] = useState<StatusFilter>('waiting');

    const { data: budgets = [], isPending, isError, refetch } = useQuery({
        queryKey: ['order-budgets-overview'],
        queryFn: () => dataService.getOrderBudgetsOverview(),
    });

    // Mesma lista do painel de Visitas: contratos em que o usuário é manager ou viewer (super admin: todos).
    const isSuper = !!currentUser?.isAdminSuper;
    const { data: contracts = [], isPending: contractsPending } = useQuery({
        queryKey: ['contracts-for-dashboard', currentUser?.id, isSuper],
        queryFn: () => dataService.getContractsForVisitsDashboard(String(currentUser!.id), isSuper),
        enabled: !!currentUser,
    });
    const contractOptions = useMemo(() => contractFilterOptions(contracts), [contracts]);
    /** "Todos" = os contratos da lista; o super admin vê também os sem contrato. */
    const visible = useMemo(() => {
        if (isSuper) return budgets;
        const allowed = new Set(contracts.map(c => String(c.id)));
        return budgets.filter(b => b.contractId && allowed.has(b.contractId));
    }, [budgets, contracts, isSuper]);

    const filtered = useMemo(() => filterBudgets(visible, filters), [visible, filters]);
    const summary = useMemo(() => summarizeOverview(filtered, today), [filtered, today]);
    const list = useMemo(() => {
        const shown = status === 'all' ? filtered : filtered.filter(b => b.status === status);
        // Em análise: o mais antigo primeiro (é o que mais precisa de atenção).
        return status === 'waiting'
            ? [...shown].sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''))
            : shown;
    }, [filtered, status]);

    const set = (values: Partial<BudgetFilters>) => setFilters(current => ({ ...current, ...values }));
    const applyPeriod = () => {
        if (!editingPeriod) return;
        const start = editingPeriod.start || today;
        const end = editingPeriod.end || start;
        set(start <= end ? { start, end } : { start: end, end: start });
        setEditingPeriod(null);
    };
    const toggle = (next: StatusFilter) => setStatus(current => (current === next ? 'all' : next));

    if (isPending || (contractsPending && !!currentUser)) return <div className="py-16 flex justify-center"><Loading size="md" /></div>;
    if (isError) {
        return (
            <div className="py-12 text-center text-sm text-slate-500 space-y-2">
                <p>Não foi possível carregar os orçamentos.</p>
                <button type="button" className="text-primary font-bold" onClick={() => refetch()}>Tentar de novo</button>
            </div>
        );
    }

    const { drafts, waiting, approved, rejected } = summary;
    return (
        <div className="p-4 space-y-4 pb-32 w-full">
            {/* Estilo Novo: mesma faixa de filtros do painel de Visitas. */}
            <div className={isV2
                ? '-mx-4 -mt-4 flex min-h-[52px] flex-wrap items-center gap-x-2 border-b border-fg/10 bg-surface px-3 py-1 md:px-4'
                : 'flex flex-wrap items-center gap-3'}>
                {isV2 ? (
                    <button
                        type="button"
                        onClick={() => setEditingPeriod({ start: filters.start, end: filters.end })}
                        aria-label={`Período das decisões: ${formatPeriodLabel(filters.start, filters.end)}`}
                        title="Período das decisões"
                        className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-3.5 ${TOOLBAR_PILL} ${TOOLBAR_FOCUS}`}
                    >
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">calendar_month</span>
                        <span className="text-fg-muted">Decisões:</span>
                        <span className="font-semibold tabular-nums">{formatPeriodLabel(filters.start, filters.end)}</span>
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={() => setEditingPeriod({ start: filters.start, end: filters.end })}
                        aria-label="Período das decisões"
                        className="group flex items-center h-[42px] gap-3 bg-white dark:bg-slate-800 pl-1 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-primary/50 transition-all shadow-sm hover:shadow-md active:scale-[0.98]"
                    >
                        <span className="w-8 h-8 rounded-lg bg-slate-50 dark:bg-slate-700/50 shrink-0 flex items-center justify-center group-hover:bg-primary/10 group-hover:text-primary transition-colors text-slate-400">
                            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">calendar_month</span>
                        </span>
                        <span className="flex flex-col items-start">
                            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider leading-none">Período das decisões</span>
                            <span className="text-[12px] font-black text-slate-700 dark:text-slate-200 tracking-tight tabular-nums">
                                {`${formatDateInBrazil(filters.start, 'date')} - ${formatDateInBrazil(filters.end, 'date')}`}
                            </span>
                        </span>
                    </button>
                )}
                <FilterSelect
                    label="Contrato"
                    value={filters.contractIds}
                    options={() => contractOptions}
                    onClick={() => setChoosingContract(true)}
                    onClear={() => set({ contractIds: [] })}
                />
            </div>

            <DateRangeModal
                isOpen={!!editingPeriod}
                onClose={() => setEditingPeriod(null)}
                value={editingPeriod}
                onChange={setEditingPeriod}
                onApply={applyPeriod}
            />
            <Modal isOpen={choosingContract} onClose={() => setChoosingContract(false)} title="Filtrar por Contrato" maxWidth="md" compact>
                <FilterSelectionContent
                    label="Contrato"
                    options={contractOptions}
                    initialValue={filters.contractIds}
                    explicit
                    onConfirm={value => { set({ contractIds: value }); setChoosingContract(false); }}
                />
            </Modal>

            {/* Mesmos cards do painel de Visitas; tocar filtra a lista. */}
            <div className="flex gap-4 overflow-x-auto no-scrollbar py-2 px-1 -mx-1 w-full">
                <StatCard className="flex-1" icon="apps" label="Todos" color="text-slate-400"
                    count={drafts.count + waiting.count + approved.count + rejected.count}
                    totalValue={drafts.total + waiting.total + approved.final + rejected.total}
                    active={status === 'all'} onClick={() => setStatus('all')} />
                <StatCard className="flex-1" icon="edit_note" label="Rascunhos" color="text-slate-500"
                    count={drafts.count} totalValue={drafts.total}
                    active={status === 'draft'} onClick={() => toggle('draft')} />
                <StatCard className="flex-1" icon="hourglass_top" label="Em análise" color="text-amber-500"
                    count={waiting.count} totalValue={waiting.total}
                    active={status === 'waiting'} onClick={() => toggle('waiting')} />
                <StatCard className="flex-1" icon="task_alt" label="Aprovados" color="text-emerald-500"
                    count={approved.count} totalValue={approved.final}
                    active={status === 'approved'} onClick={() => toggle('approved')} />
                <StatCard className="flex-1" icon="cancel" label="Rejeitados" color="text-rose-500"
                    count={rejected.count} totalValue={rejected.total}
                    active={status === 'rejected'} onClick={() => toggle('rejected')} />
                <StatCard className="flex-1" icon="savings" label={`Economia${percent(approved.savingsPercent)}`}
                    color={approved.savings < 0 ? 'text-amber-500' : 'text-emerald-500'}
                    count={approved.cheaper.count} totalValue={approved.savings} />
            </div>

            <section className="space-y-2">
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {status === 'all' ? 'Todos os orçamentos' : STATUS[status].label} ({list.length})
                </h2>
                {list.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-400">Nenhum orçamento no filtro.</p>
                ) : (
                    <ul className="space-y-2">
                        {list.map(item => (
                            <BudgetRow key={item.id} item={item} today={today} onOpen={() => onOpenOrder(item.orderId)}
                                onDecide={canDecide && item.status === 'waiting' ? mode => setDecision({ budget: item, mode }) : undefined} />
                        ))}
                    </ul>
                )}
            </section>

            <section className="space-y-2">
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Economia</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <GroupTable nameLabel="Empresas" groups={summary.byCompany} />
                    <GroupTable nameLabel="Contratos" groups={summary.byContract} />
                </div>
            </section>
            {decision && (
                <OrderBudgetDecisionModal
                    budget={decision.budget}
                    mode={decision.mode}
                    onClose={() => closeDecision(false)}
                    onDecided={() => closeDecision(true)}
                />
            )}
        </div>
    );
};
