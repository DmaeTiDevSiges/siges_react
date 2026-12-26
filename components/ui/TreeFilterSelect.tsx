import React, { useState, useCallback } from 'react';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { FilterSelect } from './FilterSelect';
import { TreeFilterModal, TreeFilterOption } from './TreeFilterModal';
import { useFilterSelectionTooltip } from '../../hooks/useFilterSelectionTooltip';

export const TreeFilterSelect: React.FC<{
    label: string;
    value: string | string[];
    options: TreeFilterOption[];
    onChange: (values: string[]) => void;
    onClear: () => void;
    disabled?: boolean;
    required?: boolean;
    hidden?: boolean;
}> = ({ label, value, options, onChange, onClear, disabled, required, hidden }) => {
    const { isV2 } = useUiVersion();
    const [isOpen, setIsOpen] = useState(false);

    const normalizedValue = Array.isArray(value) ? value : (value ? [value] : []);
    const count = normalizedValue.length;
    const isEmpty = count === 0;
    const showRequiredError = required && isEmpty;

    const handleOpen = useCallback(() => {
        setIsOpen(true);
    }, []);

    const handleConfirm = useCallback((values: string[]) => {
        onChange(values);
        setIsOpen(false);
    }, [onChange]);

    const { tooltipProps, tooltip } = useFilterSelectionTooltip(normalizedValue, options);

    if (hidden) return null;

    const modal = (
        <TreeFilterModal
            isOpen={isOpen}
            onClose={() => setIsOpen(false)}
            label={label}
            options={options}
            value={normalizedValue}
            onConfirm={handleConfirm}
        />
    );

    // Estilo Novo: a mesma pílula dos demais filtros.
    if (isV2) {
        return (
            <>
                <FilterSelect label={label} value={normalizedValue} options={options} onClick={handleOpen} onClear={onClear} disabled={disabled} required={required} />
                {modal}
            </>
        );
    }

    return (
        <>
            <div {...tooltipProps} className={`relative flex items-center w-auto shrink-0 min-w-[110px] h-[42px] transition-opacity ${disabled ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
                <div className={`flex items-stretch h-full w-full bg-white dark:bg-slate-800 border rounded-xl shadow-sm overflow-hidden transition-all ${
                    showRequiredError
                        ? 'border-red-400 ring-1 ring-red-400/30'
                        : count > 0
                            ? 'border-primary ring-1 ring-primary/20'
                            : 'border-slate-200 dark:border-slate-700'
                }`}>
                    <div
                        onClick={handleOpen}
                        className="flex-1 px-3 flex flex-col justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                        <div className="flex items-center gap-1 mb-0.5">
                            <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-tighter leading-none whitespace-nowrap">{label}</span>
                            {required && <span className="text-red-500 text-[10px] font-black leading-none">*</span>}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className={`text-[11px] font-bold whitespace-nowrap truncate max-w-[120px] ${
                                showRequiredError
                                    ? 'text-red-400'
                                    : count > 0
                                        ? 'text-primary'
                                        : 'text-slate-500 dark:text-slate-400'
                            }`}>
                                {count > 0
                                    ? `${count} ${count === 1 ? 'item' : 'itens'}`
                                    : (required ? 'Obrigatório' : 'Todos')}
                            </span>
                        </div>
                    </div>

                    {count > 0 && (
                        <button aria-label="Limpar filtro"
                            onClick={(e) => { e.stopPropagation(); onClear(); }}
                            className="px-3 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors border-l border-slate-100 dark:border-slate-700/50"
                        >
                            <span className="material-symbols-outlined text-[18px]">close</span>
                        </button>
                    )}
                </div>
            </div>

            {tooltip}

            {modal}
        </>
    );
};
