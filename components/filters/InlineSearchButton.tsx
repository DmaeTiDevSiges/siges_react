import React from 'react';

/** Campo de busca (`SearchInput`) na linha compacta de filtros. */
export const INLINE_SEARCH_INPUT = 'h-11! rounded-full!';

/** "Buscar" na linha compacta: no celular vira uma seta, para sobrar espaço para o texto. */
export const InlineSearchButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label="Buscar"
        className="flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-brand text-body font-semibold text-on-brand cursor-pointer md:px-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
        <span aria-hidden="true" className="material-symbols-outlined text-[22px] md:hidden!">arrow_forward</span>
        <span className="hidden md:inline">Buscar</span>
    </button>
);
