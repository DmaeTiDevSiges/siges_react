import React, { useState, useCallback, useEffect, useMemo, useRef, forwardRef, useImperativeHandle } from 'react';
import { FilterSelect } from './FilterSelect';
import { TreeFilterSelect } from './TreeFilterSelect';
import { FilterSelectionContent } from './FilterSelectionContent';
import { Modal } from './Modal';
import { Input } from './Input';
import { contractFilterOptions, type FilterOption } from '../../utils/contractFilterOption';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useDraggableScroll } from '../../hooks/useDraggableScroll';
import { useContractTeamOptions } from '../../hooks/useContractTeamOptions';

export interface FilterBarResponsiveHandle {
    openMobileFilters: () => void;
    totalActiveFilters: number;
}

interface FilterBarResponsiveProps {
    advancedFilters: Record<string, any>;
    setAdvancedFilters: React.Dispatch<React.SetStateAction<any>>;
    filterSelectOptions: Record<string, any>;
    handleSystemChange: (id: string | string[]) => void;
    onClearSystem?: () => void;
    handleParentUnitTypeChange: (id: string | string[]) => void;
    handleOrderTypeChange: (id: string | string[]) => void;
    handleSectorChange: (id: string | string[]) => void;
    unitSubTypes: any[];
    assetTagSubOptions: any[];
    orderSubTypes: any[];
    onApply?: () => void;
    onActiveFiltersChange?: (count: number) => void;
    children?: React.ReactNode;
    hiddenFilters?: string[];
    showMaintenancePlanFilter?: boolean;
    /** Exibe o filtro de texto "Documento" (orders.requested_services_doc). */
    showDocumentFilter?: boolean;
    /** Contrato obrigatório: marcar todos mantém todos os ids em `contractId` (não vira `[]`). */
    requireContract?: boolean;
    /** Contrato de valor único: um por vez, sem "limpar"; `contractId` segue como array de 1 id. */
    singleContract?: boolean;
}

export const FilterBarResponsive = forwardRef<FilterBarResponsiveHandle, FilterBarResponsiveProps>(({
    advancedFilters,
    setAdvancedFilters,
    filterSelectOptions,
    handleSystemChange,
    onClearSystem,
    handleParentUnitTypeChange,
    handleOrderTypeChange,
    handleSectorChange,
    unitSubTypes,
    assetTagSubOptions,
    orderSubTypes,
    onApply,
    onActiveFiltersChange,
    children,
    hiddenFilters = [],
    showMaintenancePlanFilter = false,
    showDocumentFilter = false,
    requireContract = false,
    singleContract = false,
}, ref) => {
    const isDesktop = useMediaQuery('(min-width: 768px)');
    const filtersScroll = useDraggableScroll();
    const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

    // EQ.RESPONSAVEL: equipes agrupadas pelas empresas dos contratos selecionados.
    const flatTeamOptions = useMemo(
        () => (filterSelectOptions.teams || []).map((opt: any) => ({ value: String(opt.id), label: opt.name || opt.description, parentId: opt.parentId })),
        [filterSelectOptions.teams]
    );
    const responsibleTeams = useContractTeamOptions(filterSelectOptions.contracts, advancedFilters.contractId, flatTeamOptions);
    const responsibleTeamOptions = responsibleTeams.options;

    // Trocou os contratos: sai da seleção a equipe que não é dos contratos novos.
    useEffect(() => {
        if (!responsibleTeams.grouped) return;
        const current: unknown = advancedFilters.responsibleTeamId;
        if (!Array.isArray(current) || current.length === 0) return;
        const valid = new Set(responsibleTeams.options.map(o => o.value));
        const kept = current.filter(id => valid.has(String(id)));
        if (kept.length !== current.length) {
            setAdvancedFilters((prev: any) => ({ ...prev, responsibleTeamId: kept }));
        }
    }, [responsibleTeams, advancedFilters.responsibleTeamId, setAdvancedFilters]);

    const [selectionModal, setSelectionModal] = useState<{
        isOpen: boolean;
        filterKey: string;
        label: string;
        options: FilterOption[];
        currentValue: string[];
    }>({
        isOpen: false,
        filterKey: '',
        label: '',
        options: [],
        currentValue: []
    });

    const openSelectionModal = useCallback((key: string, label: string, options: FilterOption[]) => {
        const value = advancedFilters[key];
        const currentValue = Array.isArray(value)
            ? (value as any[]).map(String)
            : (value !== undefined && value !== null ? [String(value)] : []);

        setSelectionModal({ isOpen: true, filterKey: key, label, options, currentValue });
    }, [advancedFilters]);

    const handleModalConfirm = useCallback((value: string[]) => {
        const key = selectionModal.filterKey;
        if (key === 'systemParentId') {
            handleSystemChange(value);
        } else if (key === 'unitTypeParentId') {
            handleParentUnitTypeChange(value);
        } else if (key === 'orderTypeId') {
            handleOrderTypeChange(value);
        } else if (key === 'assetTagId') {
            handleSectorChange(value);
        } else {
            setAdvancedFilters((prev: any) => ({ ...prev, [key]: value }));
        }
        setSelectionModal(prev => ({ ...prev, isOpen: false }));
    }, [selectionModal.filterKey, setAdvancedFilters, handleSystemChange, handleParentUnitTypeChange, handleOrderTypeChange, handleSectorChange]);

    const [documentModal, setDocumentModal] = useState<{ isOpen: boolean; draft: string }>({ isOpen: false, draft: '' });
    const openDocumentModal = useCallback(() => {
        setDocumentModal({ isOpen: true, draft: advancedFilters.requestedServicesDoc || '' });
    }, [advancedFilters.requestedServicesDoc]);
    const confirmDocumentModal = useCallback(() => {
        const value = documentModal.draft.trim();
        setAdvancedFilters((prev: any) => ({ ...prev, requestedServicesDoc: value }));
        setDocumentModal(prev => ({ ...prev, isOpen: false }));
    }, [documentModal.draft, setAdvancedFilters]);

    const documentModalElement = showDocumentFilter ? (
        <Modal isOpen={documentModal.isOpen} onClose={() => setDocumentModal(prev => ({ ...prev, isOpen: false }))} title="Filtrar por Documento" maxWidth="md" compact>
            <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); confirmDocumentModal(); }}>
                <Input
                    label="Documento"
                    autoFocus
                    value={documentModal.draft}
                    onChange={(e) => { const value = e.target.value; setDocumentModal(prev => ({ ...prev, draft: value })); }}
                    placeholder="Ex.: número do processo"
                    maxLength={120}
                />
                <div className="flex gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <button type="button" onClick={() => setDocumentModal(prev => ({ ...prev, draft: '' }))} className="flex-1 py-3 rounded-xl font-bold text-sm uppercase text-slate-500 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all active:scale-95">Limpar</button>
                    <button type="submit" className="flex-1 py-3 bg-primary text-white rounded-xl font-bold text-sm uppercase hover:brightness-110 transition-all active:scale-95">Confirmar</button>
                </div>
            </form>
        </Modal>
    ) : null;

    const totalActiveFilters = useMemo(() => {
        const keys = [
            'systemParentId', 'systemId', 'unitTypeParentId', 'unitTypeId',
            'unitId', 'assetTagId', 'assetTagSubId', 'orderObjectId',
            'orderTypeId', 'orderTypeSubId', 'contractId', 'orderPlanId', 'orderTeamId',
            'causeReasonId', 'responsibleTeamId',
            ...(showMaintenancePlanFilter ? ['maintenancePlanId'] : []),
            ...(showDocumentFilter ? ['requestedServicesDoc'] : [])
        ];
        return keys.reduce((count, key) => {
            if (hiddenFilters.includes(key)) return count;
            const val = advancedFilters[key];
            if (Array.isArray(val)) return count + val.length;
            if (val) return count + 1;
            return count;
        }, 0);
    }, [advancedFilters, hiddenFilters, showMaintenancePlanFilter, showDocumentFilter]);

    const openMobileFilter = useCallback((key: string, label: string, options: FilterOption[]) => {
        openSelectionModal(key, label, options);
    }, [openSelectionModal]);

    const onActiveFiltersChangeRef = useRef(onActiveFiltersChange);
    onActiveFiltersChangeRef.current = onActiveFiltersChange;

    useImperativeHandle(ref, () => ({
        openMobileFilters: () => setIsMobileFiltersOpen(true),
        totalActiveFilters,
    }), [totalActiveFilters]);

    React.useEffect(() => {
        onActiveFiltersChangeRef.current?.(totalActiveFilters);
    }, [totalActiveFilters]);

    // ── DESKTOP: horizontal scrollable bar ──
    if (isDesktop) {
        return (
            <div
                className="flex items-center gap-2 overflow-x-auto no-scrollbar flex-1 min-w-0 cursor-grab active:cursor-grabbing touch-auto px-1"
                ref={filtersScroll.ref}
                onMouseDown={filtersScroll.onMouseDown}
                onTouchStart={filtersScroll.onTouchStart}
                onClickCapture={filtersScroll.onClickCapture}
            >
                <FilterSelect label="SISTEMA" value={advancedFilters.systemParentId || []} onClick={() => openSelectionModal('systemParentId', 'SISTEMA', filterSelectOptions.systems.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.systems.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => onClearSystem ? onClearSystem() : handleSystemChange([])} hidden={hiddenFilters.includes('systemParentId')} />
                <FilterSelect label="SUB-SISTEMA" value={advancedFilters.systemId || []} onClick={() => openSelectionModal('systemId', 'SUB-SISTEMA', filterSelectOptions.subSystems.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.subSystems.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, systemId: [] }))} hidden={hiddenFilters.includes('systemId') || !advancedFilters.systemParentId || (Array.isArray(advancedFilters.systemParentId) && advancedFilters.systemParentId.length === 0)} />
                <FilterSelect label="TIPO UNIDADE" value={advancedFilters.unitTypeParentId || []} onClick={() => openSelectionModal('unitTypeParentId', 'TIPO UNIDADE', filterSelectOptions.unitTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.unitTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleParentUnitTypeChange([])} hidden={hiddenFilters.includes('unitTypeParentId')} />
                <FilterSelect label="SUB-TIPO UNIDADE" value={advancedFilters.unitTypeId || []} onClick={() => openSelectionModal('unitTypeId', 'SUB-TIPO UNIDADE', unitSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => unitSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, unitTypeId: [] }))} hidden={hiddenFilters.includes('unitTypeId') || !advancedFilters.unitTypeParentId || (Array.isArray(advancedFilters.unitTypeParentId) && advancedFilters.unitTypeParentId.length === 0)} />
                <FilterSelect label="UNIDADES" value={advancedFilters.unitId || []} onClick={() => openSelectionModal('unitId', 'UNIDADES', filterSelectOptions.units.map((opt: any) => ({ value: String(opt.id), label: opt.description_full || opt.description })))} options={() => filterSelectOptions.units.map((opt: any) => ({ value: String(opt.id), label: opt.description_full || opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, unitId: [] }))} />
                <FilterSelect label="SETORES" value={advancedFilters.assetTagId || []} onClick={() => openSelectionModal('assetTagId', 'SETORES', filterSelectOptions.sectors.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.sectors.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleSectorChange([])} />
                <FilterSelect label="POSIÇÕES" value={advancedFilters.assetTagSubId || []} onClick={() => openSelectionModal('assetTagSubId', 'POSIÇÕES', assetTagSubOptions.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => assetTagSubOptions.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, assetTagSubId: [] }))} hidden={!advancedFilters.assetTagId || (Array.isArray(advancedFilters.assetTagId) && advancedFilters.assetTagId.length === 0)} />
                <FilterSelect label="FINALIDADE" value={advancedFilters.orderObjectId || []} onClick={() => openSelectionModal('orderObjectId', 'FINALIDADE', filterSelectOptions.orderObjects.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.orderObjects.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderObjectId: [] }))} hidden={hiddenFilters.includes('orderObjectId')} />
                <FilterSelect label="TIPO OS" value={advancedFilters.orderTypeId || []} onClick={() => openSelectionModal('orderTypeId', 'TIPO OS', filterSelectOptions.orderTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.orderTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleOrderTypeChange([])} />
                <FilterSelect label="SUB-TIPO OS" value={advancedFilters.orderTypeSubId || []} onClick={() => openSelectionModal('orderTypeSubId', 'SUB-TIPO OS', orderSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => orderSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderTypeSubId: [] }))} hidden={!advancedFilters.orderTypeId || (Array.isArray(advancedFilters.orderTypeId) && advancedFilters.orderTypeId.length === 0)} />
                <FilterSelect label="CONTRATO" value={advancedFilters.contractId || []} onClick={() => openSelectionModal('contractId', 'CONTRATO', contractFilterOptions(filterSelectOptions.contracts))} options={() => contractFilterOptions(filterSelectOptions.contracts)} onClear={singleContract ? undefined : () => setAdvancedFilters((prev: any) => ({ ...prev, contractId: [] }))} hidden={hiddenFilters.includes('contractId')} />
                <FilterSelect label="CAUSA" value={advancedFilters.causeReasonId || []} onClick={() => openSelectionModal('causeReasonId', 'CAUSA', filterSelectOptions.causeReasons.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.causeReasons.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, causeReasonId: [] }))} hidden={hiddenFilters.includes('causeReasonId')} />
                <FilterSelect label="PLANO" value={advancedFilters.orderPlanId || []} onClick={() => openSelectionModal('orderPlanId', 'PLANO', filterSelectOptions.plans.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.plans.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderPlanId: [] }))} hidden={hiddenFilters.includes('orderPlanId')} />
                {showMaintenancePlanFilter && <FilterSelect label="PMP" value={advancedFilters.maintenancePlanId || []} onClick={() => openSelectionModal('maintenancePlanId', 'PMP', filterSelectOptions.maintenancePlans.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.maintenancePlans.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, maintenancePlanId: [] }))} />}
                <TreeFilterSelect label="EQ.SOLICITANTE" value={advancedFilters.orderTeamId || []} options={filterSelectOptions.teams.map((opt: any) => ({ value: String(opt.id), label: opt.name || opt.description, parentId: opt.parentId }))} onChange={(vals) => setAdvancedFilters((prev: any) => ({ ...prev, orderTeamId: vals }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderTeamId: [] }))} hidden={hiddenFilters.includes('orderTeamId')} />
                <TreeFilterSelect label="EQ.RESPONSAVEL" value={advancedFilters.responsibleTeamId || []} options={responsibleTeamOptions} onChange={(vals) => setAdvancedFilters((prev: any) => ({ ...prev, responsibleTeamId: vals }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, responsibleTeamId: [] }))} disabled={responsibleTeams.loading} hidden={hiddenFilters.includes('responsibleTeamId')} />

                {showDocumentFilter && <FilterSelect label="DOCUMENTO" value={advancedFilters.requestedServicesDoc || ''} onClick={openDocumentModal} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, requestedServicesDoc: '' }))} />}

                {children}

                {documentModalElement}
                <Modal isOpen={selectionModal.isOpen} onClose={() => setSelectionModal(prev => ({ ...prev, isOpen: false }))} title={`Filtrar por ${selectionModal.label}`} maxWidth="md" compact>
                    <FilterSelectionContent label={selectionModal.label} options={selectionModal.options} initialValue={selectionModal.currentValue} onConfirm={handleModalConfirm} keepFullSelection={requireContract && selectionModal.filterKey === 'contractId'} single={singleContract && selectionModal.filterKey === 'contractId'} />
                </Modal>
            </div>
        );
    }

    // ── MOBILE: no inline trigger — trigger lives in the Header via ref ──
    return (
        <>
            <Modal
                isOpen={isMobileFiltersOpen}
                onClose={() => setIsMobileFiltersOpen(false)}
                title="FILTROS"
                maxWidth="md"
                fullScreenMobile
                draggable
            >
                <div className="flex flex-col gap-3">
                    <FilterSelect variant="vertical" label="SISTEMA" value={advancedFilters.systemParentId || []} onClick={() => openMobileFilter('systemParentId', 'SISTEMA', filterSelectOptions.systems.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.systems.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => onClearSystem ? onClearSystem() : handleSystemChange([])} hidden={hiddenFilters.includes('systemParentId')} />
                    <FilterSelect variant="vertical" label="SUB-SISTEMA" value={advancedFilters.systemId || []} onClick={() => openMobileFilter('systemId', 'SUB-SISTEMA', filterSelectOptions.subSystems.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.subSystems.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, systemId: [] }))} hidden={hiddenFilters.includes('systemId') || !advancedFilters.systemParentId || (Array.isArray(advancedFilters.systemParentId) && advancedFilters.systemParentId.length === 0)} />
                    <FilterSelect variant="vertical" label="TIPO UNIDADE" value={advancedFilters.unitTypeParentId || []} onClick={() => openMobileFilter('unitTypeParentId', 'TIPO UNIDADE', filterSelectOptions.unitTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.unitTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleParentUnitTypeChange([])} hidden={hiddenFilters.includes('unitTypeParentId')} />
                    <FilterSelect variant="vertical" label="SUB-TIPO UNIDADE" value={advancedFilters.unitTypeId || []} onClick={() => openMobileFilter('unitTypeId', 'SUB-TIPO UNIDADE', unitSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => unitSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, unitTypeId: [] }))} hidden={hiddenFilters.includes('unitTypeId') || !advancedFilters.unitTypeParentId || (Array.isArray(advancedFilters.unitTypeParentId) && advancedFilters.unitTypeParentId.length === 0)} />
                    <FilterSelect variant="vertical" label="UNIDADES" value={advancedFilters.unitId || []} onClick={() => openMobileFilter('unitId', 'UNIDADES', filterSelectOptions.units.map((opt: any) => ({ value: String(opt.id), label: opt.description_full || opt.description })))} options={() => filterSelectOptions.units.map((opt: any) => ({ value: String(opt.id), label: opt.description_full || opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, unitId: [] }))} />
                    <FilterSelect variant="vertical" label="SETORES" value={advancedFilters.assetTagId || []} onClick={() => openMobileFilter('assetTagId', 'SETORES', filterSelectOptions.sectors.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.sectors.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleSectorChange([])} />
                    <FilterSelect variant="vertical" label="POSIÇÕES" value={advancedFilters.assetTagSubId || []} onClick={() => openMobileFilter('assetTagSubId', 'POSIÇÕES', assetTagSubOptions.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => assetTagSubOptions.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, assetTagSubId: [] }))} hidden={!advancedFilters.assetTagId || (Array.isArray(advancedFilters.assetTagId) && advancedFilters.assetTagId.length === 0)} />
                    <FilterSelect variant="vertical" label="FINALIDADE" value={advancedFilters.orderObjectId || []} onClick={() => openMobileFilter('orderObjectId', 'FINALIDADE', filterSelectOptions.orderObjects.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.orderObjects.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderObjectId: [] }))} hidden={hiddenFilters.includes('orderObjectId')} />
                    <FilterSelect variant="vertical" label="TIPO OS" value={advancedFilters.orderTypeId || []} onClick={() => openMobileFilter('orderTypeId', 'TIPO OS', filterSelectOptions.orderTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.orderTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleOrderTypeChange([])} />
                    <FilterSelect variant="vertical" label="SUB-TIPO OS" value={advancedFilters.orderTypeSubId || []} onClick={() => openMobileFilter('orderTypeSubId', 'SUB-TIPO OS', orderSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => orderSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderTypeSubId: [] }))} hidden={!advancedFilters.orderTypeId || (Array.isArray(advancedFilters.orderTypeId) && advancedFilters.orderTypeId.length === 0)} />
                    <FilterSelect variant="vertical" label="CONTRATO" value={advancedFilters.contractId || []} onClick={() => openMobileFilter('contractId', 'CONTRATO', contractFilterOptions(filterSelectOptions.contracts))} options={() => contractFilterOptions(filterSelectOptions.contracts)} onClear={singleContract ? undefined : () => setAdvancedFilters((prev: any) => ({ ...prev, contractId: [] }))} hidden={hiddenFilters.includes('contractId')} />
                    <FilterSelect variant="vertical" label="CAUSA" value={advancedFilters.causeReasonId || []} onClick={() => openMobileFilter('causeReasonId', 'CAUSA', filterSelectOptions.causeReasons.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.causeReasons.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, causeReasonId: [] }))} hidden={hiddenFilters.includes('causeReasonId')} />
                    <FilterSelect variant="vertical" label="PLANO" value={advancedFilters.orderPlanId || []} onClick={() => openMobileFilter('orderPlanId', 'PLANO', filterSelectOptions.plans.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.plans.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderPlanId: [] }))} hidden={hiddenFilters.includes('orderPlanId')} />
                    {showMaintenancePlanFilter && <FilterSelect variant="vertical" label="PMP" value={advancedFilters.maintenancePlanId || []} onClick={() => openMobileFilter('maintenancePlanId', 'PMP', filterSelectOptions.maintenancePlans.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.maintenancePlans.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, maintenancePlanId: [] }))} />}
                <TreeFilterSelect label="EQ.SOLICITANTE" value={advancedFilters.orderTeamId || []} options={filterSelectOptions.teams.map((opt: any) => ({ value: String(opt.id), label: opt.name || opt.description, parentId: opt.parentId }))} onChange={(vals) => setAdvancedFilters((prev: any) => ({ ...prev, orderTeamId: vals }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, orderTeamId: [] }))} hidden={hiddenFilters.includes('orderTeamId')} />
                <TreeFilterSelect label="EQ.RESPONSAVEL" value={advancedFilters.responsibleTeamId || []} options={responsibleTeamOptions} onChange={(vals) => setAdvancedFilters((prev: any) => ({ ...prev, responsibleTeamId: vals }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, responsibleTeamId: [] }))} disabled={responsibleTeams.loading} hidden={hiddenFilters.includes('responsibleTeamId')} />

                    {showDocumentFilter && <FilterSelect variant="vertical" label="DOCUMENTO" value={advancedFilters.requestedServicesDoc || ''} onClick={openDocumentModal} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, requestedServicesDoc: '' }))} />}

                    {onApply && (
                        <button
                            onClick={() => { onApply(); setIsMobileFiltersOpen(false); }}
                            className="w-full py-3.5 bg-primary text-white rounded-xl font-bold text-sm uppercase tracking-wide hover:bg-primary-dark active:scale-95 transition-all shadow-lg shadow-primary/20 mt-2"
                        >
                            Aplicar Filtros
                        </button>
                    )}
                </div>

                {children}
            </Modal>

            {documentModalElement}
            <Modal isOpen={selectionModal.isOpen} onClose={() => setSelectionModal(prev => ({ ...prev, isOpen: false }))} title={`Filtrar por ${selectionModal.label}`} maxWidth="md" compact>
                <FilterSelectionContent label={selectionModal.label} options={selectionModal.options} initialValue={selectionModal.currentValue} onConfirm={handleModalConfirm} keepFullSelection={requireContract && selectionModal.filterKey === 'contractId'} single={singleContract && selectionModal.filterKey === 'contractId'} />
            </Modal>
        </>
    );
});
