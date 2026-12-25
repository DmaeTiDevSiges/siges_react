import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { TOOLBAR_PILL } from './toolbarStyles';
import { getVisibleBottom, watchKeyboard } from '../../utils/visibleViewport';

interface Option {
    value: string;
    label: string | React.ReactNode;
    /** Imagem/ícone antes do rótulo, na lista e no campo (ex.: logo da empresa). Decorativo: o nome vem do rótulo. */
    icon?: React.ReactNode;
}

interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'> {
    label?: string;
    error?: string;
    leftIcon?: React.ReactNode;
    options?: Option[]; // Optional explicitly passed options
    placeholder?: string;
    value?: string | string[];
    onChange?: (e: any) => void;
    onSearchChange?: (val: string) => void;
    /** A lista sempre oferece cadastrar o que falta; o texto do filtro vai como sugestão de nome. */
    createAction?: { label: string; onCreate(term: string): void };
    multiple?: boolean;
    clearable?: boolean;
    /** Barra de filtros: no estilo Novo vira pílula, igual ao botão "Filtros". Em formulário, não usar. */
    pill?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
    ({ label, error, className = '', leftIcon, children, options: optionsProp, value, onChange, onSearchChange, createAction, placeholder, disabled, multiple, id, clearable, pill, 'aria-label': ariaLabel, ...props }, ref) => {
        const { isV2 } = useUiVersion();
        const isPill = !!pill && isV2;
        const generatedId = React.useId();
        const selectId = id || generatedId;
        const [isOpen, setIsOpen] = useState(false);
        const [search, setSearch] = useState('');
        const [coords, setCoords] = useState({ left: 0, top: 0, width: 0, placement: 'bottom', maxHeight: 256 });
        const containerRef = useRef<HTMLDivElement>(null);
        const dropdownRef = useRef<HTMLDivElement>(null);
        const triggerRef = useRef<HTMLDivElement>(null);
        const searchRef = useRef<HTMLInputElement>(null);
        /** Opção em destaque pelo teclado (índice em `filteredOptions`). */
        const [activeIndex, setActiveIndex] = useState(0);
        const labelId = `${selectId}-label`;
        const listId = `${selectId}-list`;
        const errorId = error ? `${selectId}-error` : undefined;
        const optionId = (i: number) => `${selectId}-opt-${i}`;

        // Parsing options from children if options prop is not provided
        const options = useMemo(() => {
            const opts: Option[] = optionsProp ? [...optionsProp] : [];

            // Also parse from children for backward compatibility or mixed usage
            React.Children.forEach(children, child => {
                if (React.isValidElement<{ value?: any; children?: any }>(child) && child.type === 'option') {
                    opts.push({
                        value: String(child.props.value || ''),
                        label: String(child.props.children || '')
                    });
                }
            });
            return opts;
        }, [children, optionsProp]);

        const selectedOptions = useMemo(() => {
            if (multiple && Array.isArray(value)) {
                return options.filter(opt => value.includes(String(opt.value)));
            }
            return options.filter(opt => String(opt.value) === String(value));
        }, [options, value, multiple]);

        const selectedOption = selectedOptions[0];

        const matchesSearch = (opt: Option, term: string) => {
            if (opt.value === "") return true; // Keep empty/placeholder option
            const labelText = typeof opt.label === 'string' ? opt.label : String(opt.label);
            return labelText.toLowerCase().includes(term.toLowerCase());
        };

        const filteredOptions = useMemo(() =>
            options.filter(opt => matchesSearch(opt, search)),
            [options, search]);

        const isSelected = (val: string) => multiple
            ? Array.isArray(value) && value.includes(String(val))
            : String(val) === String(value);

        const activeIdx = Math.min(activeIndex, Math.max(0, filteredOptions.length - 1));

        /** Abre a lista com a opção escolhida (ou a primeira) em destaque. */
        const openList = () => {
            if (disabled) return;
            setActiveIndex(Math.max(0, options.findIndex(o => isSelected(o.value))));
            setIsOpen(true);
        };

        /** Fecha; `returnFocus` devolve o foco ao campo (teclado/escolha), não no clique fora. */
        const closeList = (returnFocus: boolean) => {
            setIsOpen(false);
            setSearch('');
            if (returnFocus) triggerRef.current?.focus();
        };

        // Mantém a opção em destaque visível ao navegar pelas setas.
        useEffect(() => {
            if (!isOpen) return;
            document.getElementById(`${selectId}-opt-${activeIdx}`)?.scrollIntoView?.({ block: 'nearest' });
        }, [isOpen, activeIdx, selectId]);

        useEffect(() => {
            const handleClickOutside = (event: MouseEvent) => {
                const target = event.target as Node;
                const clickedInsideContainer = containerRef.current?.contains(target);
                const clickedInsideDropdown = dropdownRef.current?.contains(target);

                if (containerRef.current && !clickedInsideContainer && !clickedInsideDropdown) {
                    setIsOpen(false);
                }
            };

            let stopKeyboardRef: (() => void) | null = null;

            const updatePosition = () => {
                if (containerRef.current && isOpen) {
                    const rect = containerRef.current.getBoundingClientRect();
                    // Fundo visível descontando o teclado (senão a lista termina atrás dele).
                    const visibleBottom = getVisibleBottom();
                    const viewTop = window.visualViewport ? window.visualViewport.offsetTop : 0;
                    
                    const spaceBelow = visibleBottom - rect.bottom;
                    const spaceAbove = rect.top - viewTop;
                    
                    let placement = 'bottom';
                    let top = rect.bottom;
                    let maxHeight = 256;
                    
                    if (spaceBelow < 280 && spaceAbove > spaceBelow) {
                        placement = 'top';
                        top = rect.top;
                        maxHeight = Math.max(120, spaceAbove - 20);
                    } else {
                        maxHeight = Math.max(120, spaceBelow - 20);
                    }

                    setCoords({
                        left: rect.left,
                        top,
                        width: rect.width,
                        placement,
                        maxHeight
                    });
                }
            };

            const handleScroll = (e: Event) => {
                if (dropdownRef.current?.contains(e.target as Node)) {
                    return;
                }
                updatePosition();
            };

            if (isOpen) {
                updatePosition();
                document.addEventListener('mousedown', handleClickOutside);
                window.addEventListener('resize', updatePosition);
                if (window.visualViewport) {
                    window.visualViewport.addEventListener('resize', updatePosition);
                    window.visualViewport.addEventListener('scroll', updatePosition);
                }
                window.addEventListener('scroll', handleScroll, true);
                const stopKeyboard = watchKeyboard(updatePosition);
                // O teclado abre depois (foco automático na busca): mede de novo enquanto ele sobe.
                const remeasure = [150, 400, 800].map(ms => setTimeout(updatePosition, ms));
                stopKeyboardRef = () => { stopKeyboard(); remeasure.forEach(clearTimeout); };
                
                setTimeout(() => {
                    if (containerRef.current) {
                        containerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }, 150);
            } else {
                setSearch(''); // Auto-clear search when closing
            }

            return () => {
                document.removeEventListener('mousedown', handleClickOutside);
                window.removeEventListener('resize', updatePosition);
                if (window.visualViewport) {
                    window.visualViewport.removeEventListener('resize', updatePosition);
                    window.visualViewport.removeEventListener('scroll', updatePosition);
                }
                window.removeEventListener('scroll', handleScroll, true);
                stopKeyboardRef?.();
            };
        }, [isOpen]);

        const selectValue = (val: string) => {
            if (onChange) {
                let newValue: string | string[];
                if (multiple) {
                    const currentValues = Array.isArray(value) ? value : [];
                    if (currentValues.includes(val)) {
                        newValue = currentValues.filter(v => v !== val);
                    } else {
                        newValue = [...currentValues, val];
                    }
                } else {
                    newValue = val;
                }

                const event = {
                    target: { value: newValue, name: props.name },
                    persist: () => { },
                };
                onChange(event);
            }
            if (!multiple) {
                closeList(true);
            } else {
                searchRef.current?.focus(); // em múltiplo a lista fica aberta: o foco não pode se perder
            }
        };

        const handleSelect = (val: string, e: React.MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            selectValue(val);
        };

        /** Texto mostrado no campo (também serve de nome quando não há rótulo). */
        const hasSelection = selectedOptions.length > 0 && !(selectedOptions.length === 1 && selectedOptions[0].value === "");
        const displayText = hasSelection
            ? (multiple ? `${selectedOptions.length} selecionado(s)` : selectedOptions[0].label)
            : (placeholder || 'Selecione...');

        const onTriggerKeyDown = (e: React.KeyboardEvent) => {
            if (disabled || e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopPropagation();
                if (!isOpen) openList();
            }
            // Esc com a lista fechada não é tratado aqui: segue para quem está por cima (ex.: o modal)
        };

        const createTerm = createAction ? search.trim() : '';
        const create = () => {
            closeList(false);
            createAction?.onCreate(createTerm);
        };

        const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.nativeEvent.isComposing) return;
            const last = filteredOptions.length - 1;
            switch (e.key) {
                case 'ArrowDown': e.preventDefault(); setActiveIndex(Math.min(last, activeIdx + 1)); break;
                case 'ArrowUp': e.preventDefault(); setActiveIndex(Math.max(0, activeIdx - 1)); break;
                case 'Home': e.preventDefault(); setActiveIndex(0); break;
                case 'End': e.preventDefault(); setActiveIndex(Math.max(0, last)); break;
                case 'Enter': {
                    e.preventDefault();
                    const opt = filteredOptions[activeIdx];
                    if (createTerm && !filteredOptions.some(o => o.value !== '')) create();
                    else if (opt) selectValue(opt.value);
                    break;
                }
                case 'Escape':
                    // preventDefault: o modal por baixo vê o Esc como já tratado e não fecha junto
                    e.preventDefault();
                    closeList(true);
                    break;
                case 'Tab':
                    // A lista fica no fim da página: deixar o Tab seguir levaria o foco para fora dela
                    e.preventDefault();
                    closeList(true);
                    break;
            }
        };

        return (
            <div className="flex flex-col gap-1.5 w-full relative" ref={containerRef}>
                {label && (
                    <label
                        id={labelId}
                        htmlFor={selectId}
                        onClick={(e) => { e.preventDefault(); if (!disabled) triggerRef.current?.focus(); }}
                        className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 cursor-pointer"
                    >
                        {label} {props.required && <span className="text-red-500">*</span>}
                    </label>
                )}

                <div className="relative group">
                    {/* Native hidden select for ref and traditional form support */}
                    <select
                        ref={ref}
                        id={selectId}
                        value={value ?? ''}
                        onChange={onChange}
                        className="sr-only"
                        {...props}
                        tabIndex={-1}
                        aria-hidden="true"
                        required={props.required}
                    >
                        {options.map(opt => (
                            <option key={`${opt.value}-${opt.label}`} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>

                    {leftIcon && (
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 z-10 pointer-events-none group-focus-within:text-primary transition-colors">
                            {leftIcon}
                        </div>
                    )}

                    {/* Custom Trigger: a caixa recebe o clique do mouse; o combobox dentro recebe o teclado e o leitor de tela */}
                    <div
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (disabled) return;
                            if (isOpen) closeList(false); else openList();
                        }}
                        className={`
                            flex items-center w-full px-4
                            ${isPill
                                ? `${TOOLBAR_PILL} focus-within:ring-2 focus-within:ring-inset focus-within:ring-brand/40`
                                : `h-12 bg-white dark:bg-surface-2 text-slate-900 dark:text-slate-100 border
                            ${isOpen ? 'border-primary ring-2 ring-primary/20 shadow-lg shadow-primary/10' : 'border-slate-200 dark:border-slate-800'}
                            focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20
                            rounded-xl shadow-sm`}
                            transition-all duration-200
                            ${disabled
                                ? 'opacity-30 cursor-not-allowed bg-slate-100 dark:bg-slate-900/60 grayscale pointer-events-none select-none'
                                : `cursor-pointer ${isPill ? '' : 'hover:border-slate-300 dark:hover:border-slate-700'}`
                            }
                            ${leftIcon ? 'pl-11' : ''} 
                            ${className}
                        `}
                    >
                        <div
                            ref={triggerRef}
                            role="combobox"
                            tabIndex={disabled ? -1 : 0}
                            aria-haspopup="listbox"
                            aria-expanded={isOpen}
                            aria-controls={isOpen ? listId : undefined}
                            aria-labelledby={label ? labelId : undefined}
                            aria-label={label ? undefined : ariaLabel ?? (typeof displayText === 'string' ? displayText : placeholder || 'Selecione')}
                            aria-required={props.required || undefined}
                            aria-invalid={!!error || undefined}
                            aria-describedby={errorId}
                            aria-disabled={disabled || undefined}
                            onKeyDown={onTriggerKeyDown}
                            className="flex-1 min-w-0 h-full flex items-center outline-none"
                        >
                            {!multiple && hasSelection && selectedOption?.icon && (
                                <span className="shrink-0 mr-3 flex items-center" aria-hidden="true">{selectedOption.icon}</span>
                            )}
                            <span className={`block flex-1 text-sm ${selectedOptions.length === 0 || (selectedOptions.length === 1 && selectedOptions[0].value === "") ? 'text-slate-400 dark:text-slate-500 truncate' : `font-medium ${isPill ? 'truncate' : 'whitespace-pre-line'}`}`}>
                                {displayText}
                            </span>
                        </div>

                        <div className={`ml-2 transition-colors ${disabled ? 'text-slate-400 dark:text-slate-600' : 'text-slate-400 group-focus-within:text-primary'}`}>
                            {clearable && !disabled && value && value !== '' && !(Array.isArray(value) && value.length === 0) && (
                                <button
                                    type="button"
                                    aria-label="Limpar seleção"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const newValue = multiple ? [] : '';
                                        const event = { target: { value: newValue, name: props.name }, persist: () => {} };
                                        onChange?.(event);
                                    }}
                                    className="mr-1 p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                                >
                                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
                                </button>
                            )}
                            <span className={`material-symbols-outlined text-xl transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true">
                                {disabled ? 'lock' : 'expand_more'}
                            </span>
                        </div>
                    </div>

                    {/* Dropdown Menu - Portaled */}
                    {isOpen && createPortal(
                        <div
                            style={{
                                position: 'fixed',
                                left: coords.left,
                                top: coords.top,
                                width: coords.width,
                                zIndex: 99999, // Higher than Modal
                                transform: coords.placement === 'top' ? 'translateY(-100%)' : 'none',
                                pointerEvents: 'none', // Prevent the wrapper from blocking clicks
                            }}
                        >
                            <div
                                ref={dropdownRef}
                                style={{ maxHeight: `${coords.maxHeight}px`, pointerEvents: 'auto' }}
                                className={`bg-white dark:bg-surface-2 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden animate-in fade-in flex flex-col duration-200 ${coords.placement === 'top' ? 'mb-2' : 'mt-2'}`}
                            >
                                {/* Search Field */}
                                <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30">
                                    <div className="relative">
                                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 text-lg" aria-hidden="true">search</span>
                                        <input aria-label="Filtrar opções..."
                                            ref={searchRef}
                                            autoFocus
                                            type="text"
                                            placeholder="Filtrar opções..."
                                            aria-controls={listId}
                                            aria-autocomplete="list"
                                            aria-activedescendant={filteredOptions[activeIdx] ? optionId(activeIdx) : undefined}
                                            value={search}
                                            onChange={(e) => {
                                                const term = e.target.value;
                                                setSearch(term);
                                                // destaque: a 1ª opção que casa com o texto (a opção vazia não conta), ou a escolhida
                                                const found = options.filter(o => matchesSearch(o, term));
                                                const idx = term ? found.findIndex(o => o.value !== '') : found.findIndex(o => isSelected(o.value));
                                                setActiveIndex(Math.max(0, idx));
                                                if (onSearchChange) onSearchChange(term);
                                            }}
                                            className="w-full h-10 pl-9 pr-3 bg-white dark:bg-slate-800 text-sm border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-slate-900 dark:text-white transition-all"
                                            onClick={(e) => e.stopPropagation()}
                                            onKeyDown={onSearchKeyDown}
                                            onFocus={(e) => {
                                                // Natively ensure search input is fully visible if keyboard causes reflow
                                                setTimeout(() => {
                                                    e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                }, 300);
                                            }}
                                        />
                                    </div>
                                </div>

                                {createAction && (
                                    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); create(); }}
                                        className="shrink-0 px-4 py-3 text-sm font-bold text-primary text-left border-b border-slate-100 dark:border-slate-800 hover:bg-primary/10">
                                        + {createAction!.label}
                                    </button>
                                )}

                                {/* Options List */}
                                <div
                                    id={listId}
                                    role="listbox"
                                    aria-multiselectable={multiple || undefined}
                                    aria-labelledby={label ? labelId : undefined}
                                    aria-label={label ? undefined : ariaLabel ?? (placeholder || 'Opções')}
                                    className="flex-1 overflow-y-auto no-scrollbar py-1"
                                >
                                    {filteredOptions.length > 0 ? (
                                        filteredOptions.map((opt, i) => (
                                            <div
                                                key={`${opt.value}-${opt.label}`}
                                                id={optionId(i)}
                                                role="option"
                                                aria-selected={isSelected(opt.value)}
                                                onClick={(e) => handleSelect(opt.value, e)}
                                                className={`
                                                    px-4 py-2.5 text-sm cursor-pointer transition-all flex items-center justify-between
                                                    ${isSelected(opt.value)
                                                        ? 'bg-primary/10 text-primary font-semibold'
                                                        : `text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 ${i === activeIdx ? 'bg-slate-50 dark:bg-slate-800/50' : ''}`}
                                                `}
                                            >
                                                <div className="flex items-center gap-3 truncate">
                                                    {multiple && (
                                                        <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${Array.isArray(value) && value.includes(String(opt.value)) ? 'bg-primary border-primary' : 'border-slate-300 dark:border-slate-600'}`}>
                                                            {Array.isArray(value) && value.includes(String(opt.value)) && (
                                                                <span className="material-symbols-outlined text-white text-[12px] font-bold" aria-hidden="true">check</span>
                                                            )}
                                                        </div>
                                                    )}
                                                    {opt.icon && (
                                                        <span className="shrink-0 flex items-center" aria-hidden="true">{opt.icon}</span>
                                                    )}
                                                    <span className="whitespace-pre-line">{opt.label}</span>
                                                </div>
                                                {!multiple && String(opt.value) === String(value) && (
                                                    <span className="material-symbols-outlined text-lg" aria-hidden="true">check</span>
                                                )}
                                            </div>
                                        ))
                                    ) : (
                                        <div className="px-4 py-10 text-center">
                                            <span className="material-symbols-outlined text-slate-300 dark:text-slate-600 text-4xl mb-2" aria-hidden="true">search_off</span>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum resultado encontrado.</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>,
                        document.body
                    )}
                </div>

                {error && (
                    <span id={errorId} role="alert" className="text-red-500 text-[11px] font-medium ml-1">
                        {error}
                    </span>
                )}
            </div>
        );
    }
);

Select.displayName = 'Select';
