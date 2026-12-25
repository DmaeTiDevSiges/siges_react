import React, { useEffect, useRef, useState } from 'react';
import { useBackToClose } from '../../hooks/useBackToClose';
import { ORDER_SORT_OPTIONS, type OrderSort } from '../../utils/orderAttention';

/** Alterna a tela entre cartões e lista (estilo Novo). O ícone mostra a visão para onde o toque leva. */
export const LayoutToggle: React.FC<{ isList: boolean; onToggle: () => void }> = ({ isList, onToggle }) => {
    const label = isList ? 'Ver em cartões' : 'Ver em lista';
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            onClick={onToggle}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-surface-2 text-fg transition-[filter] hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
            <span aria-hidden="true" className="material-symbols-outlined text-[22px]">{isList ? 'view_carousel' : 'view_list'}</span>
        </button>
    );
};

const SORT_ICONS: Record<OrderSort, string> = { urgent: 'priority_high', oldest: 'hourglass_bottom', newest: 'schedule' };

/** Ordem de uma seção: pílula que abre um menu. No celular mostra só o ícone, porque o título ocupa a linha. */
export const SortSelect: React.FC<{ label: string; value: OrderSort; onChange: (sort: OrderSort) => void }> = ({ label, value, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const current = ORDER_SORT_OPTIONS.find(o => o.id === value) ?? ORDER_SORT_OPTIONS[0];

    const close = () => {
        setIsOpen(false);
        triggerRef.current?.focus();
    };
    useBackToClose(isOpen, close);

    useEffect(() => {
        if (!isOpen) return;
        rootRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
        const closeOutside = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
        };
        document.addEventListener('pointerdown', closeOutside);
        return () => document.removeEventListener('pointerdown', closeOutside);
    }, [isOpen]);

    const handleMenuKey = (e: React.KeyboardEvent) => {
        const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
        const index = items.indexOf(document.activeElement as HTMLElement);
        const target = { ArrowDown: index + 1, ArrowUp: index - 1 + items.length, Home: 0, End: items.length - 1 }[e.key];
        if (target !== undefined) {
            e.preventDefault();
            items[target % items.length].focus();
        } else if (e.key === 'Escape') {
            e.stopPropagation();
            close();
        } else if (e.key === 'Tab') setIsOpen(false);
    };

    return (
        <div ref={rootRef} className="relative ml-auto shrink-0">
            <button
                ref={triggerRef}
                type="button"
                aria-label={`${label}: ${current.label}`}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                onClick={() => setIsOpen(prev => !prev)}
                className="group flex h-11 cursor-pointer items-center rounded-full focus:outline-none"
            >
                <span className={`flex h-9 items-center gap-1.5 rounded-full px-2.5 text-label font-semibold transition-colors group-focus-visible:ring-2 group-focus-visible:ring-brand/40 sm:pl-3 ${isOpen ? 'bg-brand-soft text-brand' : 'bg-surface-2 text-fg group-hover:text-brand'}`}>
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">swap_vert</span>
                    <span className="hidden whitespace-nowrap sm:inline">{current.label}</span>
                    <span aria-hidden="true" className="hidden sm:flex">
                        <span className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>expand_more</span>
                    </span>
                </span>
            </button>
            {isOpen && (
                <div
                    role="menu"
                    aria-label={label}
                    onKeyDown={handleMenuKey}
                    className="absolute right-0 top-full z-40 mt-1 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150"
                >
                    {ORDER_SORT_OPTIONS.map(o => {
                        const isCurrent = o.id === value;
                        return (
                            <button
                                key={o.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={isCurrent}
                                tabIndex={-1}
                                onClick={() => { close(); if (!isCurrent) onChange(o.id); }}
                                className={`flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-label transition-colors focus:outline-none ${isCurrent ? 'bg-brand-soft font-semibold text-brand' : 'text-fg hover:bg-surface-2 focus-visible:bg-surface-2'}`}
                            >
                                <span aria-hidden="true" className={`material-symbols-outlined text-[20px] ${isCurrent ? '' : 'text-fg-muted'}`}>{SORT_ICONS[o.id]}</span>
                                <span className="flex-1">{o.label}</span>
                                {isCurrent && <span aria-hidden="true" className="material-symbols-outlined text-[20px]">check</span>}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};
