import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { BottomSheet } from '../ui/BottomSheet';
import { FILTER_GROUP_LABELS, fieldValueLabel, isFieldInUse, type FilterField, type FilterGroup, type FilterValues } from './filterFields';

interface FilterPanelProps {
    isOpen: boolean;
    onClose: () => void;
    fields: FilterField[];
    /** Rascunho: o que está sendo escolhido, ainda não aplicado. */
    values: FilterValues;
    onEdit: (field: FilterField) => void;
    onClear: () => void;
    onApply: () => void;
    isApplying?: boolean;
}

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40';

const FIELD_ICONS: Record<string, string> = {
    contractId: 'contract',
    responsibleTeamId: 'groups',
    orderTeamId: 'support_agent',
    systemParentId: 'account_tree',
    systemId: 'account_tree',
    unitTypeParentId: 'category',
    unitTypeId: 'category',
    unitId: 'apartment',
    assetTagId: 'grid_view',
    assetTagSubId: 'location_on',
    orderTypeId: 'assignment',
    orderTypeSubId: 'assignment',
    orderObjectId: 'flag',
    causeReasonId: 'help',
    orderPlanId: 'event_note',
    maintenancePlanId: 'build',
    requestedServicesDoc: 'description',
    typeId: 'category',
    statusId: 'info',
    companyId: 'apartment',
    materialStatusId: 'info',
};

const rowValue = (field: FilterField, values: FilterValues): string => {
    if (!isFieldInUse(field, values)) return 'Todos';
    const { text, count } = fieldValueLabel(field, values);
    if (text !== String(count)) return text;
    return `${count} ${count === 1 ? 'item' : 'itens'}`;
};

const hasFilterInUse = (fields: FilterField[], values: FilterValues) => fields.some(field => isFieldInUse(field, values));

const FilterRow: React.FC<{ field: FilterField; values: FilterValues; onEdit: (field: FilterField) => void }> = ({ field, values, onEdit }) => {
    const value = rowValue(field, values);
    const inUse = isFieldInUse(field, values);
    return (
        <button
            type="button"
            onClick={() => onEdit(field)}
            aria-label={`${field.label}: ${value}`}
            className={`w-full min-h-14 px-3 flex items-center gap-3 text-left cursor-pointer transition-colors hover:bg-surface-2 active:bg-surface-2 focus-visible:ring-inset ${FOCUS_RING}`}
        >
            <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${inUse ? 'bg-brand text-on-brand' : 'bg-surface-2 text-fg-muted'}`}>
                <span className="material-symbols-outlined text-[20px]">{FIELD_ICONS[field.key] ?? 'filter_alt'}</span>
            </span>
            <span className={`shrink-0 text-body text-fg ${inUse ? 'font-semibold' : ''}`}>{field.label}</span>
            <span className="flex min-w-0 flex-1 justify-end">
                <span className={`truncate text-label ${inUse ? 'rounded-full bg-brand-soft px-3 py-1 font-semibold text-fg' : 'text-fg-muted'}`}>{value}</span>
            </span>
            <span aria-hidden="true" className="shrink-0 material-symbols-outlined text-[20px] text-fg-muted">chevron_right</span>
        </button>
    );
};

const FilterGroupSection: React.FC<{ group: FilterGroup; children: React.ReactNode }> = ({ group, children }) => {
    const titleId = useId();
    return (
        <section aria-labelledby={titleId} className="flex flex-col gap-2">
            <h3 id={titleId} className="px-1 text-label font-semibold text-fg-muted">{FILTER_GROUP_LABELS[group]}</h3>
            <div className="divide-y divide-fg/10 overflow-hidden rounded-2xl border border-fg/10 bg-surface">{children}</div>
        </section>
    );
};

const PanelBody: React.FC<Pick<FilterPanelProps, 'fields' | 'values' | 'onEdit'>> = ({ fields, values, onEdit }) => (
    <div className="flex flex-col gap-5 p-4">
        {(Object.keys(FILTER_GROUP_LABELS) as FilterGroup[]).map(group => {
            const groupFields = fields.filter(field => field.group === group);
            if (groupFields.length === 0) return null;
            return (
                <FilterGroupSection key={group} group={group}>
                    {groupFields.map(field => <FilterRow key={field.key} field={field} values={values} onEdit={onEdit} />)}
                </FilterGroupSection>
            );
        })}
    </div>
);

const PanelActions: React.FC<Pick<FilterPanelProps, 'onClear' | 'onApply' | 'isApplying'> & { canClear: boolean }> = ({ onClear, onApply, isApplying, canClear }) => (
    <div className="flex gap-3 border-t border-fg/10 bg-surface p-4">
        <button type="button" onClick={onClear} disabled={!canClear} className={`h-12 px-5 rounded-full text-body font-semibold text-fg bg-surface-2 cursor-pointer disabled:opacity-50 disabled:cursor-default ${FOCUS_RING}`}>
            Limpar
        </button>
        <button
            type="button"
            onClick={onApply}
            disabled={isApplying}
            className={`h-12 flex-1 rounded-full text-body font-semibold bg-brand text-on-brand cursor-pointer disabled:opacity-60 disabled:cursor-default ${FOCUS_RING}`}
        >
            Aplicar filtros
        </button>
    </div>
);

/** Computador: painel lateral à direita, com a lista ainda visível ao lado. */
const SidePanel: React.FC<FilterPanelProps> = ({ isOpen, onClose, fields, values, onEdit, ...actions }) => {
    const dialogRef = useRef<HTMLDivElement>(null);
    useBackToClose(isOpen, onClose);
    useDialogA11y(isOpen, onClose, dialogRef);
    if (!isOpen) return null;
    return createPortal(
        <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Filtros" className="fixed inset-0 z-9999 flex justify-end outline-none">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <div className="relative flex h-full w-[400px] max-w-full flex-col bg-surface shadow-2xl animate-in slide-in-from-right duration-200 motion-reduce:animate-none">
                <header className="flex shrink-0 items-center justify-between py-3 pl-5 pr-3">
                    <h2 className="text-headline font-semibold text-fg">Filtros</h2>
                    <button type="button" onClick={onClose} aria-label="Fechar" className={`flex h-11 w-11 items-center justify-center rounded-full text-fg cursor-pointer hover:bg-surface-2 ${FOCUS_RING}`}>
                        <span aria-hidden="true" className="material-symbols-outlined text-[24px]">close</span>
                    </button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto">
                    <PanelBody fields={fields} values={values} onEdit={onEdit} />
                </div>
                <PanelActions {...actions} canClear={hasFilterInUse(fields, values)} />
            </div>
        </div>,
        document.body
    );
};

/** Todos os filtros da tela, por grupo. Nada muda na lista até "Aplicar filtros". */
export const FilterPanel: React.FC<FilterPanelProps> = (props) => {
    const isDesktop = useMediaQuery('(min-width: 768px)');
    if (isDesktop) return <SidePanel {...props} />;

    const { isOpen, onClose, fields, values, onEdit, ...actions } = props;
    return (
        <BottomSheet isOpen={isOpen} onClose={onClose} height="auto" ariaLabel="Filtros" title={<h2 className="text-headline font-semibold text-fg">Filtros</h2>}>
            <PanelBody fields={fields} values={values} onEdit={onEdit} />
            <div className="sticky bottom-0">
                <PanelActions {...actions} canClear={hasFilterInUse(fields, values)} />
            </div>
        </BottomSheet>
    );
};
