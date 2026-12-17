/**
 * OrderVisitAssetMaterials — materiais usados no ativo durante a visita.
 *
 * Layout por largura do próprio conteúdo (container queries):
 *  - celular: busca no topo, resultados, depois "Neste ativo" em cartões;
 *  - desktop: catálogo à esquerda e tabela "Neste ativo" à direita.
 * Nos dois: Voltar, total e estado do salvamento no topo; rodapé = navegação da visita.
 *
 * Edição de quantidade / valor unitário / A-D:
 *  - grava ~1 s depois de parar de digitar (ou ao sair do campo / ao usar − +),
 *    uma gravação por material por vez, na ordem;
 *  - o total mostrado usa a mesma conta do banco
 *    (trigger fc_orders_visits_assets_materials_update_value_total:
 *     amount * value_unit * COALESCE(discount, 1)) e, após gravar, é trocado
 *    pelo valor oficial devolvido pelo servidor.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCostRowEditor } from '../../../hooks/useCostRowEditor';
import { AD_TOOLTIP, AdjustHint, CostSaveStatus, NumberInput, QtyStepper, appLabelClass, brl } from '../../../components/ordersVisits/ordersVisitsCosts/CostFields';
import { toast } from 'sonner';
import { usePermissions } from '../../../contexts/PermissionsContext';
import { useAuth } from '../../../contexts/AuthContext';
import { dataService } from '../../../services/dataService';
import { deviceCatalogDate } from '../../../services/offline/catalogSearch';
import { catalogStockNotice } from '../../../services/offline/catalogStockNotice';
import { LaunchOrigin, Material, MaterialInvoice, OrderVisitAssetMaterial, OrderVisitAssetView } from '../../../types';
import { MaterialStockInfo } from '../../../components/ordersVisits/ordersVisitsCosts/MaterialStockInfo';
import { MaterialInvoiceDetailsModal } from '../../Settings/Materials/Invoices/MaterialInvoiceDetailsModal';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';
import { SearchInput } from '../../../components/ui/SearchInput';
import { Loading } from '../../../components/ui/Loading';
import { Button } from '../../../components/ui/Button';
import { CostsApprovedNotice } from '../../../components/ordersVisits/ordersVisitsCosts/CostsApprovedNotice';
import { OrderVisitBottomNav, type VisitTab } from '../../../components/ordersVisits/OrderVisitBottomNav';
import { useKeyboard } from '../../../hooks/useKeyboard';
import { CostCommentsField } from '../../../components/ordersVisits/ordersVisitsCosts/CostCommentsField';
import { loadVisitAdFactor, type VisitRow } from '../../../components/ordersVisits/ordersVisitsCosts/visitAdFactor';
import { OrderVisitAssetCardDetail } from '../../../components/ordersVisits/ordersVisitsAssets/OrderVisitAssetCardDetail';

interface OrderVisitAssetMaterialsProps {
    ovAssetId: string;
    onBack: () => void;
    /** Toque numa aba do rodapé (navegação da visita). */
    onVisitTab?: (tab: VisitTab) => void;
}

export const OrderVisitAssetMaterials: React.FC<OrderVisitAssetMaterialsProps> = ({ ovAssetId, onBack, onVisitTab }) => {
    const { canView } = usePermissions();
    // Todos veem os custos; valor unitário e A/D só mudam com permissão.
    const canEditCosts = canView('orders_visits_costs');
    const { currentUser: authUser } = useAuth();

    const [usedMaterials, setUsedMaterials] = useState<OrderVisitAssetMaterial[]>([]);
    const [loading, setLoading] = useState(true);
    const [userId, setUserId] = useState('');
    const [providerCompanyId, setProviderCompanyId] = useState<string | null>(null);
    const [asset, setAsset] = useState<OrderVisitAssetView | null>(null);

    // Busca no catálogo
    const [searchTerm, setSearchTerm] = useState('');
    const [results, setResults] = useState<Material[]>([]);
    const [searching, setSearching] = useState(false);
    const [addingId, setAddingId] = useState<string | null>(null);
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const searchSeqRef = useRef(0);

    // A/D padrão no lançamento e arquivamento
    const [isFiled, setIsFiled] = useState(false);
    const [isCostsApproved, setIsCostsApproved] = useState(false);
    const visitId = asset?.ovId;
    // Aprovação financeira ou arquivamento: nada muda mais.
    const isLocked = isFiled || isCostsApproved;

    useEffect(() => {
        if (!visitId) return;
        let active = true;
        dataService.getOrderVisitById(visitId)
            .then((visit: VisitRow | null) => {
                if (!active) return;
                setIsFiled(!!(visit?.ov_is_filed ?? visit?.isFiled));
                setIsCostsApproved((visit?.ov_costs_status ?? visit?.ovCostsStatus) === 'approved');
            })
            .catch(() => undefined);
        return () => { active = false; };
    }, [visitId]);

    // Contadores do rodapé (os mesmos da tela da visita)
    const isKeyboardVisible = useKeyboard();
    const [navCounts, setNavCounts] = useState({ assets: 0, vehicles: 0, services: 0 });
    useEffect(() => {
        if (!visitId) return;
        let active = true;
        const read = async <T,>(load: () => Promise<T>) => { try { return await load(); } catch { return null; } };
        Promise.all([
            read(() => dataService.getOrderVisitById(visitId)),
            read(() => dataService.getOrderVisitVehicles(visitId)),
            read(() => dataService.getOrderVisitServices(visitId)),
        ]).then(([visit, vehicles, services]: any[]) => {
            if (!active) return;
            setNavCounts({
                assets: Number(visit?.ov_assets_amount ?? visit?.ovAssetsAmount ?? 0),
                vehicles: vehicles?.length || 0,
                services: services?.length || 0,
            });
        });
        return () => { active = false; };
    }, [visitId]);

    // Remoção
    const [materialToDelete, setMaterialToDelete] = useState<OrderVisitAssetMaterial | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const resolveUserId = () => userId || authUser?.id || '';

    const loadUsedMaterials = useCallback(async () => {
        try {
            const used = await dataService.getOrderVisitAssetMaterials(ovAssetId);
            setUsedMaterials(used || []);
            return used || [];
        } catch (error) {
            console.error('Error loading used materials', error);
            return null;
        }
    }, [ovAssetId]);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                setLoading(true);
                const [user, companyId] = await Promise.all([
                    dataService.getCurrentUser().catch(() => null),
                    dataService.getProviderCompanyByOvAssetId(ovAssetId),
                ]);
                if (!active) return;
                setUserId(user?.id || authUser?.id || '');
                setProviderCompanyId(companyId);
                await loadUsedMaterials();
            } catch (error) {
                console.error('Error loading initial data:', error);
                toast.error('Erro ao carregar dados');
            } finally {
                if (active) setLoading(false);
            }
        })();
        dataService.getOrderVisitAssetById(ovAssetId)
            .then(data => { if (active) setAsset(data); })
            .catch(() => undefined);
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ovAssetId]);

    // Prestadora em compra direta: NF e fornecedor vêm das notas, sem anotação à mão.
    // Na dúvida (sem internet), o campo continua.
    const [isDirectProvider, setIsDirectProvider] = useState(false);
    useEffect(() => {
        if (!providerCompanyId) return;
        let active = true;
        Promise.resolve(dataService.getPurchaseFlow?.(providerCompanyId))
            .then(flow => { if (active) setIsDirectProvider(flow === 'direct'); })
            .catch(() => undefined);
        return () => { active = false; };
    }, [providerCompanyId]);

    // De quais notas saiu cada lançamento. Sem internet ou sem permissão, só some.
    const [origins, setOrigins] = useState<LaunchOrigin[]>([]);
    const loadOrigins = useCallback(async (ids: string[], merge = false) => {
        try {
            const found = await dataService.getLaunchOrigins(ids.filter(id => !id.startsWith('tmp:')));
            setOrigins(prev => (merge ? [...prev.filter(o => !ids.includes(o.ovamId)), ...(found || [])] : found || []));
        } catch {
            setOrigins(prev => (merge ? prev.filter(o => !ids.includes(o.ovamId)) : []));
        }
    }, []);
    const usedIdsKey = usedMaterials.map(m => m.id).join(',');
    useEffect(() => {
        if (usedIdsKey) void loadOrigins(usedIdsKey.split(','));
    }, [usedIdsKey, loadOrigins]);
    const [openInvoice, setOpenInvoice] = useState<MaterialInvoice | null>(null);
    const showInvoice = async (invoiceId: string) => {
        try {
            const found = (await dataService.getMaterialInvoices(invoiceId)).find(n => n.id === invoiceId);
            if (found) setOpenInvoice(found);
            else toast.error('Nota não disponível para o seu perfil.');
        } catch {
            toast.error('Erro ao abrir a nota');
        }
    };
    const stockInfo = (m: OrderVisitAssetMaterial) => <MaterialStockInfo material={m} origins={origins.filter(o => o.ovamId === m.id)} onOpenInvoice={showInvoice} />;

    // ── Edição (hooks/useCostRowEditor) ─────────────────────────────────────
    const editor = useCostRowEditor<OrderVisitAssetMaterial>({
        setRows: setUsedMaterials,
        save: (id, updates) => dataService.updateMaterialInAsset(id, updates),
        // Valores oficiais (gatilhos do banco): a baixa por nota pode mudar o valor unitário.
        fetchRow: async (id) => {
            const found = (await dataService.getOrderVisitAssetMaterials(ovAssetId)).find(m => m.id === id);
            if (!found) return undefined;
            void loadOrigins([id], true);
            return { valueTotal: found.valueTotal, valueUnit: found.valueUnit, stockPendingQty: found.stockPendingQty, isPriceManual: found.isPriceManual };
        },
        onError: () => {
            toast.error('Erro ao salvar o material. Os valores foram recarregados.');
            loadUsedMaterials();
        },
    });
    const { saveState, fieldText, change: handleFieldChange, blur: handleFieldBlur, step: handleStep } = editor;

    const saveComments = async (id: string, comments: string) => {
        setUsedMaterials(prev => prev.map(m => (m.id === id ? { ...m, comments } : m)));
        try {
            await dataService.updateMaterialInAsset(id, { comments });
        } catch (error) {
            console.error('Error saving material comments:', error);
            toast.error('Erro ao salvar as observações do material.');
            loadUsedMaterials();
        }
    };

    const commentsField = (m: OrderVisitAssetMaterial) => !isDirectProvider && (
        <CostCommentsField label="Observações (NF, fornecedor)" value={m.comments || ''} disabled={isLocked} onSave={(text) => saveComments(m.id, text)} />
    );

    // ── Catálogo ─────────────────────────────────────────────────────────────

    const handleSearch = (term: string) => {
        setSearchTerm(term);
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        if (term.trim().length < 2 || !providerCompanyId) {
            setResults([]);
            setSearching(false);
            return;
        }
        setSearching(true);
        const seq = ++searchSeqRef.current;
        searchTimerRef.current = setTimeout(async () => {
            try {
                // Catálogo da empresa prestadora da OS (não a do usuário logado)
                const found = await dataService.getAvailableMaterials(term.trim(), 0, 20, providerCompanyId);
                if (seq === searchSeqRef.current) setResults(found);
            } catch (error) {
                console.error('Error searching materials:', error);
                if (seq === searchSeqRef.current) toast.error('Erro ao buscar materiais');
            } finally {
                if (seq === searchSeqRef.current) setSearching(false);
            }
        }, 400);
    };

    const handleAdd = async (material: Material) => {
        if (!visitId) return;
        const uid = resolveUserId();
        if (!uid) {
            toast.error('Não foi possível identificar o usuário. Abra a tela novamente.');
            return;
        }
        try {
            setAddingId(material.id);
            const discount = await loadVisitAdFactor(visitId, 'materials');
            await dataService.addMaterialToAsset(ovAssetId, material.id, 1, material.priceUnit || 0, uid, { discount });
            await loadUsedMaterials();
        } catch (error) {
            console.error('Error adding material:', error);
            toast.error('Erro ao adicionar material');
        } finally {
            setAddingId(null);
        }
    };

    const confirmRemove = async () => {
        if (!materialToDelete) return;
        const uid = resolveUserId();
        if (!uid) {
            toast.error('Não foi possível identificar o usuário. Abra a tela novamente.');
            return;
        }
        setIsDeleting(true);
        try {
            editor.cancelRow(materialToDelete.id);
            await dataService.removeMaterialFromAsset(materialToDelete.id, uid);
            setUsedMaterials(prev => prev.filter(m => m.id !== materialToDelete.id));
            setMaterialToDelete(null);
        } catch (error) {
            console.error('Error removing material:', error);
            toast.error('Erro ao remover material');
        } finally {
            setIsDeleting(false);
        }
    };

    if (loading) {
        return (
            <div className="flex h-[60vh] justify-center items-center p-8">
                <Loading size="sm" />
            </div>
        );
    }

    // Já no ativo: por id e, como reserva, pelo código (a view pode não trazer material_id)
    const usedIds = new Set(usedMaterials.map(m => m.materialId).filter(Boolean));
    const usedCodes = new Set(usedMaterials.map(m => m.materialCode).filter(c => c && c !== '---'));
    const isInAsset = (m: Material) => usedIds.has(m.id) || (!!m.code && usedCodes.has(m.code));
    const total = usedMaterials.reduce((sum, m) => sum + (m.valueTotal || 0), 0);
    const count = usedMaterials.length;
    const showResults = searchTerm.trim().length >= 2;

    // ── Blocos ───────────────────────────────────────────────────────────────

    const searchPanel = (
        <section className="space-y-3" aria-label="Catálogo de materiais">
            <SearchInput
                inputMode="search"
                aria-label="Buscar material no catálogo"
                placeholder="Buscar material por nome ou código"
                value={searchTerm}
                onChange={(e) => handleSearch(e.target.value)}
                onClear={() => handleSearch('')}
                disabled={!providerCompanyId}
                className="text-base"
            />

            {!providerCompanyId && (
                <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 text-sm font-bold text-amber-700 dark:text-amber-400 flex items-start gap-2">
                    <span className="material-symbols-outlined">domain_disabled</span>
                    A OS não tem empresa prestadora definida. Defina-a para buscar os materiais.
                </div>
            )}

            {providerCompanyId && !showResults && (
                <p className="px-1 text-xs text-slate-500 dark:text-slate-400">Digite pelo menos 2 letras para buscar no catálogo.</p>
            )}

            {showResults && searching && (
                <div className="flex justify-center py-6"><Loading size="xs" /></div>
            )}

            {showResults && !searching && results.length === 0 && providerCompanyId && (
                <div className="p-6 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800">
                    <span className="material-symbols-outlined text-3xl text-slate-300">search_off</span>
                    <p className="mt-1 text-sm font-bold text-slate-500">Nada encontrado para "{searchTerm}".</p>
                </div>
            )}

            {showResults && !searching && results.length > 0 && catalogStockNotice(deviceCatalogDate(results)) && (
                <p className="px-1 text-[11px] text-slate-500 dark:text-slate-400">{catalogStockNotice(deviceCatalogDate(results))}</p>
            )}

            {showResults && !searching && results.length > 0 && (
                <ul className="space-y-2 @4xl/page:max-h-[calc(100vh-18rem)] @4xl/page:overflow-y-auto @4xl/page:pr-1">
                    {results.map(m => {
                        const added = isInAsset(m);
                        const isAdding = addingId === m.id;
                        return (
                            <li
                                key={m.id}
                                className={`flex items-center gap-3 p-3 rounded-xl border ${added
                                    ? 'bg-emerald-50/60 dark:bg-emerald-500/5 border-emerald-200 dark:border-emerald-500/30'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                                    }`}
                            >
                                <div className="min-w-0 flex-1">
                                    {m.code && <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{m.code}</p>}
                                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200 leading-snug">{m.description}</p>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                        Unid.: <span className="font-bold text-indigo-500">{m.unit}</span>
                                        {m.priceUnit ? <> · {brl(m.priceUnit)}</> : null}
                                        {m.totalStock !== undefined && <> · Saldo: {m.totalStock.toLocaleString('pt-BR')}</>}
                                    </p>
                                </div>
                                {added ? (
                                    <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                                        <span className="material-symbols-outlined text-base">check_circle</span>
                                        No ativo
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => handleAdd(m)}
                                        disabled={isAdding || !visitId}
                                        aria-label={`Adicionar ${m.description}`}
                                        className="w-11 h-11 shrink-0 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 disabled:opacity-60"
                                    >
                                        {isAdding
                                            ? <span className="material-symbols-outlined animate-spin">progress_activity</span>
                                            : <span className="material-symbols-outlined">add</span>}
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );

    const emptyUsed = (
        <div className="p-8 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800">
            <span className="material-symbols-outlined text-3xl text-slate-300">inventory_2</span>
            <p className="mt-1 text-sm font-bold text-slate-500">Nenhum material neste ativo.</p>
            <p className="text-xs text-slate-400">Busque no catálogo e toque em + para adicionar.</p>
        </div>
    );

    const deleteButton = (m: OrderVisitAssetMaterial) => !isLocked && (
        <button
            type="button"
            onClick={() => setMaterialToDelete(m)}
            aria-label={`Remover ${m.materialDescription}`}
            title="Remover material"
            className="w-11 h-11 shrink-0 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center justify-center"
        >
            <span className="material-symbols-outlined">delete</span>
        </button>
    );

    // Celular: cartões
    const usedCards = (
        <ul className="space-y-3 @4xl/page:hidden">
            {usedMaterials.map(m => (
                <li key={m.id} className="relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                    <span className="absolute left-0 inset-y-0 w-1 bg-indigo-500" aria-hidden="true" />
                    <div className="flex items-start gap-2 pl-1">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-black text-slate-800 dark:text-slate-100 uppercase leading-snug">{m.materialDescription}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{m.materialCode}{m.materialUnit ? ` · ${m.materialUnit}` : ''}</p>
                        </div>
                        {deleteButton(m)}
                    </div>

                    <div className="mt-3 pl-1">
                        <span className={appLabelClass}>Quantidade</span>
                        <QtyStepper
                            disabled={isLocked}
                            value={fieldText(m, 'amount')}
                            amount={m.amount || 0}
                            unit={m.materialUnit}
                            onChange={(t) => handleFieldChange(m.id, 'amount', t)}
                            onBlur={() => handleFieldBlur(m.id, 'amount')}
                            onStep={(d) => handleStep(m, d)}
                        />
                    </div>

                    <div className="mt-3 pl-1 grid grid-cols-2 gap-3">
                        <NumberInput label="Vlr. unit." disabled={isLocked || !canEditCosts} value={fieldText(m, 'valueUnit')} onChange={(t) => handleFieldChange(m.id, 'valueUnit', t)} onBlur={() => handleFieldBlur(m.id, 'valueUnit')} />
                        <div title={AD_TOOLTIP}>
                            <NumberInput label="A / D (fator)" disabled={isLocked || !canEditCosts} value={fieldText(m, 'discount')} onChange={(t) => handleFieldChange(m.id, 'discount', t)} onBlur={() => handleFieldBlur(m.id, 'discount')} />
                            <AdjustHint factor={m.discount} />
                        </div>
                    </div>

                    <div className="mt-3 pl-1">{stockInfo(m)}</div>
                    <div className="mt-3 pl-1">{commentsField(m)}</div>

                    <div className="mt-3 pl-1 flex items-baseline justify-end gap-2">
                        <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Total</span>
                        <span className="text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{brl(m.valueTotal)}</span>
                    </div>
                </li>
            ))}
        </ul>
    );

    // Desktop: cada material em duas linhas —
    // 1) descrição + lixeira à direita; 2) quantidade, valores e total.
    const cols = 'grid-cols-[200px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]';
    const usedTable = (
        <ul className="hidden @4xl/page:block space-y-3">
            {usedMaterials.map(m => (
                <li key={m.id} className="relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                    <span className="absolute left-0 inset-y-0 w-1 bg-indigo-500" aria-hidden="true" />

                    {/* Linha 1: descrição + lixeira */}
                    <div className="flex items-center gap-3 pl-5 pr-2 py-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-black text-slate-800 dark:text-slate-100 uppercase leading-snug">{m.materialDescription}</p>
                            <p className="text-[11px] text-slate-500">{m.materialCode}{m.materialUnit ? ` · ${m.materialUnit}` : ''}</p>
                        </div>
                        {deleteButton(m)}
                    </div>

                    {/* Linha 2: campos */}
                    <div className={`grid ${cols} gap-4 items-start pl-5 pr-4 py-3`}>
                        <div>
                            <span className={appLabelClass}>Quantidade</span>
                            <QtyStepper
                            disabled={isLocked}
                                value={fieldText(m, 'amount')}
                                amount={m.amount || 0}
                                onChange={(t) => handleFieldChange(m.id, 'amount', t)}
                                onBlur={() => handleFieldBlur(m.id, 'amount')}
                                onStep={(d) => handleStep(m, d)}
                            />
                        </div>
                        <NumberInput label="Vlr. unit." disabled={isLocked || !canEditCosts} value={fieldText(m, 'valueUnit')} onChange={(t) => handleFieldChange(m.id, 'valueUnit', t)} onBlur={() => handleFieldBlur(m.id, 'valueUnit')} />
                        <div title={AD_TOOLTIP}>
                            <NumberInput label="A / D (fator)" disabled={isLocked || !canEditCosts} value={fieldText(m, 'discount')} onChange={(t) => handleFieldChange(m.id, 'discount', t)} onBlur={() => handleFieldBlur(m.id, 'discount')} />
                            <AdjustHint factor={m.discount} />
                        </div>
                        <div className="text-right">
                            <span className={appLabelClass}>Total</span>
                            <span className="block h-12 leading-[3rem] text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{brl(m.valueTotal)}</span>
                        </div>
                    </div>
                    <div className="pl-5 pr-4 pb-2">{stockInfo(m)}</div>
                    <div className="pl-5 pr-4 pb-3">{commentsField(m)}</div>
                </li>
            ))}
        </ul>
    );

    return (
        <div className="@container/page min-h-full flex flex-col">
            <div className="flex-1 w-full max-w-md @4xl/page:max-w-6xl mx-auto py-4 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] space-y-5 animate-in fade-in duration-300">

                <div className="space-y-5 @4xl/page:space-y-0 @4xl/page:grid @4xl/page:grid-cols-[340px_minmax(0,1fr)] @4xl/page:gap-6 @4xl/page:items-start">
                    {/* Ativo associado + catálogo (no desktop: coluna esquerda fixa) */}
                    <div className="space-y-5 @4xl/page:sticky @4xl/page:top-4">
                        <Button type="button" variant="secondary" onClick={onBack}>
                            <span className="material-symbols-outlined mr-1 text-base" aria-hidden="true">arrow_back</span>Voltar
                        </Button>
                        {asset && <OrderVisitAssetCardDetail asset={asset} />}
                        {isLocked ? (
                            <CostsApprovedNotice items="materiais" reason={isCostsApproved ? undefined : 'Visita arquivada'} />
                        ) : (
                            <div>
                                <h3 className="hidden @4xl/page:block mb-3 text-[11px] font-black text-slate-500 uppercase tracking-widest">Catálogo</h3>
                                {searchPanel}
                            </div>
                        )}
                    </div>

                    <section aria-label="Materiais neste ativo">
                        {/* Resumo, como na aba Serviços */}
                        <div className="mb-4 flex items-end justify-between gap-3">
                            <div>
                                <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">
                                    Materiais neste ativo ({count})
                                </h3>
                                <CostSaveStatus state={saveState} />
                            </div>
                            {count > 0 && (
                                <div className="text-right">
                                    <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Total</span>
                                    <span className="text-xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{brl(total)}</span>
                                </div>
                            )}
                        </div>
                        {count === 0 ? emptyUsed : (
                            <>
                                {usedCards}
                                {usedTable}
                            </>
                        )}
                    </section>
                </div>
            </div>

            {onVisitTab && !isKeyboardVisible && (
                <div className="sticky bottom-0 z-30">
                    <OrderVisitBottomNav
                        activeTab="assets"
                        onTabChange={onVisitTab}
                        assetsCount={navCounts.assets}
                        vehiclesCount={navCounts.vehicles}
                        servicesCount={navCounts.services}
                        isAdminSuper={authUser?.isAdminSuper}
                    />
                </div>
            )}

            <MaterialInvoiceDetailsModal invoice={openInvoice} onClose={() => setOpenInvoice(null)} />

            <ConfirmDeleteModal
                isOpen={!!materialToDelete}
                onClose={() => { if (!isDeleting) setMaterialToDelete(null); }}
                onConfirm={confirmRemove}
                title="Remover Material"
                description={materialToDelete ? (
                    <>Confirma a remoção do material <strong className="text-slate-700 dark:text-slate-200">{materialToDelete.materialDescription}</strong>?</>
                ) : undefined}
                isLoading={isDeleting}
            />
        </div>
    );
};
