import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import { formatCurrency } from '../../utils/formatters';
import type { OrderVisitService, OrderVisitVehicle } from '../../types';

export type VisitCostsDetailsKind = 'services' | 'vehicles';

// Origem do valor do transporte (OrderVisitVehicle.costType).
const VEHICLE_COST_LABEL: Record<string, string> = {
    odometer: 'Km',
    rate: 'Rateio R$/km',
    rental: 'Aluguel',
    variable: 'Despesas',
    idle: 'Ociosidade',
};

const formatAmount = (value?: number) =>
    (Number(value) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

const Row: React.FC<{ title: string; detail: string; total?: number; onClick?: () => void }> = ({ title, detail, total, onClick }) => {
    const content = (
        <>
            <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-tight truncate">{title}</p>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">{detail}</p>
            </div>
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 whitespace-nowrap">{formatCurrency(total || 0)}</span>
        </>
    );
    return (
        <li>
            {onClick ? (
                <button
                    type="button"
                    title="Abrir na visita para editar"
                    onClick={onClick}
                    className="w-full flex items-start justify-between gap-3 py-1.5 text-left rounded-lg hover:bg-white dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                    {content}
                </button>
            ) : (
                <div className="flex items-start justify-between gap-3 py-1.5">{content}</div>
            )}
        </li>
    );
};

/** Lançamentos de serviços ou de transporte de uma visita, abertos pelo rodapé do card. */
export const VisitCostsDetails: React.FC<{
    visitId: string;
    kind: VisitCostsDetailsKind;
    /** Clique num item: abre a visita na aba correspondente, onde os valores são editados. */
    onItemClick?: () => void;
}> = ({ visitId, kind, onItemClick }) => {
    const { data, isLoading } = useQuery<Array<OrderVisitService | OrderVisitVehicle>>({
        queryKey: [kind === 'services' ? 'orders_visits_services' : 'orders_visits_vehicles', visitId],
        queryFn: () => (kind === 'services'
            ? dataService.getOrderVisitServices(visitId)
            : dataService.getOrderVisitVehicles(visitId)),
    });

    let content: React.ReactNode;
    if (isLoading) {
        content = <p className="text-[11px] text-slate-400 py-1.5">Carregando…</p>;
    } else if (!data || data.length === 0) {
        content = <p className="text-[11px] text-slate-400 py-1.5">Nenhum lançamento.</p>;
    } else if (kind === 'services') {
        content = (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {(data as OrderVisitService[]).map(s => (
                    <Row
                        key={s.id}
                        title={[s.serviceCode, s.serviceDescription].filter(Boolean).join(' – ') || 'Serviço'}
                        detail={`${formatAmount(s.amount)}${s.serviceUnit ? ` ${s.serviceUnit}` : ''} × ${formatCurrency(s.valueUnit || 0)}`}
                        total={s.valueTotal}
                        onClick={onItemClick}
                    />
                ))}
            </ul>
        );
    } else {
        content = (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {(data as OrderVisitVehicle[]).map(v => {
                    const origin = VEHICLE_COST_LABEL[v.costType || 'odometer'] || 'Km';
                    const usesKm = !v.costType || v.costType === 'odometer' || v.costType === 'rate';
                    return (
                        <Row
                            key={v.id}
                            title={[v.plates, v.model || v.description].filter(Boolean).join(' – ') || 'Veículo'}
                            detail={`${origin} · ${formatAmount(v.amount)}${usesKm ? ' km' : ''}`}
                            total={v.valueTotal}
                            onClick={onItemClick}
                        />
                    );
                })}
            </ul>
        );
    }

    return (
        <div
            data-testid="visit-costs-details"
            className="rounded-xl border border-slate-100 dark:border-slate-800/50 bg-slate-50/60 dark:bg-slate-900/40 px-3 py-1"
        >
            {content}
        </div>
    );
};
