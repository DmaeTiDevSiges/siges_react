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
import { AnimatedValue } from '../../components/ui/AnimatedValue';
import { Select } from '../../components/ui/Select';
import { formatCurrency, formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';
import { budgetDifference, budgetTotal, formatDifference } from '../../utils/orderBudgets';
import {
    daysWaiting, defaultBudgetFilters, filterBudgets, summarizeOverview, waitingLevel,
    type BudgetFilters, type SavingsGroup, type WaitingLevel,
} from '../../utils/orderBudgetsDashboard';

/**
 * Aba Orçamentos (Gestão): o que espera aprovação e quanto se economizou.
 * Quem tem a permissão aprova ou rejeita direto na lista.
 */

type StatusFilter = OrderBudgetStatus | 'all';

const STATUS: Record<OrderBudgetStatus, { label: string; badge: StatusType }> = {
    draft: { label: 'Rascunho', badge: 'inactive' },
    waiting: { label: 'Em análise', badge: 'pending' },
    approved: { label: 'Aprovado', badge: 'active' },
    rejected: { label: 'Rejeitado', badge: 'error' },
};

const CARD = 'bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm';

const TITLE = 'text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400';

/** Situações na ordem do filtro. */
const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
    { value: 'waiting', label: 'Em análise' },
    { value: 'draft', label: 'Rascunhos' },
    { value: 'approved', label: 'Aprovados' },
    { value: 'rejected', label: 'Rejeitados' },
    { value: 'all', label: 'Todos' },
];

const WAITING_LEVELS: { level: WaitingLevel; label: string; text: string; bar: string }[] = [
    { level: 'recent', label: 'Até 3 dias', text: 'text-slate-600 dark:text-slate-300', bar: 'bg-slate-400' },
    { level: 'attention', label: '4 a 7 dias', text: 'text-amber-700 dark:text-amber-400', bar: 'bg-amber-500' },
    { level: 'late', label: 'Mais de 7 dias', text: 'text-rose-600 dark:text-rose-400', bar: 'bg-rose-500' },
];
const levelText = (days: number) => WAITING_LEVELS.find(l => l.level === waitingLevel(days))!.text;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const percent = (value: number | null) => (value === null ? '' : ` (${value.toFixed(1).replace('.', ',')}%)`);

const savingsText = (value: number) => (value > 0 ? 'text-emerald-600 dark:text-emerald-400'
    : value < 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white');

/** Número principal com o que ajuda a lê-lo embaixo. */
const Indicator: React.FC<{
    title: string; value: number; memoryKey: string; suffix?: string; className?: string; valueClass?: string; children: React.ReactNode;
}> = ({ title, value, memoryKey, suffix = '', className = '', valueClass = 'text-slate-900 dark:text-white', children }) => (
    <section className={`${CARD} p-4 min-w-0 ${className}`} aria-label={title}>
        <h2 className={TITLE}>{title}</h2>
        <p className={`mt-1 text-lg sm:text-2xl font-black tabular-nums break-words ${valueClass}`}>
            <AnimatedValue memoryKey={`orcamentos:${memoryKey}`} value={value} format={formatCurrency} />
            {suffix && <span className="text-sm font-bold">{suffix}</span>}
        </p>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">{children}</div>
    </section>
);

/** Quantos estão em análise em cada faixa de dias. */
const WaitingAging: React.FC<{ aging: Record<WaitingLevel, number>; total: number }> = ({ aging, total }) => (
    <section className={`${CARD} p-4 space-y-3`} aria-label="Tempo em análise">
        <h2 className={TITLE}>Tempo em análise</h2>
        {total === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Nenhum orçamento em análise.</p>
        ) : (
            <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-xs tabular-nums">
                {WAITING_LEVELS.map(({ level, label, text, bar }) => (
                    <div key={level} className="contents">
                        <dt className="text-slate-600 dark:text-slate-300">{label}</dt>
                        <dd aria-hidden="true" className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className={`h-full rounded-full ${bar}`} style={{ width: `${(aging[level] / total) * 100}%` }} />
                        </dd>
                        <dd className={`text-right font-bold ${text}`}>{aging[level]}</dd>
                    </div>
                ))}
            </dl>
        )}
    </section>
);

type GroupBy = 'company' | 'contract';
const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
    { value: 'company', label: 'Empresa' },
    { value: 'contract', label: 'Contrato' },
];

const SavingsPanel: React.FC<{ byCompany: SavingsGroup[]; byContract: SavingsGroup[] }> = ({ byCompany, byContract }) => {
    const [groupBy, setGroupBy] = useState<GroupBy>('company');
    const groups = groupBy === 'company' ? byCompany : byContract;
    const head = 'pb-1 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400';
    const cell = 'py-1.5 border-t border-slate-100 dark:border-slate-800';
    return (
        <section className={`${CARD} p-4 space-y-3`} aria-label="Economia no período por grupo">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className={TITLE}>{groups.length > 0 ? 'Economia por' : 'Economia'}</h2>
                {groups.length > 0 && (
                    <div className="w-36">
                        <Select pill aria-label="Agrupar economia por" options={GROUP_OPTIONS} value={groupBy}
                            onChange={e => setGroupBy(e.target.value as GroupBy)} />
                    </div>
                )}
            </div>
            {groups.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Nenhum orçamento aprovado no período.</p>
            ) : (
                // Uma grade só para cabeçalho e linhas: as colunas ficam alinhadas.
                <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 text-xs tabular-nums">
                    <span className={head}>{groupBy === 'company' ? 'Empresa' : 'Contrato'}</span>
                    <span className={`${head} text-right`}>Aprovados</span>
                    <span className={`${head} text-right`}>Economia</span>
                    {groups.map(group => (
                        <React.Fragment key={group.id}>
                            <span className={`${cell} min-w-0 break-words text-slate-600 dark:text-slate-300`}>{group.name}</span>
                            <span className={`${cell} text-right text-slate-600 dark:text-slate-300`}>{group.count}</span>
                            <span className={`${cell} text-right font-bold ${savingsText(group.savings)}`}>{formatCurrency(group.savings)}</span>
                        </React.Fragment>
                    ))}
                </div>
            )}
        </section>
    );
};

const BudgetRow: React.FC<{
    item: OrderBudgetOverview; today: string; onOpen: () => void;
    /** Presente quando o usuário pode aprovar/rejeitar e o orçamento está em análise. */
    onDecide?: (mode: 'approve' | 'reject') => void;
    /** Só quando a lista mistura situações. */
    showStatus: boolean;
}> = ({ item, today, onOpen, onDecide, showStatus }) => {
    const status = STATUS[item.status as keyof typeof STATUS];
    const initial = budgetTotal(item.initial);
    const final = item.final ? budgetTotal(item.final) : null;
    const days = daysWaiting(item.submittedAt, today);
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
                    {showStatus && status && <StatusBadge status={status.badge} label={status.label} size="sm" />}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    <span>
                        {`Inicial ${formatCurrency(initial)}`}
                        {final !== null && ` · Final ${formatCurrency(final)}`}
                    </span>
                    {item.status === 'waiting' ? (
                        <span className={`font-bold ${levelText(days)}`}>
                            {plural(days, 'dia em análise', 'dias em análise')}
                        </span>
                    ) : difference ? (
                        <span className={`font-bold ${difference.value < 0 ? 'text-emerald-600 dark:text-emerald-400' : difference.value > 0 ? 'text-amber-600 dark:text-amber-400' : ''}`}>
                            {formatDifference(difference)}
                        </span>
                    ) : item.decidedAt ? (
                        <span>{`Decidido em ${formatDateInBrazil(item.decidedAt, 'date')}`}</span>
                    ) : null}
                    {onDecide && (
                        <div className="ml-auto flex gap-2">
                            <Button type="button" size="sm" variant="secondary" onClick={() => onDecide('reject')}>Rejeitar</Button>
                            <Button type="button" size="sm" onClick={() => onDecide('approve')}>Aprovar</Button>
                        </div>
                    )}
                </div>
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
    const counts: Record<StatusFilter, number> = {
        waiting: waiting.count, draft: drafts.count, approved: approved.count, rejected: rejected.count, all: filtered.length,
    };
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

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <Indicator className="col-span-2 lg:col-span-1" title="Aguardando decisão" memoryKey="em-analise" value={waiting.total}>
                    <p>{plural(waiting.count, 'orçamento', 'orçamentos')}</p>
                    {waiting.count > 0 && (
                        <p className={`font-bold ${levelText(waiting.oldestDays)}`}>
                            {waiting.oldestDays === 0 ? 'Mais antigo: enviado hoje' : `Mais antigo há ${plural(waiting.oldestDays, 'dia', 'dias')}`}
                        </p>
                    )}
                </Indicator>
                <Indicator title="Aprovado no período" memoryKey="aprovado" value={approved.final}>
                    <p>{plural(approved.count, 'aprovado', 'aprovados')}</p>
                    <p>{plural(rejected.count, 'rejeitado', 'rejeitados')}</p>
                </Indicator>
                <Indicator title="Economia no período" memoryKey="economia" value={approved.savings}
                    suffix={percent(approved.savingsPercent)} valueClass={savingsText(approved.savings)}>
                    <p>{plural(approved.cheaper.count, 'mais barato', 'mais baratos')}</p>
                    <p>{plural(approved.pricier.count, 'mais caro', 'mais caros')}</p>
                </Indicator>
            </div>

            <div role="group" aria-label="Situação" className="flex flex-wrap gap-2">
                {STATUS_FILTERS.map(({ value, label }) => {
                    const active = status === value;
                    const shape = isV2
                        ? `px-3.5 ${TOOLBAR_PILL} ${TOOLBAR_FOCUS}`
                        : 'h-11 px-3 rounded-xl border text-xs font-bold bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300';
                    return (
                        <button key={value} type="button" aria-pressed={active} onClick={() => setStatus(value)}
                            className={`cursor-pointer whitespace-nowrap ${shape} ${active ? '!bg-primary !text-white' : ''}`}>
                            {label} <span className="font-black tabular-nums">{counts[value]}</span>
                        </button>
                    );
                })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                <section className="lg:col-span-2 min-w-0" aria-label="Orçamentos">
                    {list.length === 0 ? (
                        <p className={`${CARD} py-8 text-center text-sm text-slate-500 dark:text-slate-400`}>
                            {status === 'waiting' ? 'Nenhum orçamento aguardando decisão.' : 'Nenhum orçamento no filtro.'}
                        </p>
                    ) : (
                        <ul className="space-y-2">
                            {list.map(item => (
                                <BudgetRow key={item.id} item={item} today={today} showStatus={status === 'all'} onOpen={() => onOpenOrder(item.orderId)}
                                    onDecide={canDecide && item.status === 'waiting' ? mode => setDecision({ budget: item, mode }) : undefined} />
                            ))}
                        </ul>
                    )}
                </section>
                <div className="space-y-3 min-w-0">
                    <WaitingAging aging={waiting.aging} total={waiting.count} />
                    <SavingsPanel byCompany={summary.byCompany} byContract={summary.byContract} />
                </div>
            </div>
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
