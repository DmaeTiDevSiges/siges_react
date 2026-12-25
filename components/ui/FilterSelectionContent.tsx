import React, { useState, useMemo, useCallback } from 'react';
import { FilterSelectAll } from './FilterSelectAll';
import type { FilterOption } from '../../utils/contractFilterOption';
import { CompanyAvatar } from './CompanyAvatar';
import { ArrowScrollArea } from './ArrowScrollArea';
import { SearchInput } from './SearchInput';
import { Button } from './Button';
import { FilterOptionRow } from './FilterOptionRow';
import { useUiVersion } from '../../contexts/UiVersionContext';

export const getFilterSelectionValue = (
    options: { value: string; label: string }[],
    selectedValues: string[]
): string[] => selectedValues.length > 0 ? selectedValues : options.map(option => option.value);

const FilterOptionItem = React.memo(({
    opt,
    isSelected,
    onToggle,
    single = false
}: {
    opt: FilterOption;
    isSelected: boolean;
    onToggle: (value: string) => void;
    single?: boolean;
}) => {
    const { isV2 } = useUiVersion();
    if (isV2) return <FilterOptionRow label={opt.label} level={opt.group ? 1 : 0} single={single} checked={isSelected} onChange={() => onToggle(opt.value)} />;
    return (
        <label
            className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all hover:bg-slate-50 dark:hover:bg-slate-800/50 ${isSelected ? 'bg-primary/5' : ''} ${opt.group ? 'ml-4' : ''}`}
        >
            <div className={`shrink-0 w-5 h-5 ${single ? 'rounded-full' : 'rounded'} border-2 flex items-center justify-center transition-all ${isSelected ? 'bg-primary border-primary' : 'border-slate-300 dark:border-slate-600'}`}>
                {isSelected && (single
                    ? <span className="w-2 h-2 rounded-full bg-white" />
                    : <span className="material-symbols-outlined text-white text-[16px] font-bold">check</span>)}
            </div>
            <input
                type={single ? 'radio' : 'checkbox'}
                className="hidden"
                checked={isSelected}
                onChange={() => onToggle(opt.value)}
            />
            <span className={`text-sm font-medium ${isSelected ? 'text-primary' : 'text-slate-700 dark:text-slate-300'}`}>{opt.label}</span>
        </label>
    );
});

/** Cabeçalho do grupo (com a logo, se o grupo for uma empresa), na primeira opção de cada grupo da lista visível. */
export const FilterGroupHeader: React.FC<{ options: FilterOption[]; index: number }> = ({ options, index }) => {
    const group = options[index].group;
    if (!group || group === options[index - 1]?.group) return null;
    // Em "Sem empresa" o avatar leva o nome do contrato, não o do grupo: fica sem logo.
    const avatars = options.flatMap(opt => opt.group === group && opt.avatar?.name === group ? [opt.avatar] : []);
    const avatar = avatars.find(item => item.src) ?? avatars[0];
    return (
        <div className="flex items-center gap-2 px-3 pt-3 pb-1 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {avatar && (
                <span aria-hidden="true" className="shrink-0">
                    <CompanyAvatar src={avatar.src} name={avatar.name} size="xs" />
                </span>
            )}
            <span className="min-w-0 break-words">{group}</span>
        </div>
    );
};

export const FilterSelectionContent: React.FC<{
    label: string;
    options: FilterOption[];
    initialValue: string[];
    onConfirm: (value: string[]) => void;
    /** Seleção de um único item: sem "selecionar todas"; escolher uma opção já confirma. */
    single?: boolean;
    /**
     * Abre só com o que está filtrado marcado (sem filtro = nada marcado) e confirma exatamente
     * o que foi marcado; nada marcado = todos. Sem isso, com uma única opção ela já vem marcada e
     * confirmar volta para "todos" — parece que a seleção não funciona.
     */
    explicit?: boolean;
    /**
     * Quando true, marcar todas as opções confirma a lista completa em vez de `[]`
     * ("nada = todos"). Necessário em filtros obrigatórios, que validam `length > 0`.
     */
    keepFullSelection?: boolean;
}> = ({ label, options, initialValue, onConfirm, single = false, explicit = false, keepFullSelection = false }) => {
    const { isV2 } = useUiVersion();
    const [selectionSearch, setSelectionSearch] = useState('');
    const [currentValue, setCurrentValue] = useState<string[]>(() =>
        single ? initialValue.slice(0, 1) : explicit ? initialValue : getFilterSelectionValue(options, initialValue));

    const filteredOptions = useMemo(() => {
        const query = selectionSearch.toLowerCase().trim();
        if (!query) return options;
        return options.filter(opt => opt.label.toLowerCase().includes(query));
    }, [options, selectionSearch]);

    const selectedSet = useMemo(() => new Set(currentValue), [currentValue]);
    const allOptionsSelected = options.length > 0 && options.every(option => selectedSet.has(option.value));

    const handleToggle = useCallback((value: string) => {
        if (single) {
            setCurrentValue([value]);
            onConfirm([value]);
            return;
        }
        setCurrentValue(prev =>
            prev.includes(value)
                ? prev.filter(v => v !== value)
                : [...prev, value]
        );
    }, [single, onConfirm]);

    const handleToggleAll = useCallback(() => {
        setCurrentValue(allOptionsSelected ? [] : options.map(option => option.value));
    }, [allOptionsSelected, options]);

    const confirm = () => onConfirm(explicit || keepFullSelection ? currentValue : allOptionsSelected ? [] : currentValue);

    return (
        <div className="flex flex-col gap-4 text-slate-800 dark:text-gray-100">
            <SearchInput
                value={selectionSearch}
                onChange={(e) => setSelectionSearch(e.target.value)}
                onClear={() => setSelectionSearch('')}
                placeholder={`Pesquisar ${label}...`}
                aria-label={`Pesquisar ${label}`}
                autoFocus
            />

            {explicit && !single && (
                <div className="flex items-center justify-between gap-2 px-1 text-xs font-semibold text-slate-500">
                    <span>Nenhuma marcada = todas.</span>
                    {currentValue.length > 0 && (
                        <button type="button" onClick={() => setCurrentValue([])} className="text-primary font-bold hover:underline">
                            Limpar seleção
                        </button>
                    )}
                </div>
            )}

            <ArrowScrollArea
                className="max-h-[42vh] flex flex-col gap-1"
                header={!single && !explicit && (
                    <FilterSelectAll
                        ariaLabel={`Selecionar ou desmarcar todas as opções de ${label.toLowerCase()}`}
                        checked={allOptionsSelected}
                        disabled={options.length === 0}
                        count={`${options.filter(o => selectedSet.has(o.value)).length} de ${options.length}`}
                        onChange={handleToggleAll}
                    />
                )}
            >
                {filteredOptions.length > 0 ? (
                    filteredOptions.map((opt, index) => (
                        <React.Fragment key={opt.value}>
                            <FilterGroupHeader options={filteredOptions} index={index} />
                            <FilterOptionItem
                                opt={opt}
                                isSelected={selectedSet.has(opt.value)}
                                onToggle={handleToggle}
                                single={single}
                            />
                        </React.Fragment>
                    ))
                ) : (
                    <div className="py-10 text-center flex flex-col items-center gap-2">
                        <span className="material-symbols-outlined text-slate-300 text-4xl">search_off</span>
                        <p className="text-slate-400 text-sm font-medium">Nenhum resultado encontrado</p>
                    </div>
                )}
            </ArrowScrollArea>

            {!single && isV2 && <Button fullWidth onClick={confirm}>Confirmar</Button>}
            {!single && !isV2 && <div className="flex gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                    onClick={confirm}
                    className="flex-1 py-3 bg-primary text-white rounded-xl font-bold text-sm uppercase hover:brightness-110 transition-all active:scale-95"
                >
                    CONFIRMAR
                </button>
            </div>}
        </div>
    );
};
