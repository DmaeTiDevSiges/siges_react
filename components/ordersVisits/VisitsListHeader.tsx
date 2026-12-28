import React, { useEffect, useId, useRef, useState } from 'react';
import { useBackToClose } from '../../hooks/useBackToClose';
import { formatCurrency } from '../../utils/formatters';
import { SearchInput } from '../ui/SearchInput';

export interface VisitsListTotals { services: number; materials: number; vehicles: number }

interface VisitsListHeaderProps {
    count: number;
    isSyncing?: boolean;
    totals: VisitsListTotals;
    search: string;
    onSearchChange: (value: string) => void;
    sortOrder: 'asc' | 'desc';
    onToggleSort: () => void;
    /** Filtro "tempo parado" em uso. */
    agingLabel?: string | null;
    onClearAging?: () => void;
    /** Visão atual; o botão de alternar só aparece com `onToggleLayout` (telas largas). */
    isList?: boolean;
    onToggleLayout?: () => void;
    /** Botões de PDF e Excel: no celular ficam no menu "⋮". */
    exportActions: React.ReactNode;
}

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40';
const ACTION = `flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-fg/10 bg-surface text-label font-semibold text-fg cursor-pointer transition-colors hover:bg-surface-2 ${FOCUS_RING}`;

const PARTS: { key: keyof VisitsListTotals; label: string; short?: string; color: string }[] = [
    { key: 'services', label: 'Serviços', color: 'bg-blue-500' },
    { key: 'materials', label: 'Materiais', color: 'bg-slate-500' },
    { key: 'vehicles', label: 'Transportes', short: 'Transp.', color: 'bg-amber-500' },
];

/** Faixa única com a proporção de cada custo no total. */
const CostBreakdown: React.FC<{ totals: VisitsListTotals; total: number }> = ({ totals, total }) => {
    const percent = (key: keyof VisitsListTotals) => (total > 0 ? (totals[key] / total) * 100 : 0);
    return (
        <div className="flex flex-col gap-2">
            <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-fg/10">
                {PARTS.filter(p => percent(p.key) > 0).map(p => <span key={p.key} className={p.color} style={{ width: `${percent(p.key)}%` }} />)}
            </div>
            <ul aria-label="Composição do total" className="flex flex-wrap gap-x-2 gap-y-1 text-caption sm:gap-x-3 text-fg-muted">
                {PARTS.map(p => (
                    <li key={p.key} className="flex items-center gap-1 sm:gap-1.5 whitespace-nowrap">
                        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${p.color}`} />
                        {p.short ? <><span className="sm:hidden">{p.short}</span><span className="max-sm:hidden">{p.label}</span></> : p.label} <strong className="font-semibold text-fg">{percent(p.key).toFixed(0)}%</strong>
                    </li>
                ))}
            </ul>
        </div>
    );
};

/** Os botões ficam sempre montados: fechar o menu não interrompe nem repete a exportação em curso. */
const ExportMenu: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [isOpen, setIsOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const panelId = useId();
    const close = () => setIsOpen(false);
    useBackToClose(isOpen, close);

    useEffect(() => {
        if (!isOpen) return;
        const onPointerDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false); };
        const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsOpen(false); };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [isOpen]);

    return (
        <div ref={rootRef} className="relative shrink-0">
            <button type="button" onClick={() => setIsOpen(open => !open)} aria-label="Exportar lista" aria-expanded={isOpen} aria-controls={panelId} className={`${ACTION} w-12 md:hidden`}>
                <span aria-hidden="true" className="material-symbols-outlined text-[22px]">more_vert</span>
            </button>
            <div
                id={panelId}
                role="group"
                aria-label="Exportar"
                onClick={close}
                className={`${isOpen ? 'flex' : 'hidden'} absolute right-0 top-full z-10 mt-2 items-center gap-2 rounded-2xl border border-fg/10 bg-surface p-3 shadow-xl *:min-h-11 *:min-w-11 md:static md:mt-0 md:flex md:border-0 md:bg-transparent md:p-0 md:shadow-none`}
            >
                {children}
            </div>
        </div>
    );
};

/** Topo da lista de Visitas no visual novo: total, composição e uma linha com busca, ordem e exportação. */
export const VisitsListHeader: React.FC<VisitsListHeaderProps> = ({
    count, isSyncing = false, totals, search, onSearchChange, sortOrder, onToggleSort, agingLabel, onClearAging, isList = false, onToggleLayout, exportActions,
}) => {
    const total = totals.services + totals.materials + totals.vehicles;
    const sortLabel = sortOrder === 'desc' ? 'Mais recentes' : 'Mais antigas';

    return (
        <div className="mb-6 flex flex-col gap-4">
            <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h2 className="text-title max-[429px]:text-headline font-semibold text-fg">
                        Visitas <span className="font-normal text-fg-muted">({count})</span>
                    </h2>
                    <p className="text-title max-[429px]:text-headline font-semibold tabular-nums text-fg"><span className="sr-only">Total geral: </span>{formatCurrency(total)}</p>
                </div>
                <CostBreakdown totals={totals} total={total} />
                {isSyncing && <p role="status" className="text-caption text-fg-muted">Sincronizando...</p>}
            </div>

            {agingLabel && (
                <button type="button" onClick={onClearAging} aria-label="Remover filtro de tempo parado" className={`flex h-9 items-center gap-1.5 self-start rounded-full bg-brand-soft px-3.5 text-label font-semibold text-fg cursor-pointer ${FOCUS_RING}`}>
                    Tempo parado: {agingLabel}
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
                </button>
            )}

            <div className="flex items-center gap-2">
                <SearchInput
                    value={search}
                    onChange={e => onSearchChange(e.target.value)}
                    onClear={() => onSearchChange('')}
                    placeholder="Buscar visitas..."
                    containerClassName="min-w-0 flex-1"
                />
                <button type="button" onClick={onToggleSort} aria-label={`Ordem por data de início: ${sortLabel.toLowerCase()} primeiro`} title={`${sortLabel} primeiro`} className={`${ACTION} w-12 md:w-auto md:px-4`}>
                    <span aria-hidden="true" className="material-symbols-outlined text-[22px]">{sortOrder === 'desc' ? 'arrow_downward' : 'arrow_upward'}</span>
                    <span className="hidden md:inline">{sortLabel}</span>
                </button>
                {onToggleLayout && (
                    <button type="button" onClick={onToggleLayout} aria-label={isList ? 'Ver em cartões' : 'Ver em lista'} title={isList ? 'Ver em cartões' : 'Ver em lista'} className={`${ACTION} px-4`}>
                        <span aria-hidden="true" className="material-symbols-outlined text-[22px]">{isList ? 'view_carousel' : 'view_list'}</span>
                        {isList ? 'Cartões' : 'Lista'}
                    </button>
                )}
                <ExportMenu>{exportActions}</ExportMenu>
            </div>
        </div>
    );
};
