import React from 'react';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { TOOLBAR_FOCUS, TOOLBAR_PILL } from './toolbarStyles';
import { useFilterSelectionTooltip, type FilterTooltipOption } from '../../hooks/useFilterSelectionTooltip';

export const FilterSelect: React.FC<{
    label: string;
    value: string | string[];
    onClick: () => void;
    /** Opções do filtro, para mostrar os nomes selecionados ao passar o mouse (função = só resolve na hora). */
    options?: FilterTooltipOption[] | (() => FilterTooltipOption[]);
    /** Sem onClear o "X" não aparece (ex.: filtro obrigatório de valor único). */
    onClear?: () => void;
    disabled?: boolean;
    required?: boolean;
    hidden?: boolean;
    variant?: 'horizontal' | 'vertical';
    /** Horizontal: a largura acompanha o valor (sem cortar em 120px); só trunca no limite da tela. */
    autoWidth?: boolean;
}> = ({ label, value, options, onClick, onClear, disabled, required, hidden, variant = 'horizontal', autoWidth }) => {
    const count = Array.isArray(value) ? value.length : (value ? 1 : 0);
    const isEmpty = count === 0;
    const isAllSelected = typeof value === 'string' && value.toLowerCase() === 'todos';
    const showRequiredError = required && isEmpty;

    const { tooltipProps, tooltip } = useFilterSelectionTooltip(value, options);

    const { isV2 } = useUiVersion();

    if (hidden) return null;

    if (variant === 'vertical') {
        return (
            <div {...tooltipProps} className={`relative flex items-center w-full transition-opacity ${disabled ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
                <div className={`flex items-stretch w-full h-[52px] ${isV2 ? 'bg-surface-2 border border-transparent rounded-2xl' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm'} overflow-hidden transition-all ${
                    showRequiredError
                        ? '!border-red-400'
                        : count > 0
                            ? '!border-primary'
                            : ''
                }`}>
                    <div
                        onClick={onClick}
                        className="flex-1 px-4 flex flex-col justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                        <div className="flex items-center gap-1 mb-0.5">
                            <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-tighter leading-none whitespace-nowrap">{label}</span>
                            {required && <span className="text-red-500 text-[10px] font-black leading-none">*</span>}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className={`text-xs font-bold whitespace-nowrap truncate max-w-[280px] ${
                                showRequiredError
                                    ? 'text-red-400'
                                    : count > 0
                                        ? 'text-primary'
                                        : 'text-slate-500 dark:text-slate-400'
                            }`}>
                                {count > 0
                                    ? (typeof value === 'string' ? value : `${count} ${count === 1 ? 'item' : 'itens'}`)
                                    : (required ? 'Obrigatório' : 'Todos')}
                            </span>
                        </div>
                    </div>

                    {count > 0 && !isAllSelected && onClear && (
                        <button aria-label="Limpar filtro"
                            onClick={(e) => { e.stopPropagation(); onClear?.(); }}
                            className="px-4 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors border-l border-slate-100 dark:border-slate-700/50"
                        >
                            <span className="material-symbols-outlined text-[18px]">close</span>
                        </button>
                    )}
                </div>
                {tooltip}
            </div>
        );
    }

    if (isV2) {
        const shownValue = count > 0
            ? (typeof value === 'string' ? value : `${count} ${count === 1 ? 'item' : 'itens'}`)
            : (required ? 'Obrigatório' : 'Todos');
        return (
            <div {...tooltipProps} className={`relative flex items-center transition-opacity ${autoWidth ? 'max-w-full' : 'shrink-0'} ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
                <div className={`flex min-w-0 items-center ${TOOLBAR_PILL}`}>
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={onClick}
                        className={`flex h-full min-w-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full pl-3.5 ${count > 0 && !isAllSelected && onClear ? 'pr-1' : 'pr-3.5'} ${TOOLBAR_FOCUS}`}
                    >
                        <span className="shrink-0 text-fg-muted">{label}{required && <span className="text-danger-strong">*</span>}:</span>
                        <span className={`min-w-0 truncate font-semibold ${autoWidth ? '' : 'max-w-[160px]'} ${showRequiredError ? 'text-danger-strong' : ''}`}>{shownValue}</span>
                    </button>
                    {count > 0 && !isAllSelected && onClear && (
                        <button type="button" aria-label={`Limpar filtro ${label}`} onClick={onClear} className={`flex h-full w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:text-fg ${TOOLBAR_FOCUS}`}>
                            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
                        </button>
                    )}
                </div>
                {tooltip}
            </div>
        );
    }

    return (
        <div {...tooltipProps} className={`relative flex items-center w-auto min-w-[110px] h-[42px] transition-opacity ${autoWidth ? 'max-w-full' : 'shrink-0'} ${disabled ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
            <div className={`flex items-stretch h-full w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden transition-all ${
                showRequiredError
                    ? '!border-red-400'
                    : count > 0
                        ? '!border-primary'
                        : ''
            }`}>
                <div
                    onClick={onClick}
                    className="flex-1 min-w-0 px-3 flex flex-col justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                    <div className="flex items-center gap-1 mb-0.5">
                        <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-tighter leading-none whitespace-nowrap">{label}</span>
                        {required && <span className="text-red-500 text-[10px] font-black leading-none">*</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className={`text-[11px] font-bold whitespace-nowrap truncate ${autoWidth ? '' : 'max-w-[120px]'} ${
                            showRequiredError
                                ? 'text-red-400'
                                : count > 0
                                    ? 'text-primary'
                                    : 'text-slate-500 dark:text-slate-400'
                        }`}>
                            {count > 0
                                ? (typeof value === 'string' ? value : `${count} ${count === 1 ? 'item' : 'itens'}`)
                                : (required ? 'Obrigatório' : 'Todos')}
                        </span>
                    </div>
                </div>

                {count > 0 && !isAllSelected && onClear && (
                    <button aria-label="Limpar filtro"
                        onClick={(e) => { e.stopPropagation(); onClear?.(); }}
                        className="px-3 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors border-l border-slate-100 dark:border-slate-700/50"
                    >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                )}
            </div>
            {tooltip}
        </div>
    );
};
