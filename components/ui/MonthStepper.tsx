import React, { useEffect, useRef, useState } from 'react';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { useBackToClose } from '../../hooks/useBackToClose';
import { getBrazilDateInputValue } from '../../utils/formatters';
import { shiftMonth } from '../../utils/invoiceReport';
import { TOOLBAR_FOCUS, TOOLBAR_PILL } from './toolbarStyles';

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

interface MonthStepperProps {
    /** "2026-12" */
    month: string;
    onChange: (month: string) => void;
    /** Mês escrito do jeito da tela ("12/2026", "Dezembro 2026"). */
    children: React.ReactNode;
    /** Último mês permitido ("2026-12"). */
    max?: string;
    disabled?: boolean;
    /** Motivo do bloqueio, na dica da seta. */
    disabledHint?: string;
    className?: string;
    'data-testid'?: string;
}

/** Seletor de mês (‹ 12/2026 ›): as setas andam um mês e o toque no mês abre a lista. Único no app: não montar outro à mão. */
export const MonthStepper: React.FC<MonthStepperProps> = ({ month, onChange, children, max, disabled, disabledHint, className = '', ...rest }) => {
    const { isV2 } = useUiVersion();
    const [isOpen, setIsOpen] = useState(false);
    const [year, setYear] = useState(0);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    const close = () => {
        setIsOpen(false);
        triggerRef.current?.focus();
    };
    useBackToClose(isOpen, close);

    useEffect(() => {
        if (!isOpen) return;
        rootRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
        const closeOutside = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
        };
        document.addEventListener('pointerdown', closeOutside);
        return () => document.removeEventListener('pointerdown', closeOutside);
    }, [isOpen]);

    const today = getBrazilDateInputValue().slice(0, 7);
    const isBlocked = (value: string) => !!max && value > max;
    const pick = (value: string) => {
        close();
        if (value !== month) onChange(value);
    };

    const arrow = `flex w-10 shrink-0 cursor-pointer items-center justify-center disabled:pointer-events-none disabled:opacity-30 ${isV2
        ? `rounded-full text-fg-muted hover:text-brand ${TOOLBAR_FOCUS}`
        : 'text-slate-500 hover:text-primary'}`;
    const shell = isV2 ? TOOLBAR_PILL : 'h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800';
    const icon = (name: string) => <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{name}</span>;

    return (
        <div ref={rootRef} className={`relative ${className}`} onKeyDown={e => { if (isOpen && e.key === 'Escape') { e.stopPropagation(); close(); } }}>
            <div className={`flex items-center ${shell}`}>
                <button type="button" title={(disabled && disabledHint) || 'Mês anterior'} aria-label="Mês anterior" disabled={disabled} onClick={() => onChange(shiftMonth(month, -1))} className={`h-full ${arrow}`}>
                    {icon('chevron_left')}
                </button>
                <button
                    {...rest}
                    ref={triggerRef}
                    type="button"
                    title="Escolher o mês"
                    aria-haspopup="dialog"
                    aria-expanded={isOpen}
                    disabled={disabled}
                    onClick={() => { setYear(Number(month.slice(0, 4))); setIsOpen(prev => !prev); }}
                    className={`flex h-full min-w-[8.5rem] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap text-sm disabled:cursor-default ${isV2 ? `rounded-full font-semibold hover:text-brand ${isOpen ? 'text-brand' : 'text-fg'} ${TOOLBAR_FOCUS}` : 'font-bold text-slate-900 hover:text-primary dark:text-white'}`}
                >
                    {children}
                </button>
                <button type="button" title="Próximo mês" aria-label="Próximo mês" disabled={disabled || isBlocked(shiftMonth(month, 1))} onClick={() => onChange(shiftMonth(month, 1))} className={`h-full ${arrow}`}>
                    {icon('chevron_right')}
                </button>
            </div>
            {isOpen && (
                <div role="dialog" aria-label="Escolher o mês" className="absolute left-1/2 top-full z-50 mt-1 w-60 -translate-x-1/2 rounded-2xl border border-line bg-surface p-2 shadow-xl animate-in fade-in duration-150">
                    <div className="flex items-center justify-between">
                        <button type="button" aria-label="Ano anterior" onClick={() => setYear(y => y - 1)} className={`h-11 ${arrow}`}>{icon('chevron_left')}</button>
                        <span aria-live="polite" className="text-sm font-semibold tabular-nums text-fg">{year}</span>
                        <button type="button" aria-label="Próximo ano" disabled={isBlocked(`${year + 1}-01`)} onClick={() => setYear(y => y + 1)} className={`h-11 ${arrow}`}>{icon('chevron_right')}</button>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                        {MONTHS.map((name, i) => {
                            const value = `${year}-${String(i + 1).padStart(2, '0')}`;
                            const isCurrent = value === month;
                            return (
                                <button
                                    key={value}
                                    type="button"
                                    aria-label={`${name} de ${year}`}
                                    aria-pressed={isCurrent}
                                    disabled={isBlocked(value)}
                                    onClick={() => pick(value)}
                                    className={`h-11 cursor-pointer rounded-xl text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:pointer-events-none disabled:opacity-30 ${isCurrent ? 'bg-brand-soft font-semibold text-brand' : `text-fg hover:bg-surface-2 ${value === today ? 'font-semibold ring-1 ring-inset ring-line' : ''}`}`}
                                >
                                    {name.slice(0, 3)}
                                </button>
                            );
                        })}
                    </div>
                    {month !== today && !isBlocked(today) && (
                        <button type="button" onClick={() => pick(today)} className="mt-1 h-11 w-full cursor-pointer rounded-xl text-sm font-semibold text-brand hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                            Mês atual
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};
