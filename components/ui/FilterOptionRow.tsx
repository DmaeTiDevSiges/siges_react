import React, { useEffect, useRef } from 'react';

interface FilterOptionRowProps {
    label: React.ReactNode;
    checked: boolean;
    onChange: () => void;
    /** Escolha única: bolinha no lugar da caixa. */
    single?: boolean;
    /** Só parte dos filhos está marcada. */
    indeterminate?: boolean;
    /** Grupo (empresa) ou "Selecionar todas". */
    strong?: boolean;
    disabled?: boolean;
    ariaLabel?: string;
    /** Nível na árvore (0 = raiz). */
    level?: number;
    /** Botão de expandir. */
    leading?: React.ReactNode;
    /** Contador à direita. */
    trailing?: React.ReactNode;
}

/**
 * Linha de opção dos modais de filtro (estilo Novo). Só a caixa leva a cor da marca: os filtros abrem com tudo
 * marcado, e colorir texto e fundo de todas as linhas deixava a lista inteira verde, sem destaque nenhum.
 */
export const FilterOptionRow: React.FC<FilterOptionRowProps> = ({ label, checked, onChange, single, indeterminate = false, strong, disabled, ariaLabel, level = 0, leading, trailing }) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const isPartial = indeterminate && !checked;
    useEffect(() => {
        if (inputRef.current) inputRef.current.indeterminate = isPartial;
    }, [isPartial]);

    return (
        <label
            className={`relative flex min-h-11 shrink-0 items-center gap-3 rounded-xl py-1.5 pr-3 transition-colors ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-surface-2'}`}
            style={{ paddingLeft: `${12 + level * 20}px` }}
        >
            {/* sr-only (e não hidden) mantém o foco pelo teclado. */}
            <input
                ref={inputRef}
                type={single ? 'radio' : 'checkbox'}
                aria-label={ariaLabel}
                checked={checked}
                disabled={disabled}
                onChange={onChange}
                className="peer sr-only"
            />
            <span
                aria-hidden="true"
                className={`flex h-5 w-5 shrink-0 items-center justify-center border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 ${single ? 'rounded-full' : 'rounded-md'} ${checked || isPartial ? 'border-brand bg-brand text-on-brand' : 'border-fg-subtle'}`}
            >
                {single
                    ? checked && <span className="h-2 w-2 rounded-full bg-on-brand" />
                    : (checked || isPartial) && <span className="material-symbols-outlined text-[16px] font-bold">{checked ? 'check' : 'remove'}</span>}
            </span>
            <span className={`min-w-0 flex-1 break-words text-sm leading-tight ${strong ? 'font-semibold text-fg' : checked || isPartial ? 'text-fg' : 'text-fg-muted'}`}>{label}</span>
            {trailing && <span className="shrink-0 text-caption tabular-nums text-fg-muted">{trailing}</span>}
            {leading}
        </label>
    );
};
