import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { HeaderFilterContext } from '../../contexts/HeaderFilterContext';
import { CollapsibleArea } from '../shell/headerParts';
import { Modal } from '../ui/Modal';
import { SearchInput } from '../ui/SearchInput';
import { FilterChipsRow } from './FilterChipsRow';
import { FilterPanel } from './FilterPanel';
import { buildChips, countInUse, type FilterField } from './filterFields';
import { INLINE_SEARCH_INPUT, InlineSearchButton } from './InlineSearchButton';

export interface MaterialsFilters {
    companyId: string;
    status: number | 'all';
}

interface MaterialsFilterBarProps {
    search: string;
    onSearchChange: (value: string) => void;
    onSearch: () => void;
    companies: { id: string; name: string }[];
    statuses: { id: number; description: string }[];
    /** O que vale na lista agora. */
    applied: MaterialsFilters;
    onApply: (filters: MaterialsFilters) => void;
    isApplying?: boolean;
    /** Sem permissão ou sem tela de cadastro: o botão não aparece. */
    onAdd?: () => void;
    onImport?: () => void;
}

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40';

/** Só o ícone enquanto falta espaço, para sobrar lugar para a busca. */
const ActionButton: React.FC<{ icon: string; label: string; onClick: () => void; className: string }> = ({ icon, label, onClick, className }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className={`h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-label font-semibold cursor-pointer xl:px-4 ${FOCUS_RING} ${className}`}
    >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{icon}</span>
        <span className="hidden xl:inline">{label}</span>
    </button>
);

/** Escolha única: tocar na opção já confirma. */
const ChoiceList: React.FC<{ field: FilterField; value: string; onChoose: (value: string) => void }> = ({ field, value, onChoose }) => (
    <div role="radiogroup" aria-label={field.label} className="flex flex-col">
        {field.options.map(option => {
            const isChosen = String(option.value) === value;
            return (
                <button
                    key={String(option.value)}
                    type="button"
                    role="radio"
                    aria-checked={isChosen}
                    onClick={() => onChoose(String(option.value))}
                    className={`flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 text-left text-body text-fg cursor-pointer hover:bg-surface-2 ${isChosen ? 'font-semibold' : ''} ${FOCUS_RING}`}
                >
                    {option.label}
                    {isChosen && <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[22px] text-brand">check</span>}
                </button>
            );
        })}
    </div>
);

const toValues = ({ companyId, status }: MaterialsFilters) => ({ companyId, materialStatusId: status === 'all' ? '' : String(status) });
const withValue = (filters: MaterialsFilters, key: string, value: string): MaterialsFilters =>
    key === 'companyId' ? { ...filters, companyId: value } : { ...filters, status: value ? Number(value) : 'all' };

/** Filtros de Materiais no estilo Novo: mesma linha e mesmo painel das telas de Gestão. */
export const MaterialsFilterBar: React.FC<MaterialsFilterBarProps> = ({
    search, onSearchChange, onSearch, companies, statuses, applied, onApply, isApplying, onAdd, onImport,
}) => {
    const [draft, setDraft] = useState(applied);
    const [isPanelOpen, setIsPanelOpen] = useState(false);
    const [editing, setEditing] = useState<{ key: string; origin: 'chip' | 'panel' } | null>(null);
    const latestApplied = useRef(applied);
    latestApplied.current = applied;

    const fields: FilterField[] = [
        ...(companies.length > 0 ? [{ key: 'companyId', label: 'Empresa', group: 'material' as const, kind: 'list' as const, options: companies.map(c => ({ value: String(c.id), label: c.name })) }] : []),
        { key: 'materialStatusId', label: 'Situação', group: 'material', kind: 'list', options: [{ value: '', label: 'Todos' }, ...statuses.map(s => ({ value: String(s.id), label: s.description }))] },
    ];
    // A empresa define preço e estoque: troca, mas não sai.
    const chips = buildChips(fields, toValues(applied), false).map(chip => (chip.key === 'companyId' ? { ...chip, removable: false } : chip));
    const count = countInUse(fields, toValues(applied));

    const openPanel = useCallback(() => {
        setDraft(latestApplied.current);
        setIsPanelOpen(true);
    }, []);
    const { collapsed, setEntry } = useContext(HeaderFilterContext);
    useEffect(() => { setEntry({ count, open: openPanel }); }, [count, openPanel, setEntry]);
    useEffect(() => () => setEntry(null), [setEntry]);

    const editingField = fields.find(field => field.key === editing?.key);
    const editingFilters = editing?.origin === 'panel' ? draft : applied;
    const choose = (value: string) => {
        if (!editing) return;
        const next = withValue(editingFilters, editing.key, value);
        if (editing.origin === 'panel') setDraft(next); else onApply(next);
        setEditing(null);
    };
    // No celular, com texto na busca, a seta de buscar fica no lugar de Importar e Novo.
    const actionDisplay = search ? 'hidden md:flex' : 'flex';

    return (
        <>
            <CollapsibleArea collapsed={collapsed}>
                <div className="border-b border-fg/10 bg-surface">
                    <FilterChipsRow
                        chips={chips}
                        count={count}
                        onOpenPanel={openPanel}
                        onEditChip={key => setEditing({ key, origin: 'chip' })}
                        onRemoveChip={key => onApply(withValue(applied, key, ''))}
                        trailingClassName="md:min-w-[400px] md:max-w-[760px]"
                        trailing={(
                            <>
                                <SearchInput
                                    containerClassName="min-w-0 flex-1"
                                    className={INLINE_SEARCH_INPUT}
                                    value={search}
                                    onChange={e => onSearchChange(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') onSearch(); }}
                                    onClear={() => onSearchChange('')}
                                    enterKeyHint="search"
                                    placeholder="Buscar material..."
                                />
                                <div className={search ? '' : 'hidden md:block'}><InlineSearchButton onClick={onSearch} /></div>
                                {onImport && <ActionButton icon="upload_file" label="Importar" onClick={onImport} className={`${actionDisplay} bg-surface-2 text-fg hover:brightness-95`} />}
                                {onAdd && <ActionButton icon="add" label="Novo" onClick={onAdd} className={`${actionDisplay} bg-brand text-on-brand hover:bg-brand-strong`} />}
                            </>
                        )}
                    />
                </div>
            </CollapsibleArea>

            <FilterPanel
                isOpen={isPanelOpen}
                onClose={() => setIsPanelOpen(false)}
                fields={fields}
                values={toValues(draft)}
                onEdit={field => setEditing({ key: field.key, origin: 'panel' })}
                onClear={() => setDraft(prev => ({ ...prev, status: 'all' }))}
                onApply={() => { onApply(draft); setIsPanelOpen(false); }}
                isApplying={isApplying}
            />

            <Modal isOpen={!!editingField} onClose={() => setEditing(null)} title={`Filtrar por ${editingField?.label ?? ''}`} maxWidth="md" compact>
                {editingField && <ChoiceList field={editingField} value={(toValues(editingFilters) as Record<string, string>)[editingField.key]} onChoose={choose} />}
            </Modal>
        </>
    );
};
