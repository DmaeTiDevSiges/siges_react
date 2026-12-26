/**
 * OrderVisitServicesList — aba "Serviços" da visita.
 *
 * Layout por largura do próprio conteúdo (container queries), dentro da aba:
 *  - celular: cartão com descrição + lixeira; quantidade (− + e calculadora)
 *    na largura toda; valor unitário e A/D lado a lado; total à direita;
 *  - desktop: mesma linha de descrição; quantidade, valor, A/D e total numa linha.
 * Busca no contrato sempre visível (quando editável); serviço já incluído aparece
 * como "Na visita" e pode ser incluído de novo (ex.: dois técnicos). No visual novo a busca dá lugar à lista aberta do contrato
 * (ContractServicePicker), abaixo dos serviços realizados. Edição com o mesmo comportamento dos materiais do ativo
 * (hooks/useCostRowEditor): grava ~1 s depois de parar de digitar e mostra o
 * total oficial do banco.
 */
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ContractService, OrderVisitService } from '../../../types';
import { dataService } from '../../../services/dataService';
import { useAuth } from '../../../contexts/AuthContext';
import { useCostRowEditor } from '../../../hooks/useCostRowEditor';
import { AD_TOOLTIP, AdjustHint, CostSaveStatus, NumberInput, QtyStepper, appLabelClass, brl } from '../../../components/ordersVisits/ordersVisitsCosts/CostFields';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';
import { CalculatorModal } from '../../../components/ui/CalculatorModal';
import { SearchInput } from '../../../components/ui/SearchInput';
import { Loading } from '../../../components/ui/Loading';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { VisitServiceInvoice } from '../../../components/ordersVisits/ordersVisitsCosts/VisitServiceInvoice';
import { CostsApprovedNotice } from '../../../components/ordersVisits/ordersVisitsCosts/CostsApprovedNotice';
import { usePermissions } from '../../../contexts/PermissionsContext';
import { useUiVersion } from '../../../contexts/UiVersionContext';
import { ContractServicePicker } from '../../../components/ordersVisits/ordersVisitsCosts/ContractServicePicker';
import { loadVisitAdFactor } from '../../../components/ordersVisits/ordersVisitsCosts/visitAdFactor';

interface OrderVisitServicesListProps {
    visitId: string;
    isEditable?: boolean;
    /** Custos aprovados no financeiro: somente leitura. */
    costsApproved?: boolean;
    contractId?: string;
    onVisitRefresh?: () => void;
    /** Prestadora da OS: só as NFs de serviço dela podem ser associadas. */
    providerCompanyId?: string;
    isOnline?: boolean;
}

/** Minúsculas e sem acento. */
const normalize = (value?: string) =>
    (value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const OrderVisitServicesList: React.FC<OrderVisitServicesListProps> = ({
    visitId,
    isEditable: canEdit = true,
    costsApproved = false,
    contractId,
    onVisitRefresh,
    providerCompanyId,
    isOnline = true
}) => {
    const isEditable = canEdit && !costsApproved;
    const canAdd = isEditable && !!contractId;
    const { isV2 } = useUiVersion();
    // Todos veem os custos; valor unitário e A/D só mudam com permissão.
    const { canView } = usePermissions();
    const canEditCosts = canView('orders_visits_costs');
    const canSeeInvoices = canView('services_invoices');
    const queryClient = useQueryClient();
    const linksQuery = useQuery({
        queryKey: ['visitServiceInvoiceLinks', visitId],
        queryFn: () => dataService.getVisitServiceInvoiceLinks(visitId),
        // Visita iniciada sem internet tem id provisório até sincronizar.
        enabled: canSeeInvoices && isOnline && /^\d+$/.test(visitId),
    });
    const linkByService = new Map((linksQuery.data || []).map(l => [l.ovsId, l]));
    // Uma busca só para todos os cartões: sem NF da prestadora, um aviso único no lugar de um por serviço.
    const canLinkInvoices = isEditable && canEditCosts && canSeeInvoices && isOnline && linksQuery.isSuccess;
    const invoicesQuery = useQuery({
        queryKey: ['servicesInvoices'],
        queryFn: () => dataService.getServiceInvoices(),
        enabled: canLinkInvoices,
    });
    const providerInvoices = invoicesQuery.data?.filter(i => i.status === 'finalized' && i.providerCompanyId === String(providerCompanyId ?? ''));
    /** Abatido e saldo mudam com o serviço. */
    const refreshInvoices = () => {
        queryClient.invalidateQueries({ queryKey: ['visitServiceInvoiceLinks', visitId] });
        queryClient.invalidateQueries({ queryKey: ['servicesInvoices'] });
    };
    const { currentUser: authUser } = useAuth();
    const [visitServices, setVisitServices] = useState<OrderVisitService[]>([]);
    const [loading, setLoading] = useState(true);
    const [userId, setUserId] = useState('');

    // Busca no contrato
    const [searchTerm, setSearchTerm] = useState('');
    const [contractServices, setContractServices] = useState<ContractService[] | null>(null);
    const [loadingContract, setLoadingContract] = useState(false);
    const [contractFailed, setContractFailed] = useState(false);
    const [addingId, setAddingId] = useState<string | null>(null);

    // Remoção e calculadora
    const [serviceToDelete, setServiceToDelete] = useState<OrderVisitService | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [calculatorServiceId, setCalculatorServiceId] = useState<string | null>(null);

    const loadVisitServices = async (): Promise<OrderVisitService[] | undefined> => {
        try {
            const data = await dataService.getOrderVisitServices(visitId);
            setVisitServices(data);
            return data;
        } catch (error) {
            console.error('Error loading visit services:', error);
            toast.error('Erro ao carregar serviços da visita');
        }
    };

    useEffect(() => {
        let active = true;
        setLoading(true);
        loadVisitServices().finally(() => { if (active) setLoading(false); });
        dataService.getCurrentUser()
            .then(u => { if (active) setUserId(u?.id || ''); })
            .catch(() => undefined);
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visitId]);

    const editor = useCostRowEditor<OrderVisitService>({
        setRows: setVisitServices,
        save: (id, updates) => dataService.updateOrderVisitService(id, updates),
        fetchTotal: async (id) => (await dataService.getOrderVisitServices(visitId)).find(s => s.id === id)?.valueTotal,
        onSaved: () => { refreshInvoices(); onVisitRefresh?.(); },
        onError: (error: any) => {
            // P0001: recusa do banco com o motivo (ex.: saldo da NF associada).
            toast.error(error?.code === 'P0001' && error.message ? error.message : 'Erro ao salvar o serviço. Os valores foram recarregados.');
            loadVisitServices();
        },
    });

    // Serviços do contrato: poucos por contrato, carregados uma vez e filtrados aqui
    const ensureContractServices = async () => {
        if (!contractId || contractServices || loadingContract) return;
        try {
            setLoadingContract(true);
            setContractFailed(false);
            setContractServices(await dataService.getContractServices(contractId));
        } catch (error) {
            console.error('Error loading contract services:', error);
            setContractFailed(true);
            toast.error('Erro ao carregar serviços do contrato');
        } finally {
            setLoadingContract(false);
        }
    };

    // Visual novo: a lista do contrato já aparece aberta.
    useEffect(() => {
        if (isV2 && canAdd) ensureContractServices();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isV2, canAdd]);

    const handleSearch = (term: string) => {
        setSearchTerm(term);
        if (term.trim()) ensureContractServices();
    };

    const search = normalize(searchTerm);
    const results = search
        ? (contractServices || []).filter(s => normalize(s.serviceDescription).includes(search) || normalize(s.serviceCode).includes(search))
        : isV2 ? contractServices || [] : [];
    // cfg_services.id do serviço da visita (vs.serviceId) x do serviço do contrato (s.serviceId)
    const addedCounts = new Map<string, number>();
    for (const { serviceId } of visitServices) if (serviceId) addedCounts.set(serviceId, (addedCounts.get(serviceId) ?? 0) + 1);

    const removeRow = async (id: string) => {
        editor.cancelRow(id);
        await dataService.removeServiceFromOrderVisit(id);
        setVisitServices(prev => prev.filter(s => s.id !== id));
        refreshInvoices();
        onVisitRefresh?.();
    };

    const undoAdd = async (id: string) => {
        try {
            await removeRow(id);
        } catch (error) {
            console.error('Error undoing service:', error);
            toast.error('Erro ao desfazer. Remova o serviço pela lixeira.');
        }
    };

    const handleAdd = async (cs: ContractService) => {
        const uid = userId || authUser?.id || '';
        if (!uid) {
            toast.error('Não foi possível identificar o usuário. Abra a tela novamente.');
            return;
        }
        try {
            setAddingId(cs.id);
            const previousIds = new Set(visitServices.map(vs => vs.id));
            const discount = await loadVisitAdFactor(visitId, 'services');
            await dataService.addServiceToOrderVisit(visitId, cs.id, uid, 1, { discount });
            const rows = await loadVisitServices();
            onVisitRefresh?.();
            if (isV2) {
                const added = rows?.find(vs => vs.serviceId === cs.serviceId && !previousIds.has(vs.id));
                toast.success('Serviço adicionado', {
                    description: cs.serviceDescription,
                    action: added && { label: 'Desfazer', onClick: () => undoAdd(added.id) },
                });
            }
        } catch (error) {
            console.error('Error adding service:', error);
            toast.error('Erro ao adicionar serviço');
        } finally {
            setAddingId(null);
        }
    };

    const confirmRemove = async () => {
        if (!serviceToDelete) return;
        setIsDeleting(true);
        try {
            await removeRow(serviceToDelete.id);
            setServiceToDelete(null);
        } catch (error) {
            console.error('Error removing service:', error);
            toast.error('Erro ao remover serviço');
        } finally {
            setIsDeleting(false);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center p-8">
                <Loading size="sm" />
            </div>
        );
    }

    const total = visitServices.reduce((sum, vs) => sum + (vs.valueTotal || 0), 0);
    const count = visitServices.length;

    return (
        <div
            className={`@container flex flex-col gap-4 ${canAdd
                ? 'lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:gap-x-6 lg:items-start'
                : ''}`}
        >
            {/* Desktop (lg+, com inclusão liberada): busca no contrato à esquerda (fixa ao rolar),
                serviços realizados à direita. Mobile: empilhado — resumo, busca, lista. */}

            {/* Resumo */}
            <div className="flex items-baseline justify-between gap-3 lg:col-start-2 lg:row-start-1">
                <div>
                    <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">
                        Serviços realizados ({count})
                    </h3>
                    {canLinkInvoices && providerInvoices?.length === 0 && visitServices.some(vs => !linkByService.has(vs.id)) && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Nenhuma NF finalizada da prestadora desta OS para associar.</p>
                    )}
                    {isEditable && editor.saveState !== 'idle' && <CostSaveStatus state={editor.saveState} />}
                </div>
                {count > 0 && (
                    <div className="text-right">
                        <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Total</span>
                        <span className="text-xl font-black text-primary tabular-nums">{brl(total)}</span>
                    </div>
                )}
            </div>

            {canSeeInvoices && linksQuery.isError && (
                <p className="lg:col-span-2 text-sm font-bold text-amber-600">Não foi possível carregar as NFs de serviço.</p>
            )}

            {costsApproved && <CostsApprovedNotice items="serviços" className="lg:col-span-2" />}

            {!contractId && (
                <div className="lg:col-span-2 p-4 rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 text-sm font-bold text-amber-700 dark:text-amber-400 flex items-start gap-2">
                    <span className="material-symbols-outlined">description</span>
                    Contrato não vinculado a esta ordem: não é possível incluir serviços.
                </div>
            )}

            {/* Busca no contrato */}
            {canAdd && !isV2 && (
                <section
                    className="space-y-2 lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-0 lg:p-4 lg:rounded-2xl lg:border lg:border-slate-200 lg:dark:border-slate-800 lg:bg-white lg:dark:bg-slate-900/60"
                    aria-label="Serviços do contrato"
                >
                    <h3 className="hidden lg:block text-[11px] font-black text-slate-500 uppercase tracking-widest">
                        Serviços do contrato
                    </h3>
                    <SearchInput
                        inputMode="search"
                        aria-label="Buscar serviço do contrato"
                        placeholder="Buscar serviço do contrato por nome ou código"
                        value={searchTerm}
                        onFocus={ensureContractServices}
                        onChange={(e) => handleSearch(e.target.value)}
                        onClear={() => setSearchTerm('')}
                        className="text-base"
                    />

                    {search && loadingContract && (
                        <div className="flex justify-center py-4"><Loading size="xs" /></div>
                    )}

                    {search && !loadingContract && results.length === 0 && (
                        <p className="px-1 py-3 text-sm font-bold text-slate-500">Nenhum serviço do contrato encontrado para "{searchTerm}".</p>
                    )}

                    {search && !loadingContract && results.length > 0 && (
                        <ul className="space-y-2 max-h-80 lg:max-h-[calc(100vh-18rem)] overflow-y-auto pr-1">
                            {results.map(cs => {
                                const added = addedCounts.get(cs.serviceId) ?? 0;
                                const isAdding = addingId === cs.id;
                                return (
                                    <li
                                        key={cs.id}
                                        className={`flex items-center gap-3 p-3 rounded-xl border ${added
                                            ? 'bg-emerald-50/60 dark:bg-emerald-500/5 border-emerald-200 dark:border-emerald-500/30'
                                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                                            }`}
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm font-bold text-slate-700 dark:text-slate-200 leading-snug">{cs.serviceDescription}</p>
                                            <p className="text-[11px] text-slate-500 mt-0.5">
                                                {[cs.serviceCode, cs.serviceUnit].filter(Boolean).join(' · ')} · {brl(cs.valueUnit)}
                                            </p>
                                        </div>
                                        {added > 0 && (
                                            <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                                                <span className="material-symbols-outlined text-base">check_circle</span>
                                                {added > 1 ? `Na visita ${added}×` : 'Na visita'}
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => handleAdd(cs)}
                                            disabled={isAdding}
                                            aria-label={`${added ? 'Adicionar de novo' : 'Adicionar'} ${cs.serviceDescription}`}
                                            className="w-11 h-11 shrink-0 rounded-xl bg-primary hover:bg-primary-dark text-white flex items-center justify-center shadow-md shadow-primary/20 disabled:opacity-60"
                                        >
                                            <span className={`material-symbols-outlined ${isAdding ? 'animate-spin' : ''}`}>
                                                {isAdding ? 'progress_activity' : 'add'}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            )}

            {/* Serviços da visita */}
            {count === 0 ? (
                <div className={`${isV2 && canAdd ? 'hidden lg:block' : ''} lg:col-start-2 lg:row-start-2 p-8 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800`}>
                    <span className="material-symbols-outlined text-3xl text-slate-300">construction</span>
                    <p className="mt-1 text-sm font-bold text-slate-500">Nenhum serviço registrado.</p>
                    {canAdd && <p className="text-xs text-slate-400">{isV2 ? 'Escolha um serviço do contrato ao lado.' : 'Busque um serviço do contrato acima e toque em +.'}</p>}
                </div>
            ) : (
                // @container próprio: as linhas se ajustam à largura da coluna, não da tela.
                <ul className="@container space-y-3 lg:col-start-2 lg:row-start-2 min-w-0">
                    {visitServices.map(vs => (
                        <li key={vs.id} className="relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                            <span className="absolute left-0 inset-y-0 w-1 bg-primary" aria-hidden="true" />

                            {/* Linha 1: descrição + lixeira */}
                            <div className="flex items-center gap-3 pl-5 pr-2 py-2 border-b border-slate-100 dark:border-slate-800">
                                <div className="min-w-0 flex-1 py-1">
                                    <p className="text-sm font-black text-slate-800 dark:text-slate-100 leading-snug">{vs.serviceDescription}</p>
                                    <p className="text-[11px] text-slate-500">
                                        {[vs.serviceCode, vs.serviceUnit].filter(Boolean).join(' · ')}
                                    </p>
                                </div>
                                {isEditable && (
                                    <button
                                        type="button"
                                        onClick={() => setServiceToDelete(vs)}
                                        aria-label={`Remover ${vs.serviceDescription}`}
                                        title="Remover serviço"
                                        className="w-11 h-11 shrink-0 rounded-xl bg-red-600 hover:bg-red-700 text-white flex items-center justify-center"
                                    >
                                        <span className="material-symbols-outlined">delete</span>
                                    </button>
                                )}
                            </div>

                            {/* Linha 2: campos */}
                            <div className="pl-5 pr-4 py-2.5 grid gap-3 grid-cols-2 @xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] @xl:items-start">
                                <div className="col-span-2 @xl:col-span-1">
                                    <span className={appLabelClass}>Quantidade</span>
                                    <QtyStepper
                                        value={editor.fieldText(vs, 'amount')}
                                        amount={vs.amount || 0}
                                        unit={vs.serviceUnit}
                                        disabled={!isEditable}
                                        onChange={(t) => editor.change(vs.id, 'amount', t)}
                                        onBlur={() => editor.blur(vs.id, 'amount')}
                                        hideSteps
                                        extra={
                                            <button
                                                type="button"
                                                onClick={() => setCalculatorServiceId(vs.id)}
                                                aria-label="Calculadora"
                                                title="Calculadora"
                                                className="w-12 h-12 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1e293b] text-primary shadow-sm flex items-center justify-center hover:border-primary transition-colors"
                                            >
                                                <span className="material-symbols-outlined">calculate</span>
                                            </button>
                                        }
                                    />
                                </div>

                                <NumberInput
                                    label="Vlr. unit."
                                    value={editor.fieldText(vs, 'valueUnit')}
                                    disabled={!isEditable || !canEditCosts}
                                    onChange={(t) => editor.change(vs.id, 'valueUnit', t)}
                                    onBlur={() => editor.blur(vs.id, 'valueUnit')}
                                />

                                <div title={AD_TOOLTIP}>
                                    <NumberInput
                                        label="Ajuste"
                                        value={editor.fieldText(vs, 'discount')}
                                        disabled={!isEditable || !canEditCosts}
                                        onChange={(t) => editor.change(vs.id, 'discount', t)}
                                        onBlur={() => editor.blur(vs.id, 'discount')}
                                    />
                                    {(vs.discount ?? 1) !== 1 && <AdjustHint factor={vs.discount} />}
                                </div>

                                <div className="col-span-2 @xl:col-span-1 flex items-baseline justify-end gap-2 @xl:block @xl:text-right @xl:min-w-[110px]">
                                    <span className={`${appLabelClass} !mb-0 @xl:!mb-1.5`}>Total</span>
                                    <span className="block text-lg font-black text-primary tabular-nums @xl:h-12 @xl:leading-[3rem]">
                                        {brl(vs.valueTotal)}
                                    </span>
                                </div>
                            </div>

                            {(canSeeInvoices || vs.comments) && (
                                <div className="pl-5 pr-4 pb-2.5 space-y-2 empty:hidden">
                                    {canSeeInvoices && (
                                        <VisitServiceInvoice
                                            service={vs}
                                            link={linkByService.get(vs.id)}
                                            invoices={providerInvoices}
                                            canLink={isEditable && canEditCosts && !linksQuery.isError}
                                            isOnline={isOnline}
                                            loaded={linksQuery.isSuccess}
                                            busy={editor.saveState === 'saving'}
                                            onChanged={refreshInvoices}
                                        />
                                    )}
                                    {vs.comments && (
                                        <div>
                                            <span className={appLabelClass}>Observação anterior</span>
                                            <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{vs.comments}</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {/* Visual novo: no celular, abaixo do que já foi realizado */}
            {canAdd && isV2 && (
                <ContractServicePicker
                    services={contractServices}
                    results={results}
                    addedCounts={addedCounts}
                    addingId={addingId}
                    hasError={contractFailed}
                    onRetry={ensureContractServices}
                    filter={searchTerm}
                    onFilterChange={setSearchTerm}
                    onAdd={handleAdd}
                    className="lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-0"
                />
            )}

            <ConfirmDeleteModal
                isOpen={!!serviceToDelete}
                onClose={() => { if (!isDeleting) setServiceToDelete(null); }}
                onConfirm={confirmRemove}
                title="Remover Serviço"
                description={serviceToDelete ? (
                    <>Confirma a remoção do serviço <strong className="text-slate-700 dark:text-slate-200">{serviceToDelete.serviceDescription}</strong>?</>
                ) : undefined}
                isLoading={isDeleting}
            />

            <CalculatorModal
                isOpen={!!calculatorServiceId}
                currentValue={calculatorServiceId ? visitServices.find(vs => vs.id === calculatorServiceId)?.amount || 0 : 0}
                onApply={(result) => {
                    if (calculatorServiceId) editor.setValue(calculatorServiceId, 'amount', Math.max(0, Math.round(Number(result) * 100) / 100));
                    setCalculatorServiceId(null);
                }}
                onClose={() => setCalculatorServiceId(null)}
            />
        </div>
    );
};
