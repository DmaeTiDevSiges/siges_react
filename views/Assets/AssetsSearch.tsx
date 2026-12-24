import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { FilterSelectAll } from '../../components/ui/FilterSelectAll';
import { Asset, User } from '../../types';
import { dataService } from '../../services/dataService';
import { SearchInput } from '../../components/ui/SearchInput';
import { LoadMore } from '../../components/ui/LoadMore';
import { toast } from 'sonner';
import { usePermissions } from '../../contexts/PermissionsContext';
import { scanBarcode, IS_NATIVE } from '../../utils/scanner';
import { IconButton } from '../../components/ui/IconButton';
import { BarcodeScannerModal } from '../../components/ui/BarcodeScannerModal';
import { AssetCard } from '../../components/assets/AssetCard';
import { Loading } from '../../components/ui/Loading';
import { FilterSelect } from '../../components/ui/FilterSelect';
import { Modal } from '../../components/ui/Modal';
import { getFilterSelectionValue } from '../../components/ui/FilterSelectionContent';
import { AssetsSearchPDFButton } from '../../components/reports/AssetsSearchPDFButton';
import { AssetsSearchExcelButton } from '../../components/reports/AssetsSearchExcelButton';
import { pruneSystemFilterOutsideOptions } from '../../utils/clientScope';
import { CompactFilterBar } from '../../components/filters/CompactFilterBar';
import { INLINE_SEARCH_INPUT, InlineSearchButton } from '../../components/filters/InlineSearchButton';
import type { FilterValues } from '../../components/filters/filterFields';
import { useUiVersion } from '../../contexts/UiVersionContext';

/** Filtros da barra compacta que não existem na busca de ativos. */
const ASSETS_HIDDEN_FILTERS = [
    'contractId', 'responsibleTeamId', 'orderTeamId',
    'orderTypeId', 'orderTypeSubId', 'orderObjectId', 'causeReasonId', 'orderPlanId',
];

const SAME_KEYS = ['systemParentId', 'systemId', 'unitTypeParentId', 'unitTypeId', 'unitId', 'typeId', 'statusId'];

/** A barra compacta chama setor e posição de `assetTagId`/`assetTagSubId`; aqui são `tagId`/`tagSubId`. */
const toBarFilters = (filters: any): FilterValues => ({
    ...Object.fromEntries(SAME_KEYS.map(key => [key, filters[key]])),
    assetTagId: filters.tagId,
    assetTagSubId: filters.tagSubId,
});

const fromBarFilters = (values: any) => ({
    ...Object.fromEntries(SAME_KEYS.map(key => [key, values[key] ?? []])),
    tagId: values.assetTagId ?? [],
    tagSubId: values.assetTagSubId ?? [],
});

const noop = () => {};

interface AssetsSearchProps {
    currentUser?: User;
    onSelectAsset?: (asset: Asset) => void;
    onAdd?: () => void;
}

export const AssetsSearch: React.FC<AssetsSearchProps> = ({ currentUser, onSelectAsset, onAdd }) => {
    const { canCreate, canSearch, permissions, loading: permissionsLoading } = usePermissions();
    const hasSearchPermission = canSearch('assets');
    const { isV2 } = useUiVersion();

    const [search, setSearch] = useState(() => localStorage.getItem('assets_search') || '');
    const [activeSearch, setActiveSearch] = useState(search);
    // activeFilters: snapshot dos filtros aplicados ao clicar em Buscar
    const [activeFilters, setActiveFilters] = useState<any>(() => {
        try {
            const saved = localStorage.getItem('assets_filters');
            return saved ? JSON.parse(saved) : {
                systemParentId: [], systemId: [], unitTypeParentId: [], unitTypeId: [],
                unitId: [], tagId: [], tagSubId: [], typeId: [], statusId: []
            };
        } catch {
            return { systemParentId: [], systemId: [], unitTypeParentId: [], unitTypeId: [],
                unitId: [], tagId: [], tagSubId: [], typeId: [], statusId: [] };
        }
    });
    const [hasSearched, setHasSearched] = useState(false);
    const [inputError, setInputError] = useState<string | null>(null);

    /**
     * Verifica se há algum filtro avançado diferente de statusId preenchido.
     * Se sim, o input de texto não é obrigatório.
     */
    const hasNonStatusFilter = (filters: any): boolean => {
        const nonStatusKeys = ['systemParentId', 'systemId', 'unitTypeParentId', 'unitTypeId', 'unitId', 'tagId', 'tagSubId', 'typeId'];
        return nonStatusKeys.some(key => Array.isArray(filters[key]) ? filters[key].length > 0 : !!filters[key]);
    };

    const handleSearch = () => {
        // Validação: input obrigatório se somente statusId estiver preenchido
        if (!search.trim() && !hasNonStatusFilter(advancedFilters)) {
            setInputError('Informe um termo de busca ou selecione um filtro além de Situação.');
            return;
        }
        setInputError(null);
        setActiveSearch(search);
        setActiveFilters({ ...advancedFilters });
        setHasSearched(true);
    };

    /**
     * Estilo Novo: aplicar o painel ou mexer numa etiqueta já busca. Sem termo e sem
     * filtro além de Situação, vale a escolha, mas a lista volta ao início.
     */
    const applyCompactFilters = () => {
        if (search.trim() || hasNonStatusFilter(advancedFilters)) {
            handleSearch();
            return;
        }
        setInputError('Informe um termo de busca ou selecione um filtro além de Situação.');
        setActiveSearch(search);
        setActiveFilters({ ...advancedFilters });
        setHasSearched(false);
        setAssets([]);
        setLoading(false);
        setError(null);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            handleSearch();
        }
    };
    const [assets, setAssets] = useState<Asset[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [visibleCount, setVisibleCount] = useState(20);
    const PAGE_SIZE = 20;
    const [followedAssetIds, setFollowedAssetIds] = useState<Set<string>>(new Set());
    const [isScannerOpen, setIsScannerOpen] = useState(false);

    const handleScanResult = async (result: string) => {
        setSearch(result);
        setInputError(null);
        localStorage.setItem('assets_search', result);

        // Dispara busca automática após scan (sem necessidade de clicar em Buscar)
        setActiveSearch(result);
        setActiveFilters({ ...advancedFilters });
        setHasSearched(true);

        try {
            // Try to find exact match immediately
            const exactAssets = await dataService.getAssets('all', result);
            const exactMatch = exactAssets.find(a =>
                a.code?.toLowerCase() === result.toLowerCase() ||
                a.id === result
            );
            if (exactMatch && onSelectAsset) {
                onSelectAsset(exactMatch);
            }
        } catch (err: any) {
            console.error('Error finding asset after scan:', err);
        }
    };

    // DEBUG: Verificar estado das permissões

    useEffect(() => {
        const fetchFollowed = async () => {
            try {
                const ids = await dataService.getFollowedAssetIds();
                setFollowedAssetIds(new Set(ids));
            } catch (err) {
                console.error('Error fetching followed assets:', err);
            }
        };
        if (hasSearchPermission) fetchFollowed();
    }, [hasSearchPermission]);

    const toggleFavorite = async (assetId: string) => {
        const isCurrentlyFavorite = followedAssetIds.has(assetId);

        // Optimistic update
        setFollowedAssetIds(prev => {
            const newSet = new Set(prev);
            if (isCurrentlyFavorite) newSet.delete(assetId);
            else newSet.add(assetId);
            return newSet;
        });

        try {
            const isNowFollowing = await dataService.toggleAssetFollow(assetId);
            // Verify if the result matches our optimistic state, update if different
            if (isNowFollowing !== !isCurrentlyFavorite) {
                setFollowedAssetIds(prev => {
                    const newSet = new Set(prev);
                    if (isNowFollowing) newSet.add(assetId);
                    else newSet.delete(assetId);
                    return newSet;
                });
            }
            toast.success(isNowFollowing ? 'Ativo adicionado aos favoritos' : 'Ativo removido dos favoritos');
        } catch (err) {
            console.error('Error toggling favorite:', err);
            // Rollback on error
            setFollowedAssetIds(prev => {
                const newSet = new Set(prev);
                if (isCurrentlyFavorite) newSet.add(assetId);
                else newSet.delete(assetId);
                return newSet;
            });
            toast.error('Erro ao atualizar favorito');
        }
    };

    const [advancedFilters, setAdvancedFilters] = useState<any>(() => {
        try {
            const saved = localStorage.getItem('assets_filters');
            return saved ? JSON.parse(saved) : {
                systemParentId: [],
                systemId: [],
                unitTypeParentId: [],
                unitTypeId: [],
                unitId: [],
                tagId: [],
                tagSubId: [],
                typeId: [],
                statusId: []
            };
        } catch {
            return {
                systemParentId: [],
                systemId: [],
                unitTypeParentId: [],
                unitTypeId: [],
                unitId: [],
                tagId: [],
                tagSubId: [],
                typeId: [],
                statusId: []
            };
        }
    });

    const [filterSelectOptions, setFilterSelectOptions] = useState<any>({
        systems: [],
        subSystems: [],
        unitTypes: [],
        unitSubTypes: [],
        units: [],
        tags: [],
        tagSubs: [],
        assetTypes: [],
        statuses: []
    });

    const [selectionModal, setSelectionModal] = useState<{
        isOpen: boolean;
        field: string;
        label: string;
        options: { value: string; label: string }[];
        currentValue: string[];
    }>({
        isOpen: false,
        field: '',
        label: '',
        options: [],
        currentValue: []
    });

    const initializedDefaults = useRef(false);

    useEffect(() => {
        if (!hasSearchPermission) return;
        
        const fetchFilters = async () => {
            try {
                const [systems, unitTypes, unitSubTypes, units, tags, tagSubs, assetTypes, statuses] = await Promise.all([
                    dataService.getSystemsParent(),
                    dataService.getUnitTypesParent(),
                    dataService.getUnitTypes(),
                    dataService.getUnits('active'),
                    dataService.getAssetsTags(),
                    dataService.getAssetTagSubs(undefined, 'active'),
                    dataService.getAssetTypes('all'),
                    dataService.getAssetStatuses()
                ]);

                // subSystems fica de fora: quem carrega é o efeito do Sistema, que pode já ter terminado.
                setFilterSelectOptions((prev: any) => ({
                    ...prev,
                    systems,
                    unitTypes,
                    unitSubTypes,
                    units,
                    tags,
                    tagSubs,
                    assetTypes,
                    statuses
                }));

                const visibleSystemIds = systems.map((system: any) => String(system.id));
                setAdvancedFilters((prev: any) => pruneSystemFilterOutsideOptions(prev, visibleSystemIds));
                setActiveFilters((prev: any) => pruneSystemFilterOutsideOptions(prev, visibleSystemIds));

                if (!initializedDefaults.current) {
                     // Only set default status if not already set from localStorage
                     const hasStoredStatusId = advancedFilters.statusId && Array.isArray(advancedFilters.statusId) && advancedFilters.statusId.length > 0;
                     
                     if (!hasStoredStatusId) {
                         const allStatusIds = statuses.map((s: any) => String(s.id));
                         setAdvancedFilters((prev: any) => ({ ...prev, statusId: allStatusIds }));
                     }
                     initializedDefaults.current = true;
                }
            } catch (err) {
                console.error("Error loading filters", err);
            }
        };

        fetchFilters();
    }, [hasSearchPermission]);

    useEffect(() => {
        if (!hasSearchPermission) return;

        const selectedParentIds = Array.isArray(advancedFilters.systemParentId)
            ? advancedFilters.systemParentId.map(String)
            : advancedFilters.systemParentId
                ? [String(advancedFilters.systemParentId)]
                : [];

        if (selectedParentIds.length === 0) {
            setFilterSelectOptions((prev: any) => ({ ...prev, subSystems: [] }));
            setAdvancedFilters((prev: any) => prev.systemId?.length
                ? { ...prev, systemId: [] }
                : prev);
            return;
        }

        let active = true;
        Promise.all(selectedParentIds.map(id => dataService.getSystems(id)))
            .then(results => {
                if (!active) return;
                const subSystems = results.flat();
                const availableSubSystemIds = new Set(subSystems.map((system: any) => String(system.id)));
                setFilterSelectOptions((prev: any) => ({ ...prev, subSystems }));
                setAdvancedFilters((prev: any) => {
                    const selected = Array.isArray(prev.systemId)
                        ? prev.systemId
                        : prev.systemId ? [prev.systemId] : [];
                    const validSystemIds = selected.filter((id: string | number) =>
                        availableSubSystemIds.has(String(id))
                    );
                    return validSystemIds.length === selected.length
                        ? prev
                        : { ...prev, systemId: validSystemIds };
                });
            })
            .catch(error => {
                console.error('Error loading sub-systems for asset search:', error);
            });

        return () => { active = false; };
    }, [hasSearchPermission, advancedFilters.systemParentId]);

    // Persist filters to localStorage
    useEffect(() => {
        localStorage.setItem('assets_filters', JSON.stringify(advancedFilters));
    }, [advancedFilters]);

    const openSelectionModal = (field: string, label: string, options: { value: string; label: string }[]) => {
        setSelectionModal({
            isOpen: true,
            field,
            label,
            options,
            currentValue: getFilterSelectionValue(
                options,
                Array.isArray(advancedFilters[field])
                    ? advancedFilters[field].map(String)
                    : advancedFilters[field] != null && advancedFilters[field] !== ''
                        ? [String(advancedFilters[field])]
                        : []
            )
        });
    };

    const handleModalConfirm = (value: string[]) => {
        setAdvancedFilters((prev: any) => ({ ...prev, [selectionModal.field]: value }));
        setSelectionModal(prev => ({ ...prev, isOpen: false }));
    };

    const handleSystemChange = (value: string[]) => {
        setAdvancedFilters((prev: any) => ({
            ...prev,
            systemParentId: value,
            systemId: [] // clear child when parent changes
        }));
    };

    const handleParentUnitTypeChange = (value: string[]) => {
        setAdvancedFilters((prev: any) => ({
            ...prev,
            unitTypeParentId: value,
            unitTypeId: [] // clear child when parent changes
        }));
    };

    const handleTagChange = (value: string[]) => {
        setAdvancedFilters((prev: any) => ({
            ...prev,
            tagId: value,
            tagSubId: [] // clear position when sector changes
        }));
    };

    useEffect(() => {
        if (!hasSearchPermission) return;
        const loadSubTags = async () => {
            try {
                if (advancedFilters.tagId && Array.isArray(advancedFilters.tagId) && advancedFilters.tagId.length > 0) {
                    const results = await Promise.all(
                        advancedFilters.tagId.map((tagId: string) => dataService.getAssetTagSubs(tagId, 'active'))
                    );
                    setFilterSelectOptions((prev: any) => ({
                        ...prev,
                        tagSubs: results.flat()
                    }));
                } else {
                    const tagSubs = await dataService.getAssetTagSubs(undefined, 'active');
                    setFilterSelectOptions((prev: any) => ({
                        ...prev,
                        tagSubs
                    }));
                }
            } catch (err) {
                console.error('Error loading active tag subs:', err);
            }
        };

        loadSubTags();
    }, [advancedFilters.tagId, hasSearchPermission]);

    useEffect(() => {
        if (!hasSearchPermission) return;
        // Só executa a busca se o usuário clicou em "Buscar"
        if (!hasSearched) return;

        setVisibleCount(PAGE_SIZE);
        let active = true;

        const fetchData = async () => {
            const hasAdvancedFilters = Object.values(activeFilters).some((v: any) => Array.isArray(v) ? v.length > 0 : !!v);

            if (!activeSearch.trim() && !hasAdvancedFilters) {
                setAssets([]);
                setLoading(false);
                setError(null);
                return;
            }

            try {
                setLoading(true);
                setError(null);
                const data = await dataService.getFilteredAssets({
                    search: activeSearch,
                    ...activeFilters
                });
                if (active) setAssets(data);
            } catch (err: any) {
                console.error('AssetsSearch: ERRO no fetchData:', err);
                if (active) setError(err.message || 'Erro inesperado ao carregar ativos.');
            } finally {
                if (active) setLoading(false);
            }
        };

        fetchData();
        return () => { active = false; };
    }, [activeSearch, activeFilters, hasSearched, hasSearchPermission]);

    // Use server-side filtered assets directly
    const filteredAssets = assets;

    const barOptions = { ...filterSelectOptions, sectors: filterSelectOptions.tags, assetStatuses: filterSelectOptions.statuses };

    const visibleAssets = filteredAssets.slice(0, visibleCount);
    const hasMore = visibleCount < filteredAssets.length;

    if (!hasSearchPermission) {
        return (
            <div className="flex flex-col h-full bg-background-light dark:bg-background-dark items-center justify-center p-6 text-center">
                <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-slate-400 text-[40px]">lock</span>
                </div>
                <h3 className="text-slate-900 dark:text-white font-bold mb-2">Acesso Negado</h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm">
                    Você não tem permissão para realizar buscas neste módulo.
                </p>
            </div>
        );
    }

    const searchField = (
        <>
            <div className="flex-1 min-w-0">
                <SearchInput
                    className={isV2 ? INLINE_SEARCH_INPUT : ''}
                    placeholder="Código, descrição, marca, modelo, serial"
                    value={search}
                    onChange={(e) => {
                        const val = e.target.value;
                        setSearch(val);
                        setInputError(null);
                        localStorage.setItem('assets_search', val);
                    }}
                    onKeyDown={handleKeyDown}
                    onClear={() => {
                        setSearch('');
                        setInputError(null);
                        localStorage.setItem('assets_search', '');
                        // Não dispara busca automática ao limpar
                    }}
                    rightAction={
                        <IconButton ariaLabel="Ler código de barras"
                            icon="barcode_scanner"
                            size="sm"
                            variant="ghost"
                            className="text-primary"
                            onClick={async () => {
                                if (IS_NATIVE) {
                                    try {
                                        const result = await scanBarcode();
                                        if (result) handleScanResult(result);
                                    } catch (err: any) {
                                        toast.error(err.message || 'Erro ao escanear');
                                    }
                                } else {
                                    setIsScannerOpen(true);
                                }
                            }}
                        />
                    }
                />
            </div>
            {isV2 ? <InlineSearchButton onClick={handleSearch} /> : (
                <button
                    onClick={handleSearch}
                    className="px-4 bg-primary text-white rounded-[12px] font-bold active:scale-95 transition-all shadow-sm flex items-center justify-center hover:bg-primary-dark"
                >
                    Buscar
                </button>
            )}
        </>
    );

    const validationMessage = inputError && (
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-medium animate-in fade-in slide-in-from-top-1 duration-200">
            <span className="material-symbols-outlined text-[16px]">warning</span>
            {inputError}
        </div>
    );

    return (
        <div className="flex flex-col h-full bg-background-light dark:bg-background-dark">
            {isV2 ? (
                <div className="z-30 shrink-0">
                    <CompactFilterBar
                        draft={toBarFilters(advancedFilters)}
                        setDraft={update => setAdvancedFilters((prev: any) => fromBarFilters(update(toBarFilters(prev))))}
                        applied={toBarFilters(activeFilters)}
                        onApply={applyCompactFilters}
                        isApplying={loading}
                        filterSelectOptions={barOptions}
                        unitSubTypes={filterSelectOptions.unitSubTypes}
                        assetTagSubOptions={filterSelectOptions.tagSubs}
                        orderSubTypes={[]}
                        handleSystemChange={handleSystemChange}
                        handleParentUnitTypeChange={handleParentUnitTypeChange}
                        handleOrderTypeChange={noop}
                        handleSectorChange={handleTagChange}
                        hiddenFilters={ASSETS_HIDDEN_FILTERS}
                        showAssetFilters
                        trailing={searchField}
                        below={validationMessage && <div className="px-3 md:px-4 py-2">{validationMessage}</div>}
                    />
                </div>
            ) : (
            /* Header Section */
            <div className="px-4 pt-4 pb-3 bg-linear-to-br from-primary/10 via-primary/5 to-transparent dark:from-primary/20 dark:via-primary/10 border-b border-primary/10 dark:border-primary/20">
                {/* Advanced Filters */}
                <div className="mb-3 flex items-center gap-2 overflow-x-auto no-scrollbar w-full pb-1">
                    <FilterSelect label="SISTEMA" value={advancedFilters.systemParentId || []} onClick={() => openSelectionModal('systemParentId', 'SISTEMA', filterSelectOptions.systems.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.systems.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleSystemChange([])} />
                    <FilterSelect label="SUB-SISTEMA" value={advancedFilters.systemId || []} onClick={() => openSelectionModal('systemId', 'SUB-SISTEMA', filterSelectOptions.subSystems.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.subSystems.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, systemId: [] }))} disabled={!advancedFilters.systemParentId || (Array.isArray(advancedFilters.systemParentId) && advancedFilters.systemParentId.length === 0)} />
                    <FilterSelect label="TIPO UNIDADE" value={advancedFilters.unitTypeParentId || []} onClick={() => openSelectionModal('unitTypeParentId', 'TIPO UNIDADE', filterSelectOptions.unitTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.unitTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleParentUnitTypeChange([])} />
                    <FilterSelect label="SUB-TIPO UNIDADE" value={advancedFilters.unitTypeId || []} onClick={() => openSelectionModal('unitTypeId', 'SUB-TIPO UNIDADE', filterSelectOptions.unitSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.unitSubTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, unitTypeId: [] }))} disabled={!advancedFilters.unitTypeParentId || (Array.isArray(advancedFilters.unitTypeParentId) && advancedFilters.unitTypeParentId.length === 0)} />
                    <FilterSelect label="UNIDADES" value={advancedFilters.unitId || []} onClick={() => openSelectionModal('unitId', 'UNIDADES', filterSelectOptions.units.map((opt: any) => ({ value: String(opt.id), label: opt.description_full || opt.description })))} options={() => filterSelectOptions.units.map((opt: any) => ({ value: String(opt.id), label: opt.description_full || opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, unitId: [] }))} />
                    <FilterSelect label="SETOR" value={advancedFilters.tagId || []} onClick={() => openSelectionModal('tagId', 'SETOR', filterSelectOptions.tags.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.tags.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => handleTagChange([])} />
                    <FilterSelect label="POSIÇÃO" value={advancedFilters.tagSubId || []} onClick={() => openSelectionModal('tagSubId', 'POSIÇÃO', filterSelectOptions.tagSubs.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.tagSubs.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, tagSubId: [] }))} disabled={!advancedFilters.tagId || (Array.isArray(advancedFilters.tagId) && advancedFilters.tagId.length === 0)} />
                    <FilterSelect label="TIPO" value={advancedFilters.typeId || []} onClick={() => openSelectionModal('typeId', 'TIPO', filterSelectOptions.assetTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.assetTypes.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, typeId: [] }))} />
                    <FilterSelect label="SITUAÇÃO" value={advancedFilters.statusId || []} onClick={() => openSelectionModal('statusId', 'SITUAÇÃO', filterSelectOptions.statuses.map((opt: any) => ({ value: String(opt.id), label: opt.description })))} options={() => filterSelectOptions.statuses.map((opt: any) => ({ value: String(opt.id), label: opt.description }))} onClear={() => setAdvancedFilters((prev: any) => ({ ...prev, statusId: [] }))} />
                </div>

                <div className="flex gap-2">{searchField}</div>

                {validationMessage && <div className="mt-2">{validationMessage}</div>}
            </div>
            )}

            <Modal isOpen={selectionModal.isOpen} onClose={() => setSelectionModal(prev => ({ ...prev, isOpen: false }))} title={`Filtrar por ${selectionModal.label}`} maxWidth="md" compact>
                <FilterSelectionContent label={selectionModal.label} options={selectionModal.options} initialValue={selectionModal.currentValue} onConfirm={handleModalConfirm} />
            </Modal>

            <BarcodeScannerModal
                isOpen={isScannerOpen}
                onClose={() => setIsScannerOpen(false)}
                onScan={handleScanResult}
            />

            {/* Actions Bar (PDF/XLS Export) */}
            {filteredAssets.length > 0 && !loading && !error && (
                <div className="px-4 py-2 flex justify-between items-center bg-slate-50 dark:bg-slate-900/40 border-b border-slate-100 dark:border-slate-800 shrink-0">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {filteredAssets.length} ativo(s) encontrado(s)
                    </span>
                    <div className="flex items-center gap-2">
                        <AssetsSearchExcelButton assets={filteredAssets} searchQuery={activeSearch} />
                        <AssetsSearchPDFButton assets={filteredAssets} searchQuery={activeSearch} />
                    </div>
                </div>
            )}

            {/* Assets List */}
            <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-4 pb-24 space-y-4">
                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20">
                        <Loading size="md" text="Carregando ativos..." />
                    </div>
                ) : error ? (
                    <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
                        <div className="w-20 h-20 rounded-full bg-red-100 dark:bg-red-900/20 flex items-center justify-center mb-4 text-red-500">
                            <span className="material-symbols-outlined text-[40px]">error</span>
                        </div>
                        <h3 className="text-slate-900 dark:text-white font-bold mb-2">Falha no Carregamento</h3>
                        <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">{error}</p>
                        <button
                            onClick={() => window.location.reload()}
                            className="px-6 py-2 bg-primary text-white rounded-xl font-bold shadow-lg shadow-primary/20 transition-all active:scale-95"
                        >
                            Tentar Novamente
                        </button>
                    </div>
                ) : filteredAssets.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20">
                        <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-4">
                            <span className="material-symbols-outlined text-slate-400 text-[40px]">search_off</span>
                        </div>
                        <p className="text-slate-400 text-center text-sm">
                            {search ? 'Nenhum ativo encontrado para esta busca' : 'Nenhum ativo cadastrado'}
                        </p>
                    </div>
                ) : (
                    <>
                        {visibleAssets.map(asset => (
                            <AssetCard
                                key={asset.id}
                                asset={asset}
                                isFavorite={followedAssetIds.has(asset.id)}
                                onToggleFavorite={() => toggleFavorite(asset.id)}
                                onClick={() => onSelectAsset?.(asset)}
                            />
                        ))}

                        <LoadMore
                            current={visibleAssets.length}
                            total={filteredAssets.length}
                            onLoadMore={() => setVisibleCount(prev => prev + PAGE_SIZE)}
                            pageSize={PAGE_SIZE}
                        />
                    </>
                )}
            </div>

            {/* Floating Action Button */}
            {onAdd && canCreate('assets') && (
                <button aria-label="Novo ativo"
                    onClick={onAdd}
                    className="fixed bottom-[calc(var(--bottom-nav-h,calc(4.5rem+env(safe-area-inset-bottom,0px)))+1rem)] md:bottom-6 right-6 w-14 h-14 bg-primary text-white rounded-full shadow-lg shadow-primary/30 flex items-center justify-center active:scale-95 transition-all z-20"
                >
                    <span className="material-symbols-outlined text-3xl font-bold">add</span>
                </button>
            )}
        </div>
    );
};

// Memoized Item for Filter Selection List
const FilterOptionItem = React.memo(({ 
    opt, 
    isSelected, 
    onToggle 
}: { 
    opt: { value: string; label: string }; 
    isSelected: boolean; 
    onToggle: (value: string) => void;
}) => {
    return (
        <label
            className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all hover:bg-slate-50 dark:hover:bg-slate-800/50 ${isSelected ? 'bg-primary/5' : ''}`}
        >
            <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${isSelected ? 'bg-primary border-primary' : 'border-slate-300 dark:border-slate-600'}`}>
                {isSelected && <span className="material-symbols-outlined text-white text-[16px] font-bold">check</span>}
            </div>
            <input
                type="checkbox"
                className="hidden"
                checked={isSelected}
                onChange={() => onToggle(opt.value)}
            />
            <span className={`text-sm font-medium ${isSelected ? 'text-primary' : 'text-slate-700 dark:text-slate-300'}`}>{opt.label}</span>
        </label>
    );
});

// Modal Content Component for Filters
const FilterSelectionContent: React.FC<{
    label: string;
    options: { value: string; label: string }[];
    initialValue: string[];
    onConfirm: (value: string[]) => void;
}> = ({ label, options, initialValue, onConfirm }) => {
    const [selectionSearch, setSelectionSearch] = useState('');
    const [currentValue, setCurrentValue] = useState<string[]>(() => getFilterSelectionValue(options, initialValue));

    const filteredOptions = useMemo(() => {
        const query = selectionSearch.toLowerCase().trim();
        if (!query) return options;
        return options.filter(opt => opt.label.toLowerCase().includes(query));
    }, [options, selectionSearch]);

    const selectedSet = useMemo(() => new Set(currentValue), [currentValue]);
    const allOptionsSelected = options.length > 0 && options.every(option => selectedSet.has(option.value));

    const handleToggle = useCallback((value: string) => {
        setCurrentValue(prev => 
            prev.includes(value) 
                ? prev.filter(v => v !== value) 
                : [...prev, value]
        );
    }, []);

    const handleToggleAll = useCallback(() => {
        setCurrentValue(allOptionsSelected ? [] : options.map(option => option.value));
    }, [allOptionsSelected, options]);

    return (
        <div className="flex flex-col gap-4 text-slate-800 dark:text-gray-100">
            <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">search</span>
                <input aria-label={`Pesquisar ${label}`}
                    type="text"
                    placeholder={`Pesquisar ${label}...`}
                    value={selectionSearch}
                    onChange={(e) => setSelectionSearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-100 dark:bg-slate-800 border-none rounded-xl text-sm focus:ring-2 focus:ring-primary/20 transition-all outline-none"
                    autoFocus
                />
            </div>

            <FilterSelectAll
                ariaLabel={`Selecionar ou desmarcar todas as opções de ${label.toLowerCase()}`}
                checked={allOptionsSelected}
                disabled={options.length === 0}
                onChange={handleToggleAll}
            />

            <div className="max-h-[50vh] overflow-y-auto pr-2 custom-scrollbar flex flex-col gap-1">
                {filteredOptions.length > 0 ? (
                    filteredOptions.map(opt => (
                        <FilterOptionItem
                            key={opt.value}
                            opt={opt}
                            isSelected={selectedSet.has(opt.value)}
                            onToggle={handleToggle}
                        />
                    ))
                ) : (
                    <div className="py-10 text-center flex flex-col items-center gap-2">
                        <span className="material-symbols-outlined text-slate-300 text-4xl">search_off</span>
                        <p className="text-slate-400 text-sm font-medium">Nenhum resultado encontrado</p>
                    </div>
                )}
            </div>

            <div className="flex gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                    type="button"
                    onClick={() => onConfirm(allOptionsSelected ? [] : currentValue)}
                    className="flex-1 py-3 bg-primary text-white rounded-xl font-bold text-sm uppercase hover:brightness-110 active:scale-95 active:brightness-90 transition-all"
                >
                    Confirmar
                </button>
            </div>
        </div>
    );
};
