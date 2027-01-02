import React, { useLayoutEffect, useRef, useState } from 'react';
import { layoutChips, type FilterChip } from './filterFields';

export interface FilterSearch {
    value: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    isBusy: boolean;
}

interface FilterChipsRowProps {
    chips: FilterChip[];
    /** Filtros em uso (não itens). */
    count: number;
    period?: { label: string; onClick: () => void };
    search?: FilterSearch;
    /** Botões próprios da tela (em aberto/período, líderes). */
    leading?: React.ReactNode;
    /** Campo da tela na mesma linha. No celular ele ocupa o lugar das etiquetas; o número no botão diz quantos filtros há. */
    trailing?: React.ReactNode;
    /** Largura do campo da tela no computador. */
    trailingClassName?: string;
    onOpenPanel: () => void;
    onEditChip: (key: string) => void;
    onRemoveChip: (key: string) => void;
}

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40';
const ICON_BUTTON = `flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg cursor-pointer hover:bg-surface-2 ${FOCUS_RING}`;
/** 36 px à vista; os botões de dentro têm 44 px de área de toque. */
const PILL = 'flex h-9 items-center rounded-full bg-surface-2 text-label text-fg';
const GAP = 8;

export const filterButtonLabel = (count: number) => (count > 0 ? `Filtros, ${count} em uso` : 'Filtros');

const Icon: React.FC<{ name: string; className?: string }> = ({ name, className = 'text-[20px]' }) => (
    <span aria-hidden="true" className={`material-symbols-outlined ${className}`}>{name}</span>
);

const Chip: React.FC<{ chip: FilterChip; onEdit: () => void; onRemove: () => void }> = ({ chip, onEdit, onRemove }) => (
    <div className={`${PILL} min-w-0`}>
        <button
            type="button"
            onClick={onEdit}
            aria-label={`${chip.label}: ${chip.value}`}
            title={`${chip.label}: ${chip.value}`}
            className={`flex h-11 min-w-0 items-center gap-1 rounded-full pl-3.5 cursor-pointer whitespace-nowrap ${chip.removable ? '' : 'pr-3.5'} ${FOCUS_RING}`}
        >
            <span className="shrink-0 text-fg-muted">{chip.label}:</span>
            <span className="min-w-0 max-w-[160px] truncate font-semibold">{chip.value}</span>
        </button>
        {chip.removable && (
            <button type="button" onClick={onRemove} aria-label={`Remover filtro ${chip.label}`} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-muted cursor-pointer hover:text-fg ${FOCUS_RING}`}>
                <Icon name="close" className="text-[18px]" />
            </button>
        )}
    </div>
);

/** Mede as etiquetas e decide quais cabem no espaço que sobra na linha. */
const useFittingChips = (chips: FilterChip[]) => {
    const areaRef = useRef<HTMLDivElement>(null);
    const measureRef = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(chips.length);
    const signature = chips.map(c => `${c.key}:${c.value}:${c.removable}`).join('|');

    useLayoutEffect(() => {
        const area = areaRef.current;
        const measure = measureRef.current;
        if (!area || !measure) return;
        const update = () => {
            const widths = Array.from(measure.children, el => Math.ceil(el.getBoundingClientRect().width));
            setVisible(layoutChips(widths, area.clientWidth, GAP));
        };
        update();
        if (typeof ResizeObserver === 'undefined') return;
        // A cópia também é observada: a fonte pode carregar depois e mudar as larguras.
        const observer = new ResizeObserver(update);
        observer.observe(area);
        observer.observe(measure);
        return () => observer.disconnect();
    }, [signature]);

    return { areaRef, measureRef, visible };
};

const SearchField: React.FC<{ search: FilterSearch; onClose: () => void }> = ({ search, onClose }) => (
    <form
        className="flex min-w-0 flex-1 items-center gap-2"
        onSubmit={e => { e.preventDefault(); if (search.value.trim() && !search.isBusy) search.onSubmit(); }}
    >
        <input
            type="text"
            autoFocus
            aria-label="Buscar SS/OS"
            placeholder="Buscar SS/OS"
            enterKeyHint="search"
            value={search.value}
            onChange={e => search.onChange(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') onClose(); }}
            className="h-11 min-w-0 flex-1 rounded-full border-none bg-surface-2 px-5 text-body text-fg outline-none placeholder:text-fg-muted focus:ring-2 focus:ring-brand/40"
        />
        <button type="submit" aria-label="Pesquisar" disabled={search.isBusy || !search.value.trim()} className={`${ICON_BUTTON} disabled:opacity-40 disabled:cursor-default`}>
            <Icon name={search.isBusy ? 'progress_activity' : 'search'} className={`text-[22px] ${search.isBusy ? 'animate-spin' : ''}`} />
        </button>
        <button type="button" onClick={onClose} aria-label="Fechar busca" className={ICON_BUTTON}>
            <Icon name="close" className="text-[22px]" />
        </button>
    </form>
);

/** Linha de 52 px (68 com a busca aberta, para o campo respirar): Filtros, período, etiquetas do que está aplicado e lupa. Não rola nem quebra. */
export const FilterChipsRow: React.FC<FilterChipsRowProps> = ({ chips, count, period, search, leading, trailing, trailingClassName = 'md:min-w-[320px] md:max-w-[480px]', onOpenPanel, onEditChip, onRemoveChip }) => {
    const [searchOpen, setSearchOpen] = useState(false);
    const filterButtonRef = useRef<HTMLButtonElement>(null);
    const { areaRef, measureRef, visible } = useFittingChips(chips);
    const showSearch = !!search && searchOpen;

    const renderChip = (chip: FilterChip) => (
        <Chip
            key={chip.key}
            chip={chip}
            onEdit={() => onEditChip(chip.key)}
            onRemove={() => {
                onRemoveChip(chip.key);
                // O ✕ some junto com a etiqueta: o foco do teclado fica na linha.
                filterButtonRef.current?.focus({ preventScroll: true });
            }}
        />
    );

    return (
        <div className={`relative flex items-center gap-2 bg-surface ${showSearch ? 'h-[68px] px-4 md:px-6' : 'h-[52px] px-3 md:px-4'}`}>
            {showSearch && <SearchField search={search} onClose={() => setSearchOpen(false)} />}
            <div hidden={showSearch} className={showSearch ? undefined : 'flex min-w-0 flex-1 items-center gap-2'}>
                {leading}
                <button
                    ref={filterButtonRef}
                    type="button"
                    onClick={onOpenPanel}
                    aria-label={filterButtonLabel(count)}
                    title="Filtros"
                    className={`flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full cursor-pointer ${FOCUS_RING}`}
                >
                    <span className="flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-label font-semibold text-fg md:px-3.5">
                        <Icon name="tune" />
                        <span className="hidden md:inline">Filtros</span>
                        {count > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-caption font-semibold text-on-brand">{count}</span>}
                    </span>
                </button>
                {period && (
                    <div className={`${PILL} shrink-0`}>
                        <button type="button" onClick={period.onClick} aria-label={`Período: ${period.label}`} title={`Período: ${period.label}`} className={`flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3 font-semibold cursor-pointer ${FOCUS_RING}`}>
                            <span className="hidden md:inline-flex"><Icon name="calendar_month" /></span>
                            {period.label}
                        </button>
                    </div>
                )}
                <div ref={areaRef} className={`${trailing ? 'hidden md:flex' : 'flex'} h-11 min-w-0 flex-1 items-center gap-2 overflow-hidden`}>
                    {chips.slice(0, visible).map(renderChip)}
                </div>
                {trailing && <div className={`flex min-w-0 flex-1 items-center gap-2 ${trailingClassName}`}>{trailing}</div>}
                {search && (
                    <button type="button" onClick={() => setSearchOpen(true)} aria-label="Buscar SS/OS" title="Buscar SS/OS" className={ICON_BUTTON}>
                        <Icon name="search" className="text-[22px]" />
                    </button>
                )}
            </div>
            {/* Cópia fora da vista, só para medir as larguras. */}
            <div className="pointer-events-none absolute left-0 top-0 h-0 w-0 overflow-hidden" aria-hidden="true" inert>
                <div ref={measureRef} className="flex w-max gap-2">
                    {chips.map(chip => <Chip key={chip.key} chip={chip} onEdit={() => {}} onRemove={() => {}} />)}
                </div>
            </div>
        </div>
    );
};
