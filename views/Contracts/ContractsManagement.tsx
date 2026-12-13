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
import { FilterList } from '../../components/ui/FilterList';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatusBadge, StatusType } from '../../components/ui/StatusBadge';
import { Avatar } from '../../components/ui/Avatar';

interface ContractsManagementProps {
    onSelect: (contractId: string) => void;
}

const STATUS_FILTERS = ['Todos', 'Ativos', 'Inativos'];
const DEADLINE_FILTERS = ['Qualquer prazo', 'Até 30 dias', 'Até 60 dias', 'Até 90 dias', 'Vencidos'];

const ALERT_LABEL: Record<ContractAlert, string> = {
    vencendo: 'Vencendo',
    'saldo-baixo': 'Saldo baixo',
    'sem-gestor': 'Sem gestor',
    estourado: 'Estourado',
};

const ALERT_STRIP_LABEL: Record<ContractAlert, string> = {
    vencendo: 'vencendo',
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

const Kpi: React.FC<{ testId: string; label: string; value: string }> = ({ testId, label, value }) => (
    <div className="p-3 rounded-xl bg-white dark:bg-card-dark border border-slate-100 dark:border-slate-800 shadow-sm">
        <p className="text-xs text-slate-500">{label}</p>
        <p data-testid={testId} className="text-base font-bold text-slate-900 dark:text-white">{value}</p>
    </div>
);

export const ContractsManagement: React.FC<ContractsManagementProps> = ({ onSelect }) => {
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('Ativos');
    const [deadlineFilter, setDeadlineFilter] = useState('Qualquer prazo');

    const { data: rows = [], isPending: loading, isError } = useQuery({
        queryKey: ['contracts-management'],
        queryFn: () => dataService.getContractsManagement(),
    });

    const now = useMemo(() => new Date(), [rows]);
    const summary = useMemo(() => summarize(rows, now), [rows, now]);

    const alertCounts = useMemo(() => {
        const counts: Record<ContractAlert, number> = { vencendo: 0, 'saldo-baixo': 0, 'sem-gestor': 0, estourado: 0 };
        rows.filter(r => r.isAvailable).forEach(r => getAlerts(r, now).forEach(a => { counts[a] += 1; }));
        return counts;
    }, [rows, now]);

    const filtered = useMemo(() => {
        const term = search.trim().toLowerCase();
        return rows.filter((r: ContractManagementRow) => {
            if (statusFilter === 'Ativos' && !r.isAvailable) return false;
            if (statusFilter === 'Inativos' && r.isAvailable) return false;
            if (!matchesDeadlineFilter(deadlineFilter, getDeadlineStatus(r, now))) return false;
            if (!term) return true;
            return (r.code ?? '').toLowerCase().includes(term) || (r.clientName ?? '').toLowerCase().includes(term);
        });
    }, [rows, search, statusFilter, deadlineFilter, now]);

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
            <PageHeader
                searchProps={{ value: search, onChange: setSearch, placeholder: 'Contrato ou cliente...' }}
            />

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 px-4 pb-3">
                <Kpi testId="kpi-active" label="Contratos ativos" value={String(summary.activeCount)} />
                <Kpi testId="kpi-total" label="Contratado" value={formatCurrency(summary.totalValue)} />
                <Kpi testId="kpi-executed" label="Executado" value={formatCurrency(summary.executedValue)} />
                <Kpi testId="kpi-balance" label="Saldo" value={formatCurrency(summary.balance)} />
                <Kpi testId="kpi-exp30" label="Vencendo em 30 dias" value={String(summary.expiring30)} />
                <Kpi testId="kpi-exp60" label="Vencendo em 60 dias" value={String(summary.expiring60)} />
                <Kpi testId="kpi-exp90" label="Vencendo em 90 dias" value={String(summary.expiring90)} />
            </div>

            {alertsToShow.length > 0 && (
                <div data-testid="alerts-strip" className="mx-4 mb-3 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-sm text-amber-800 dark:text-amber-300 flex flex-wrap gap-x-4 gap-y-1">
                    {alertsToShow.map(a => (
                        <span key={a}>{alertCounts[a]} {ALERT_STRIP_LABEL[a]}</span>
                    ))}
                </div>
            )}

            <div className="flex flex-col gap-2 px-4 pb-4">
                <FilterList options={STATUS_FILTERS} selected={statusFilter} onSelect={setStatusFilter} />
                <FilterList options={DEADLINE_FILTERS} selected={deadlineFilter} onSelect={setDeadlineFilter} />
            </div>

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
                                className="flex flex-col gap-2 p-4 bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm hover:border-primary/50 transition-all cursor-pointer"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <Avatar src={r.logoUrl ?? undefined} alt={r.clientName || r.code || ''} size="sm" shape="rounded" />
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900 dark:text-white truncate">{r.code || 'S/N'}</p>
                                            <p className="text-sm text-slate-500 truncate">{r.clientName || '—'}</p>
                                        </div>
                                    </div>
                                    <StatusBadge status={badge.status} label={badge.label} size="sm" />
                                </div>

                                <div className="text-xs text-slate-500">
                                    {r.dateStart ? formatDateInBrazil(r.dateStart, 'date') : '—'} a {r.dateEnd ? formatDateInBrazil(r.dateEnd, 'date') : '—'}
                                    {' · '}Gestor: {r.managerNames.length ? r.managerNames.join(', ') : '—'}
                                </div>

                                <div className="flex items-center gap-3">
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

                                <div className="flex justify-between text-sm">
                                    <span className="text-slate-500">
                                        Contratado: {r.totalValue == null ? '—' : formatCurrency(r.totalValue)}
                                    </span>
                                    <span className={balance != null && balance < 0 ? 'text-red-500 font-semibold' : 'font-semibold'}>
                                        Saldo: {balance == null ? '—' : formatCurrency(balance)}
                                    </span>
                                </div>

                                {alerts.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                        {alerts.map(a => (
                                            <span key={a} className="px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                                {ALERT_LABEL[a]}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};
