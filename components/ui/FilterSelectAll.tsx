import React from 'react';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { FilterOptionRow } from './FilterOptionRow';

/** "Selecionar todas as opções" dos modais de filtro, com o mesmo visual das opções da lista. */
export const FilterSelectAll: React.FC<{
    checked: boolean;
    onChange: () => void;
    disabled?: boolean;
    ariaLabel: string;
    /** "3 de 12", à direita (estilo Novo). */
    count?: string;
}> = ({ checked, onChange, disabled = false, ariaLabel, count }) => {
    const { isV2 } = useUiVersion();
    if (isV2) {
        return (
            <div className="border-b border-line pb-1">
                <FilterOptionRow label="Selecionar todas" ariaLabel={ariaLabel} strong checked={checked} indeterminate={!!count && !count.startsWith('0 ')} disabled={disabled} onChange={onChange} trailing={count} />
            </div>
        );
    }
    return (
    <label
        className={`relative flex items-center gap-3 p-3 rounded-xl transition-all ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50'} ${checked ? 'bg-primary/5' : ''}`}
    >
        {/* sr-only (e não hidden) mantém o foco pelo teclado. */}
        <input
            type="checkbox"
            aria-label={ariaLabel}
            checked={checked}
            disabled={disabled}
            onChange={onChange}
            className="peer sr-only"
        />
        <span
            aria-hidden="true"
            className={`shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 ${checked ? 'bg-primary border-primary' : 'border-slate-300 dark:border-slate-600'}`}
        >
            {checked && <span className="material-symbols-outlined text-white text-[16px] font-bold">check</span>}
        </span>
        <span className={`text-sm font-medium ${checked ? 'text-primary' : 'text-slate-700 dark:text-slate-300'}`}>Selecionar todas as opções</span>
    </label>
    );
};
