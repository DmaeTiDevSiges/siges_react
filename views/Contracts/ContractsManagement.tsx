import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import {
    ContractAlert,
    ContractManagementRow,
    DeadlineStatus,
    getAlerts,
    getBalance,
    getDeadlineStatus,
    getExecutedRatio,
    summarize,
} from '../../services/companies/contractsManagement';
import { formatCurrency, formatDateInBrazil } from '../../utils/formatters';
import { PageHeader } from '../../components/ui/PageHeader';
import { FilterSelect } from '../../components/ui/FilterSelect';
import { FilterSelectionContent } from '../../components/ui/FilterSelectionContent';
import { Modal } from '../../components/ui/Modal';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatusBadge, StatusType } from '../../components/ui/StatusBadge';
import { Avatar } from '../../components/ui/Avatar';

interface ContractsManagementProps {
    onSelect: (contractId: string) => void;
}

const STATUS_FILTERS = ['Todos', 'Ativos', 'Inativos'];
const DEADLINE_FILTERS = ['Todos', 'Até 30 dias', 'Até 60 dias', 'Até 90 dias', 'Vencidos'];

type FilterKey = 'status' | 'deadline';

const ALERT_LABEL: Record<ContractAlert, string> = {
    vencendo: 'Vencendo',
    'sem-valor': 'Sem valor',
    'saldo-baixo': 'Saldo baixo',
    'sem-gestor': 'Sem gestor',
    estourado: 'Estourado',
};

const ALERT_STRIP_LABEL: Record<ContractAlert, string> = {
    vencendo: 'vencendo',
    'sem-valor': 'sem valor',
    'saldo-baixo': 'com saldo baixo',
    'sem-gestor': 'sem gestor',
    estourado: 'estourado(s)',
};

const DEADLINE_BADGE: Record<DeadlineStatus, { status: StatusType; label: string }> = {
    'sem-prazo': { status: 'inactive', label: 'Sem prazo' },
    vencido: { status: 'error', label: 'Vencido' },
    'ate-30': { status: 'error', label: 'Até 30 dias' },
    'ate-60': { status: 'expiring', label: 'Até 60 dias' },
    'ate-90': { status: 'pending', label: 'Até 90 dias' },
    ok: { status: 'active', label: 'No prazo' },
};

// Cada filtro de prazo aceita as faixas acumuladas (30 ⊂ 60 ⊂ 90), como no painel.
const matchesDeadlineFilter = (filter: string, status: DeadlineStatus): boolean => {
    switch (filter) {
        case 'Até 30 dias': return status === 'ate-30';
        case 'Até 60 dias': return status === 'ate-30' || status === 'ate-60';
        case 'Até 90 dias': return status === 'ate-30' || status === 'ate-60' || status === 'ate-90';
        case 'Vencidos': return status === 'vencido';
        default: return true;
    }
};

const Kpi: React.FC<{
    testId: string;
    label: string;
    value: string;
    /** Com onClick o cartão vira um botão que liga/desliga um filtro. */
    onClick?: () => void;
    active?: boolean;
}> = ({ testId, label, value, onClick, active = false }) => {
    const base = 'p-3 rounded-xl bg-white dark:bg-card-dark border shadow-sm text-left';
    const content = (
        <>
            <p className="text-xs text-slate-500">{label}</p>
            <p data-testid={testId} className="text-base font-bold text-slate-900 dark:text-white">{value}</p>
        </>
    );
    if (!onClick) return <div className={`${base} border-slate-100 dark:border-slate-800`}>{content}</div>;
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={`${base} transition-all hover:border-primary/50 active:scale-[0.98] ${active ? 'border-primary ring-2 ring-primary/30' : 'border-slate-100 dark:border-slate-800'}`}
        >
            {content}
        </button>
    );
};

export const ContractsManagement: React.FC<ContractsManagementProps> = ({ onSelect }) => {
    const [statusFilter, setStatusFilter] = useState('Ativos');
    const [deadlineFilter, setDeadlineFilter] = useState('Todos');
    const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);

    // Card de vencimento: liga/desliga o filtro de prazo. A contagem do card só considera
    // contratos ativos, então o clique também volta a situação para "Ativos".
    const toggleDeadline = (value: string) => {
        if (deadlineFilter === value) {
            setDeadlineFilter('Todos');
            return;
        }
        setDeadlineFilter(value);
        setStatusFilter('Ativos');
    };

    const { data: rows = [], isPending: loading, isError } = useQuery({
        queryKey: ['contracts-management'],
        queryFn: () => dataService.getContractsManagement(),
    });

    const now = useMemo(() => new Date(), [rows]);
    const summary = useMemo(() => summarize(rows, now), [rows, now]);

    const alertCounts = useMemo(() => {
        const counts: Record<ContractAlert, number> = { vencendo: 0, 'saldo-baixo': 0, 'sem-gestor': 0, estourado: 0, 'sem-valor': 0 };
        rows.filter(r => r.isAvailable).forEach(r => getAlerts(r, now).forEach(a => { counts[a] += 1; }));
        return counts;
    }, [rows, now]);

    const filtered = useMemo(() => {
        return rows.filter((r: ContractManagementRow) => {
            if (statusFilter === 'Ativos' && !r.isAvailable) return false;
            if (statusFilter === 'Inativos' && r.isAvailable) return false;
            return matchesDeadlineFilter(deadlineFilter, getDeadlineStatus(r, now));
        });
    }, [rows, statusFilter, deadlineFilter, now]);

    if (loading) return <div className="p-8 text-center text-slate-500">Carregando contratos...</div>;
    if (isError) {
        return (
            <EmptyState
                message="Não foi possível carregar a gestão de contratos. Tente novamente em instantes."
                icon="error"
            />
        );
    }

    const alertsToShow = (Object.keys(alertCounts) as ContractAlert[]).filter(a => alertCounts[a] > 0);

    return (
        <div className="flex flex-col h-full">
            <PageHeader>
                <div data-testid="contracts-filters" className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
                    <FilterSelect
                        label="SITUAÇÃO"
                        value={statusFilter}
                        onClick={() => setOpenFilter('status')}
                        onClear={() => setStatusFilter('Todos')}
                    />
                    <FilterSelect
                        label="PRAZO"
                        value={deadlineFilter}
                        onClick={() => setOpenFilter('deadline')}
                        onClear={() => setDeadlineFilter('Todos')}
                    />
                </div>
            </PageHeader>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 px-4 pt-3">
                <Kpi testId="kpi-exp30" label="Vencendo em 30 dias" value={String(summary.expiring30)} onClick={() => toggleDeadline('Até 30 dias')} active={deadlineFilter === 'Até 30 dias'} />
                <Kpi testId="kpi-exp60" label="Vencendo em 60 dias" value={String(summary.expiring60)} onClick={() => toggleDeadline('Até 60 dias')} active={deadlineFilter === 'Até 60 dias'} />
                <Kpi testId="kpi-exp90" label="Vencendo em 90 dias" value={String(summary.expiring90)} onClick={() => toggleDeadline('Até 90 dias')} active={deadlineFilter === 'Até 90 dias'} />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 px-4 pt-3 pb-3">
                <Kpi testId="kpi-active" label="Contratos ativos" value={String(summary.activeCount)} />
                <Kpi testId="kpi-total" label="Contratado" value={formatCurrency(summary.totalValue)} />
                <Kpi testId="kpi-executed" label="Aprovado" value={formatCurrency(summary.executedValue)} />
                <Kpi testId="kpi-balance" label="Saldo" value={formatCurrency(summary.balance)} />
            </div>

            {summary.noValueCount > 0 && summary.noValueExecuted > 0 && (
                <div data-testid="no-value-note" className="mx-4 mb-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-sm text-slate-600 dark:text-slate-300">
                    {summary.noValueCount} {summary.noValueCount === 1 ? 'contrato sem valor' : 'contratos sem valor'}: {formatCurrency(summary.noValueExecuted)} aprovados ficam fora do saldo.
                </div>
            )}

            {alertsToShow.length > 0 && (
                <div data-testid="alerts-strip" className="mx-4 mb-3 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-sm text-amber-800 dark:text-amber-300 flex flex-wrap gap-x-4 gap-y-1">
                    {alertsToShow.map(a => (
                        <span key={a}>{alertCounts[a]} {ALERT_STRIP_LABEL[a]}</span>
                    ))}
                </div>
            )}

            <div className="flex flex-col gap-3 px-4 pb-32 overflow-y-auto no-scrollbar">
                {filtered.length === 0 ? (
                    <EmptyState message="Nenhum contrato encontrado." icon="description" />
                ) : (
                    filtered.map(r => {
                        const ratio = getExecutedRatio(r);
                        const balance = getBalance(r);
                        const deadline = getDeadlineStatus(r, now);
                        const badge = DEADLINE_BADGE[deadline];
                        const alerts = getAlerts(r, now);
                        const barPct = ratio == null ? 0 : Math.min(ratio, 1) * 100;
                        const over = ratio != null && ratio > 1;
                        return (
                            <div
                                key={r.contractId}
                                data-testid={`contract-row-${r.contractId}`}
                                onClick={() => onSelect(r.contractId)}
                                className="cursor-pointer"
                            >
                                <Card className="group relative bg-white dark:bg-[#0f172a] rounded-[24px]! p-5 transition-all border-none! shadow-lg dark:shadow-2xl hover:shadow-primary/10 flex flex-col gap-6">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Avatar src={r.logoUrl ?? undefined} alt={r.clientName || r.code || ''} size="sm" shape="rounded" />
                                            <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none truncate">
                                                {r.clientName || '—'}
                                            </span>
                                        </div>
                                        <StatusBadge status={badge.status} label={badge.label} size="sm" />
                                    </div>

                                    <div className="flex flex-col gap-1.5 min-w-0">
                                        <h3 className="text-xl font-bold text-slate-900 dark:text-white leading-tight group-hover:text-primary transition-colors">
                                            {r.code || 'S/N'}
                                        </h3>
                                        <span className="text-[11px] font-black text-slate-400 uppercase tracking-tight">
                                            Gestor: {r.managerNames.length ? r.managerNames.join(', ') : '—'}
                                        </span>
                                        <div className="flex items-center gap-3 mt-2">
                                            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                                <div
                                                    className={`h-full ${over ? 'bg-red-500' : 'bg-primary'}`}
                                                    style={{ width: `${barPct}%` }}
                                                />
                                            </div>
                                            <span className="text-sm font-semibold w-12 text-right">
                                                {ratio == null ? '—' : `${Math.round(ratio * 100)}%`}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800/50 flex flex-col gap-4">
                                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 dark:text-slate-500">
                                            <div className="flex items-center gap-2">
                                                <span className="material-symbols-outlined text-[14px] opacity-50">calendar_today</span>
                                                <span>{r.dateStart ? formatDateInBrazil(r.dateStart, 'date') : '—'}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="material-symbols-outlined text-[14px] opacity-50">event_available</span>
                                                <span>{r.dateEnd ? formatDateInBrazil(r.dateEnd, 'date') : '—'}</span>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/30">
                                            <div data-testid="row-contracted" className="flex flex-col gap-0.5 px-2.5 py-1.5 bg-blue-500/5 border border-blue-500/10 rounded-xl min-w-[70px]">
                                                <span className="text-[8px] font-black text-blue-500 dark:text-blue-400/70 uppercase leading-none">Contratado</span>
                                                <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 leading-none">{r.totalValue == null ? '—' : formatCurrency(r.totalValue)}</span>
                                            </div>
                                            <div data-testid="row-executed" className="flex flex-col gap-0.5 px-2.5 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl min-w-[70px]">
                                                <span className="text-[8px] font-black text-emerald-600 dark:text-emerald-500/70 uppercase leading-none">Aprovado</span>
                                                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 leading-none">{formatCurrency(r.executedValue)}</span>
                                            </div>
                                            <div
                                                data-testid="row-balance"
                                                className={`flex flex-col items-end gap-0.5 px-3 py-1.5 border rounded-xl ml-auto ${balance != null && balance < 0 ? 'bg-red-500/10 border-red-500/20' : 'bg-amber-500/5 border-amber-500/10'}`}
                                            >
                                                <span className={`text-[8px] font-black uppercase leading-none ${balance != null && balance < 0 ? 'text-red-500' : 'text-amber-500 dark:text-amber-400/70'}`}>Saldo</span>
                                                <span className={`text-[11px] font-bold leading-none ${balance != null && balance < 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}>{balance == null ? '—' : formatCurrency(balance)}</span>
                                            </div>
                                        </div>

                                        {alerts.length > 0 && (
                                            <div className="flex flex-wrap gap-1">
                                                {alerts.map(a => (
                                                    <span key={a} className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                                        {ALERT_LABEL[a]}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </Card>
                            </div>
                        );
                    })
                )}
            </div>

            <Modal
                isOpen={openFilter !== null}
                onClose={() => setOpenFilter(null)}
                title={openFilter === 'deadline' ? 'Filtrar por PRAZO' : 'Filtrar por SITUAÇÃO'}
                maxWidth="md"
                compact
            >
                {openFilter && (
                    <FilterSelectionContent
                        label={openFilter === 'deadline' ? 'PRAZO' : 'SITUAÇÃO'}
                        options={(openFilter === 'deadline' ? DEADLINE_FILTERS : STATUS_FILTERS).map(v => ({ value: v, label: v }))}
                        initialValue={[openFilter === 'deadline' ? deadlineFilter : statusFilter]}
                        single
                        onConfirm={([value]) => {
                            if (value) (openFilter === 'deadline' ? setDeadlineFilter : setStatusFilter)(value);
                            setOpenFilter(null);
                        }}
                    />
                )}
            </Modal>
        </div>
    );
};
