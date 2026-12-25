import React from 'react';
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

/** Ordem de uma seção. No celular vira só o ícone: o título e o botão de recolher ocupam a linha. */
export const SortSelect: React.FC<{ label: string; value: OrderSort; onChange: (sort: OrderSort) => void }> = ({ label, value, onChange }) => (
    <div className="relative ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg focus-within:ring-2 focus-within:ring-primary sm:w-auto">
        <span aria-hidden="true" className="flex sm:hidden"><span className="material-symbols-outlined text-[22px]">sort</span></span>
        <select
            aria-label={label}
            value={value}
            onChange={e => onChange(e.target.value as OrderSort)}
            className="absolute inset-0 h-11 w-full cursor-pointer rounded-full border-0 bg-surface-2 pl-4 pr-9 text-caption font-semibold text-fg opacity-0 focus:outline-none sm:static sm:w-auto sm:opacity-100"
        >
            {ORDER_SORT_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
    </div>
);
