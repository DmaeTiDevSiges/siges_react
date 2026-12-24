import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { HeaderFilterContext } from '../../contexts/HeaderFilterContext';
import { useContractTeamOptions } from '../../hooks/useContractTeamOptions';
import type { FilterOption } from '../../utils/contractFilterOption';
import { CollapsibleArea } from '../shell/headerParts';
import { FilterSelectionContent } from '../ui/FilterSelectionContent';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { TreeFilterModal } from '../ui/TreeFilterModal';
import { FilterChipsRow, type FilterSearch } from './FilterChipsRow';
import { FilterPanel } from './FilterPanel';
import { buildChips, buildFilterFields, countInUse, filterKeysFor, teamFilterOptions, toIds, type FilterField, type FilterValues } from './filterFields';

export interface CompactFilterBarProps {
    /** O que está sendo escolhido (estado da tela). */
    draft: FilterValues;
    setDraft: (update: (prev: any) => any) => void;
    /** O que vale na lista agora; é o que as etiquetas mostram. */
    applied: FilterValues;
    /** Aplica o rascunho atual. `false` = recusado (ex.: sem contrato), o painel continua aberto. */
    onApply: () => boolean | void;
    filterSelectOptions: Record<string, any>;
    unitSubTypes: any[];
    assetTagSubOptions: any[];
    orderSubTypes: any[];
    handleSystemChange: (ids: string[]) => void;
    /** Como a tela limpa Sistema, quando não é com a lista vazia (Visitas e SS's marcam todos). */
    onClearSystem?: () => void;
    handleParentUnitTypeChange: (ids: string[]) => void;
    handleOrderTypeChange: (ids: string[]) => void;
    handleSectorChange: (ids: string[]) => void;
    hiddenFilters?: string[];
    showMaintenancePlanFilter?: boolean;
    showDocumentFilter?: boolean;
    showAssetFilters?: boolean;
    showUnitStatusFilter?: boolean;
    requireContract?: boolean;
    period?: { label: string; onClick: () => void };
    search?: FilterSearch;
    leading?: React.ReactNode;
    /** Campo da tela na mesma linha (ex.: busca de ativos). */
    trailing?: React.ReactNode;
    /** Faixa logo abaixo da linha (ex.: líderes). */
    below?: React.ReactNode;
    isApplying?: boolean;
}

type EditOrigin = 'chip' | 'panel';

const emptyValue = (key: string): string | string[] => (key === 'requestedServicesDoc' ? '' : []);
const idsKey = (value: unknown) => toIds(value).sort().join(',');
const sameIds = (a: unknown, b: unknown) => idsKey(a) === idsKey(b);

/** Equipes escolhidas que existem nas opções dos contratos. */
const keepValidTeams = (value: unknown, options: { value: string }[]): string[] => {
    const valid = new Set(options.map(o => o.value));
    return toIds(value).filter(id => valid.has(id));
};

const DocumentEditor: React.FC<{ initialValue: string; onConfirm: (value: string) => void }> = ({ initialValue, onConfirm }) => {
    const [text, setText] = useState(initialValue);
    return (
        <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); onConfirm(text.trim()); }}>
            <Input label="Documento" autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Ex.: número do processo" maxLength={120} />
            <button type="submit" className="h-12 rounded-full bg-brand text-body font-semibold text-on-brand cursor-pointer">Confirmar</button>
        </form>
    );
};

/**
 * Filtros das telas de Gestão no estilo Novo: uma linha com o que está aplicado
 * e um painel com todos os filtros. Etiqueta age na hora; painel só ao aplicar.
 */
export const CompactFilterBar: React.FC<CompactFilterBarProps> = (props) => {
    const {
        draft, applied, filterSelectOptions, unitSubTypes, assetTagSubOptions, orderSubTypes,
        hiddenFilters, showMaintenancePlanFilter, showDocumentFilter, showAssetFilters, showUnitStatusFilter, requireContract = false,
        period, search, leading, trailing, below, isApplying,
    } = props;
    const latest = useRef(props);
    latest.current = props;

    const [isPanelOpen, setIsPanelOpen] = useState(false);
    const [editing, setEditing] = useState<{ key: string; origin: EditOrigin } | null>(null);

    const flatTeams = useMemo(() => teamFilterOptions(filterSelectOptions.teams), [filterSelectOptions.teams]);
    const draftTeams = useContractTeamOptions(filterSelectOptions.contracts, draft.contractId, flatTeams);
    const appliedTeams = useContractTeamOptions(filterSelectOptions.contracts, applied.contractId, flatTeams);

    const fieldsInput = { filterSelectOptions, unitSubTypes, assetTagSubOptions, orderSubTypes, hiddenFilters, showMaintenancePlanFilter, showDocumentFilter, showAssetFilters, showUnitStatusFilter };
    const draftFields = buildFilterFields({ ...fieldsInput, responsibleTeamOptions: draftTeams.options }, draft);
    const appliedFields = buildFilterFields({ ...fieldsInput, responsibleTeamOptions: appliedTeams.options }, applied);
    const chips = buildChips(appliedFields, applied, requireContract);
    const count = countInUse(appliedFields, applied);

    /** Tratador da tela para os campos com dependentes: limpa o filho e recarrega a lista dele. */
    const parentHandler = (key: string): ((ids: string[]) => void) | undefined => {
        const p = latest.current;
        switch (key) {
            case 'systemParentId': return p.handleSystemChange;
            case 'unitTypeParentId': return p.handleParentUnitTypeChange;
            case 'orderTypeId': return p.handleOrderTypeChange;
            case 'assetTagId': return p.handleSectorChange;
            default: return undefined;
        }
    };

    /**
     * Rascunho volta a ser igual ao aplicado. `changingKey` é o campo que vai mudar em
     * seguida: não recarrega a lista dele aqui, para as duas buscas não disputarem.
     */
    const syncDraft = (changingKey?: string) => {
        const { draft: current, applied: target } = latest.current;
        const keys = filterKeysFor(latest.current);
        keys.forEach(key => {
            if (key !== changingKey && !sameIds(current[key], target[key])) parentHandler(key)?.(toIds(target[key]));
        });
        latest.current.setDraft(prev => {
            const next = { ...prev };
            keys.forEach(key => { next[key] = target[key] ?? emptyValue(key); });
            if (toIds(target.contractId).length === 0) next.contractId = prev.contractId;
            return next;
        });
    };

    const changeField = (key: string, value: string | string[]) => {
        const handler = parentHandler(key);
        if (key === 'systemParentId' && value.length === 0 && latest.current.onClearSystem) latest.current.onClearSystem();
        else if (handler) handler(value as string[]);
        else latest.current.setDraft(prev => ({ ...prev, [key]: value }));
    };

    // O onApply das telas lê o estado do render: só pode rodar depois que o rascunho novo chegar.
    const [applyRequest, setApplyRequest] = useState(0);
    /** Contrato recém-aplicado cujas equipes ainda falta conferir. */
    const contractToCheck = useRef<string | null>(null);
    const applyDraft = (): boolean => {
        const accepted = latest.current.onApply() !== false;
        if (accepted) contractToCheck.current = idsKey(latest.current.draft.contractId);
        return accepted;
    };
    useEffect(() => {
        if (applyRequest === 0) return;
        if (!applyDraft()) syncDraft();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [applyRequest]);
    const requestApply = () => setApplyRequest(n => n + 1);

    // Trocou o contrato: sai do rascunho a equipe que não é dele.
    useEffect(() => {
        if (!draftTeams.grouped) return;
        const kept = keepValidTeams(draft.responsibleTeamId, draftTeams.options);
        if (kept.length !== toIds(draft.responsibleTeamId).length) latest.current.setDraft(prev => ({ ...prev, responsibleTeamId: kept }));
    }, [draftTeams, draft.responsibleTeamId]);

    const appliedContractKey = idsKey(applied.contractId);
    const appliedTeamsKey = idsKey(applied.responsibleTeamId);
    // As equipes do contrato podem chegar depois de aplicar: a que sobrou sai também da lista.
    useEffect(() => {
        // `applied` pode ainda ser o anterior: só confere quando o contrato aplicado chegar.
        if (contractToCheck.current !== appliedContractKey || isPanelOpen || !appliedTeams.grouped) return;
        contractToCheck.current = null;
        const kept = keepValidTeams(applied.responsibleTeamId, appliedTeams.options);
        if (kept.length === toIds(applied.responsibleTeamId).length) return;
        syncDraft();
        changeField('responsibleTeamId', kept);
        requestApply();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appliedContractKey, appliedTeamsKey, appliedTeams, isPanelOpen]);

    const openPanel = useCallback(() => {
        syncDraft();
        setIsPanelOpen(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // Com o topo encolhido a linha se recolhe e o botão de filtro passa para o topo.
    const { collapsed, setEntry } = useContext(HeaderFilterContext);
    useEffect(() => { setEntry({ count, open: openPanel }); }, [count, openPanel, setEntry]);
    useEffect(() => () => setEntry(null), [setEntry]);

    const discardPanel = () => {
        syncDraft();
        setIsPanelOpen(false);
    };
    const applyPanel = () => { if (applyDraft()) setIsPanelOpen(false); };
    const clearPanel = () => {
        draftFields.forEach(field => {
            if (requireContract && field.key === 'contractId') return;
            changeField(field.key, emptyValue(field.key));
        });
    };

    const editChip = (key: string) => {
        syncDraft();
        setEditing({ key, origin: 'chip' });
    };
    const removeChip = (key: string) => {
        syncDraft(key);
        changeField(key, emptyValue(key));
        requestApply();
    };
    const confirmEdit = (value: string | string[]) => {
        if (!editing) return;
        changeField(editing.key, value);
        if (editing.origin === 'chip') requestApply();
        setEditing(null);
    };

    const field: FilterField | undefined = editing ? draftFields.find(f => f.key === editing.key) : undefined;
    const closeEditor = () => setEditing(null);
    const waitingTeams = field?.key === 'responsibleTeamId' && draftTeams.loading;

    return (
        <>
            <CollapsibleArea collapsed={collapsed}>
                <div className="border-b border-fg/10 bg-surface">
                    <FilterChipsRow
                        chips={chips}
                        count={count}
                        period={period}
                        search={search}
                        leading={leading}
                        trailing={trailing}
                        onOpenPanel={openPanel}
                        onEditChip={editChip}
                        onRemoveChip={removeChip}
                    />
                </div>
            </CollapsibleArea>
            {below && <div className="border-b border-fg/10 bg-surface">{below}</div>}

            <FilterPanel
                isOpen={isPanelOpen}
                onClose={discardPanel}
                fields={draftFields}
                values={draft}
                onEdit={f => setEditing({ key: f.key, origin: 'panel' })}
                onClear={clearPanel}
                onApply={applyPanel}
                isApplying={isApplying}
            />

            <Modal isOpen={!!field && field.kind !== 'tree'} onClose={closeEditor} title={`Filtrar por ${field?.label ?? ''}`} maxWidth="md" compact>
                {field?.kind === 'text' && <DocumentEditor key={field.key} initialValue={String(draft[field.key] ?? '')} onConfirm={confirmEdit} />}
                {field?.kind === 'list' && (
                    <FilterSelectionContent
                        key={field.key}
                        label={field.label}
                        options={field.options as FilterOption[]}
                        initialValue={toIds(draft[field.key])}
                        onConfirm={confirmEdit}
                        keepFullSelection={requireContract && field.key === 'contractId'}
                    />
                )}
            </Modal>
            <TreeFilterModal
                isOpen={field?.kind === 'tree' && !waitingTeams}
                onClose={closeEditor}
                label={field?.label ?? ''}
                options={field?.kind === 'tree' ? field.options : []}
                value={field ? toIds(draft[field.key]) : []}
                onConfirm={confirmEdit}
            />
        </>
    );
};
