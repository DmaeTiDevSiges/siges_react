import React from 'react';
import { ContractManagementRow, getBalance, getExecutedRatio } from '../../services/companies/contractsManagement';
import { formatCurrency, formatDateInBrazil } from '../../utils/formatters';

interface ContractExecutionTabProps {
    row: ContractManagementRow;
}

const Stat: React.FC<{ testId: string; label: string; value: string }> = ({ testId, label, value }) => (
    <div className="p-3 rounded-xl bg-white dark:bg-card-dark border border-slate-100 dark:border-slate-800">
        <p className="text-xs text-slate-500">{label}</p>
        <p data-testid={testId} className="text-base font-bold text-slate-900 dark:text-white">{value}</p>
    </div>
);

const formatMonth = (month: string): string => {
    const [year, mm] = month.split('-');
    return `${mm}/${year}`;
};

export const ContractExecutionTab: React.FC<ContractExecutionTabProps> = ({ row }) => {
    const ratio = getExecutedRatio(row);
    const balance = getBalance(row);
    const maxMonth = Math.max(0, ...row.monthly.map(m => m.value));

    return (
        <div className="flex flex-col gap-4 mt-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <Stat testId="exec-total" label="Contratado" value={row.totalValue == null ? '—' : formatCurrency(row.totalValue)} />
                <Stat testId="exec-executed" label="Executado" value={formatCurrency(row.executedValue)} />
                <Stat testId="exec-balance" label="Saldo" value={balance == null ? '—' : formatCurrency(balance)} />
                <Stat testId="exec-ratio" label="% executado" value={ratio == null ? '—' : `${Math.round(ratio * 100)}%`} />
                <Stat testId="exec-visits" label="Visitas" value={String(row.visitsCount)} />
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-card-dark border border-slate-100 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">Execução mensal</p>
                {row.monthly.length === 0 ? (
                    <p className="text-sm text-slate-500">Sem execução registrada.</p>
                ) : (
                    <div className="flex flex-col gap-2">
                        {row.monthly.map(m => (
                            <div key={m.month} className="flex items-center gap-3 text-sm">
                                <span className="w-16 text-slate-500">{formatMonth(m.month)}</span>
                                <div className="flex-1 h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                        className="h-full bg-primary"
                                        style={{ width: `${maxMonth > 0 ? (m.value / maxMonth) * 100 : 0}%` }}
                                    />
                                </div>
                                <span className="w-28 text-right font-medium">{formatCurrency(m.value)}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <p className="text-xs text-slate-500">
                Vigência: {row.dateStart ? formatDateInBrazil(row.dateStart, 'date') : '—'} a {row.dateEnd ? formatDateInBrazil(row.dateEnd, 'date') : '—'}
            </p>
        </div>
    );
};
