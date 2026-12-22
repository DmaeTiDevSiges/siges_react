import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { OrderBudgetOverview, OrderBudgetStatus } from '../../types';
import { dataService } from '../../services/dataService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { Loading } from '../../components/ui/Loading';
import { Select } from '../../components/ui/Select';
import { StatusBadge, type StatusType } from '../../components/ui/StatusBadge';
import { formatCurrency, formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';
import { budgetDifference, budgetTotal, formatDifference } from '../../utils/orderBudgets';
import {
    BUDGET_PERIODS, daysWaiting, filterBudgets, summarizeOverview, type BudgetFilters, type BudgetPeriod, type SavingsGroup,
} from '../../utils/orderBudgetsDashboard';

/**
 * Aba Orçamentos (Gestão): o que espera aprovação e quanto se economizou.
 * Só leitura; aprovar e rejeitar continuam na aba Orçamentos da OS.
 */

type StatusFilter = 'waiting' | 'approved' | 'rejected' | 'all';

const STATUS: Record<Exclude<OrderBudgetStatus, 'draft'>, { label: string; badge: StatusType }> = {
    waiting: { label: 'Em análise', badge: 'pending' },
    approved: { label: 'Aprovado', badge: 'active' },
    rejected: { label: 'Rejeitado', badge: 'error' },
};

const CARD = 'bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm';

const percent = (value: number | null) => (value === null ? '' : ` (${value.toFixed(1).replace('.', ',')}%)`);

const SummaryCard: React.FC<{
    icon: string; tone: string; label: string; value: string; detail?: string; active?: boolean; onClick?: () => void;
}> = ({ icon, tone, label, value, detail, active, onClick }) => {
    const body = (
        <>
            <span aria-hidden="true" className={`material-symbols-outlined text-[22px] ${tone}`}>{icon}</span>
            <p className="mt-2 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
            <p className={`text-lg sm:text-xl font-black tabular-nums ${tone}`}>{value}</p>
            {detail && <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{detail}</p>}
        </>
    );
    const classes = `${CARD} p-4 text-left w-full ${active ? 'ring-2 ring-primary' : ''}`;
    return onClick
        ? <button type="button" className={`${classes} hover:border-primary/40 transition-colors`} onClick={onClick} aria-pressed={active}>{body}</button>
        : <div className={classes}>{body}</div>;
};

const GroupTable: React.FC<{ title: string; groups: SavingsGroup[] }> = ({ title, groups }) => (
    <section className={`${CARD} p-4`}>
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">{title}</h3>
        {groups.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhum orçamento aprovado no filtro.</p>
        ) : (
            <div className="text-[11px] sm:text-xs tabular-nums">
                <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 pb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    <span>Nome</span><span className="text-right">Aprovados</span><span className="text-right">Economia</span>
                </div>
                {groups.map(group => (
                    <div key={group.id} className="grid grid-cols-[1fr_auto_auto] gap-x-3 py-1 border-t border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                        <span className="min-w-0 break-words">{group.name}</span>
                        <span className="text-right">{group.count}</span>
                        <span className={`text-right font-bold ${group.savings > 0 ? 'text-emerald-600 dark:text-emerald-400' : group.savings < 0 ? 'text-amber-600 dark:text-amber-400' : ''}`}>
                            {formatCurrency(group.savings)}
                        </span>
                    </div>
                ))}
            </div>
        )}
    </section>
);

const BudgetRow: React.FC<{ item: OrderBudgetOverview; today: string; onOpen: () => void }> = ({ item, today, onOpen }) => {
    const status = STATUS[item.status as keyof typeof STATUS];
    const initial = budgetTotal(item.initial);
    const final = item.final ? budgetTotal(item.final) : null;
    const difference = final === null ? null : budgetDifference(initial, final);
    return (
        <li>
            <button type="button" onClick={onOpen}
                className={`${CARD} w-full p-3 text-left hover:border-primary/40 transition-colors space-y-1`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-800 dark:text-white break-words">{item.description}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                            {[item.orderMask && `OS ${item.orderMask}`, item.companyDescription, item.contractDescription].filter(Boolean).join(' · ')}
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
            </button>
        </li>
    );
};

export const OrderBudgetsDashboard: React.FC<{ onOpenOrder: (orderId: string) => void }> = ({ onOpenOrder }) => {
    const { canView, loading } = usePermissions();
    if (loading) return <div className="py-16 flex justify-center"><Loading size="md" /></div>;
    if (!canView('orders_budgets_dashboard')) {
        return <p className="p-6 text-center text-sm text-slate-500">Seu perfil não tem permissão para ver a aba Orçamentos.</p>;
    }
    return <BudgetsOverview onOpenOrder={onOpenOrder} />;
};

const BudgetsOverview: React.FC<{ onOpenOrder: (orderId: string) => void }> = ({ onOpenOrder }) => {
    const today = getBrazilDateInputValue();
    const [filters, setFilters] = useState<BudgetFilters>({ period: 'year', contractId: '', companyId: '' });
    const [status, setStatus] = useState<StatusFilter>('waiting');

    const { data: budgets = [], isPending, isError, refetch } = useQuery({
        queryKey: ['order-budgets-overview'],
        queryFn: () => dataService.getOrderBudgetsOverview(),
    });

    const contracts = useMemo(() => {
        const map = new Map(budgets.filter(b => b.contractId).map(b => [b.contractId!, b.contractDescription]));
        return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    }, [budgets]);
    const companies = useMemo(() => {
        const map = new Map(budgets.map(b => [b.companyId, b.companyDescription || `Empresa ${b.companyId}`]));
        return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    }, [budgets]);

    const filtered = useMemo(() => filterBudgets(budgets, filters, today), [budgets, filters, today]);
    const summary = useMemo(() => summarizeOverview(filtered, today), [filtered, today]);
    const list = useMemo(() => {
        const shown = status === 'all' ? filtered : filtered.filter(b => b.status === status);
        // Em análise: o mais antigo primeiro (é o que mais precisa de atenção).
        return status === 'waiting'
            ? [...shown].sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''))
            : shown;
    }, [filtered, status]);

    const set = (values: Partial<BudgetFilters>) => setFilters(current => ({ ...current, ...values }));
    const toggle = (next: StatusFilter) => setStatus(current => (current === next ? 'all' : next));

    if (isPending) return <div className="py-16 flex justify-center"><Loading size="md" /></div>;
    if (isError) {
        return (
            <div className="py-12 text-center text-sm text-slate-500 space-y-2">
                <p>Não foi possível carregar os orçamentos.</p>
                <button type="button" className="text-primary font-bold" onClick={() => refetch()}>Tentar de novo</button>
            </div>
        );
    }

    const { waiting, approved, rejected } = summary;
    const savingsTone = approved.savings > 0 ? 'text-emerald-600 dark:text-emerald-400'
        : approved.savings < 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200';

    return (
        <div className="p-4 space-y-4 pb-32 md:max-w-5xl md:mx-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select label="Período das decisões" value={filters.period}
                    options={BUDGET_PERIODS.map(p => ({ value: p.value, label: p.label }))}
                    onChange={e => set({ period: e.target.value as BudgetPeriod })} />
                <Select label="Contrato" value={filters.contractId}
                    options={[{ value: '', label: 'Todos' }, ...contracts]}
                    onChange={e => set({ contractId: e.target.value })} />
                <Select label="Prestadora" value={filters.companyId}
                    options={[{ value: '', label: 'Todas' }, ...companies]}
                    onChange={e => set({ companyId: e.target.value })} />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <SummaryCard icon="hourglass_top" tone="text-amber-600 dark:text-amber-400" label="Em análise"
                    value={String(waiting.count)}
                    detail={waiting.count ? `${formatCurrency(waiting.total)} · mais antigo há ${waiting.oldestDays} ${waiting.oldestDays === 1 ? 'dia' : 'dias'}` : 'Nada aguardando'}
                    active={status === 'waiting'} onClick={() => toggle('waiting')} />
                <SummaryCard icon="task_alt" tone="text-primary" label="Aprovados"
                    value={String(approved.count)}
                    detail={approved.count ? `Inicial ${formatCurrency(approved.initial)} · Final ${formatCurrency(approved.final)}` : undefined}
                    active={status === 'approved'} onClick={() => toggle('approved')} />
                <SummaryCard icon="savings" tone={savingsTone} label="Economia"
                    value={`${formatCurrency(approved.savings)}${percent(approved.savingsPercent)}`}
                    detail={approved.pricier.count
                        ? `${approved.cheaper.count} mais baratos (${formatCurrency(approved.cheaper.value)}) · ${approved.pricier.count} mais caros (+${formatCurrency(approved.pricier.value)})`
                        : approved.cheaper.count ? `${approved.cheaper.count} ${approved.cheaper.count === 1 ? 'orçamento ficou' : 'orçamentos ficaram'} mais barato${approved.cheaper.count === 1 ? '' : 's'}` : undefined} />
                <SummaryCard icon="cancel" tone="text-red-600 dark:text-red-400" label="Rejeitados"
                    value={String(rejected.count)}
                    detail={rejected.count ? formatCurrency(rejected.total) : undefined}
                    active={status === 'rejected'} onClick={() => toggle('rejected')} />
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
                            <BudgetRow key={item.id} item={item} today={today} onOpen={() => onOpenOrder(item.orderId)} />
                        ))}
                    </ul>
                )}
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <GroupTable title="Economia por prestadora" groups={summary.byCompany} />
                <GroupTable title="Economia por contrato" groups={summary.byContract} />
            </div>
        </div>
    );
};
