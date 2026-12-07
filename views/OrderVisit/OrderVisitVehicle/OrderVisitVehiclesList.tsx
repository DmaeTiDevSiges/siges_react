import React, { useState, useEffect, useRef } from 'react';
import { usePermissions } from '../../../contexts/PermissionsContext';
import { OrderVisitVehicle, Vehicle } from '../../../types';
import { dataService, competenceLabel, previousCompetenceMonth } from '../../../services/dataService';
import { getBrazilDateInputValue } from '../../../utils/formatters';
import type { VehicleRentalContract } from '../../../services/orders/vehicleRentalService';
import { Card } from '../../../components/ui/Card';
import { ButtonDelete } from '../../../components/ui/ButtonDelete';
import { ButtonNew } from '../../../components/ui/ButtonNew';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';
import { AlertModal } from '../../../components/ui/AlertModal';
import { OdometerPhotoField } from '../../../components/vehicles/OdometerPhotoField';
import { isKmJump, needsKmConfirmation } from '../../../utils/vehicleKm';
import { toast } from 'sonner';
import { CostsApprovedNotice } from '../../../components/ordersVisits/ordersVisitsCosts/CostsApprovedNotice';
import { loadVisitAdFactor } from '../../../components/ordersVisits/ordersVisitsCosts/visitAdFactor';
import { AD_TOOLTIP, AdjustHint, NumberInput, brl } from '../../../components/ordersVisits/ordersVisitsCosts/CostFields';
import { sanitizeCostNumber } from '../../../hooks/useCostRowEditor';
import { Loading } from '../../../components/ui/Loading';
import { Button } from '../../../components/ui/Button';
import { SearchInput } from '../../../components/ui/SearchInput';


type KmType = 'initial' | 'final';

interface OrderVisitVehiclesListProps {
    visitId: string;
    isEditable?: boolean;
    /** Custos aprovados no financeiro: somente leitura. */
    costsApproved?: boolean;
    companyId?: string; // To filter vehicle search
    onVisitRefresh?: () => void;
    /** Dentro de um modal/coluna estreita: tudo empilhado, a busca na largura toda e o resultado abaixo. */
    stacked?: boolean;
    /** Abertura da visita: ainda não há leitura final, então só a foto inicial é oferecida. */
    initialPhotoOnly?: boolean;
    onBack?: () => void;
}

/** Leitura do Km pela foto só faz sentido para veículo medido em Km (não horímetro). */
const isKmUnit = (unit?: string | null): boolean => !unit || unit.trim().toUpperCase() === 'KM';

/** Linhas geradas pela apuração mensal (nunca editáveis/removíveis aqui):
 *  'rental' (aluguel), 'variable' (despesas) e 'rate' (a linha de Km
 *  convertida para o componente R$/km — mesma leitura, outro rótulo). */
const isRateioLine = (costType?: string | null): boolean =>
    costType === 'rental' || costType === 'variable' || costType === 'rate';

/** Registro manual de ociosidade do veículo parado (contrato só-aluguel). */
const isIdleLine = (costType?: string | null): boolean =>
    costType === 'idle';

/** Contrato vigente só-aluguel: mensalidade > 0 sem R$/km. */
const isRentalOnlyContract = (contract?: VehicleRentalContract | null): boolean =>
    !!contract && (contract.valueUnit || 0) === 0 && (contract.monthlyValue || 0) > 0;

export const OrderVisitVehiclesList: React.FC<OrderVisitVehiclesListProps> = ({
    visitId,
    isEditable: canEdit = true,
    costsApproved = false,
    companyId,
    onVisitRefresh,
    stacked = false,
    initialPhotoOnly = false,
    onBack
}) => {
    const isEditable = canEdit && !costsApproved;
    const [visitVehicles, setVisitVehicles] = useState<OrderVisitVehicle[]>([]);
    const [loading, setLoading] = useState(true);
    const { canView } = usePermissions();
    // Todos veem os custos; A/D e valor de aluguel só mudam com permissão.
    const canEditCosts = canView('orders_visits_costs');

    // Contrato de aluguel vigente por veículo (para detectar só-aluguel)
    const [rentalContracts, setRentalContracts] = useState<Record<string, VehicleRentalContract | null>>({});

    // Km final do ÚLTIMO LANÇAMENTO anterior do veículo, por REGISTRO
    // (chave = orders_visits_vehicles.id, o registro atual é excluído):
    // informativo no campo INÍCIO e base da validação de progressão
    const [lastOdometers, setLastOdometers] = useState<Record<string, number | null>>({});

    // Registro de ociosidade (veículo parado, competência explícita)
    const [idleTargetId, setIdleTargetId] = useState<string | null>(null);
    const [idleMonth, setIdleMonth] = useState('');
    const [idleValue, setIdleValue] = useState('');
    const [idleSaving, setIdleSaving] = useState(false);

    // Add Vehicle State
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState<Vehicle[]>([]);
    const [searching, setSearching] = useState(false);
    const [addingVehicleId, setAddingVehicleId] = useState<string | null>(null);
    const [successVehicleId, setSuccessVehicleId] = useState<string | null>(null);

    // A/D: texto em edição por linha
    const [adDrafts, setAdDrafts] = useState<Record<string, string>>({});

    useEffect(() => {
        loadVehicles();
    }, [visitId]);

    const loadVehicles = async () => {
        try {
            setLoading(true);
            const data = await dataService.getOrderVisitVehicles(visitId);
            savedKmRef.current = Object.fromEntries(
                data.map(v => [v.id, { initial: v.recorderStart, final: v.recorderEnd }])
            );
            setVisitVehicles(data);
            // Contratos vigentes (um por veículo) para o botão de ociosidade
            // e maior Km final do veículo (excluindo o registro atual) para o
            // informativo e a confirmação de salto do Km inicial
            const ids = Array.from(new Set(data.map(v => v.vehicleId)));
            if (ids.length > 0) {
                const [contractEntries, odometerEntries] = await Promise.all([
                    Promise.all(ids.map(async (vehicleId) => {
                        try {
                            const contracts = await dataService.getRentalContracts(vehicleId);
                            const current = contracts.find(c => c.active !== false) || contracts[0] || null;
                            return [vehicleId, current] as const;
                        } catch {
                            return [vehicleId, null] as const;
                        }
                    })),
                    // Referência por REGISTRO: maior Km final do mesmo
                    // veículo, excluindo o registro atual (v_..._vehicles.id).
                    Promise.all(data.map(async (v) => {
                        try {
                            const previous = await dataService.getPreviousVehicleOdometer(v.vehicleId, v.id);
                            return [v.id, previous] as const;
                        } catch {
                            return [v.id, null] as const;
                        }
                    }))
                ]);
                setRentalContracts(Object.fromEntries(contractEntries));
                setLastOdometers(Object.fromEntries(odometerEntries));
            } else {
                setLastOdometers({});
            }
        } catch (error) {
            console.error('Error loading visit vehicles:', error);
            toast.error('Erro ao carregar veículos da visita');
        } finally {
            setLoading(false);
        }
    };

    const openIdleForm = (vv: OrderVisitVehicle) => {
        const contract = rentalContracts[vv.vehicleId];
        const currentMonth = getBrazilDateInputValue().slice(0, 7);
        setIdleTargetId(vv.id);
        setIdleMonth(previousCompetenceMonth(currentMonth));
        setIdleValue(contract && contract.monthlyValue > 0 ? String(contract.monthlyValue) : '');
    };

    const confirmIdleRecord = async () => {
        const target = visitVehicles.find(v => v.id === idleTargetId);
        if (!target || !currentUserId) return;
        const value = Number(String(idleValue).replace(/\./g, '').replace(',', '.'));
        if (!idleMonth || idleMonth.length < 7) {
            toast.error('Escolha a competência da ociosidade.');
            return;
        }
        if (!Number.isFinite(value) || value <= 0) {
            toast.error('Informe o valor mensal do aluguel.');
            return;
        }
        setIdleSaving(true);
        try {
            await dataService.addIdleToOrderVisit(visitId, target.vehicleId, currentUserId, value, idleMonth);
            toast.success(`Ociosidade de ${competenceLabel(idleMonth)} registrada!`);
            setIdleTargetId(null);
            loadVehicles();
            if (onVisitRefresh) onVisitRefresh();
        } catch (error: any) {
            console.error('Error registering idle:', error);
            toast.error(error?.message || 'Erro ao registrar ociosidade');
        } finally {
            setIdleSaving(false);
        }
    };

    const handleSearch = async (term: string) => {
        setSearchTerm(term);
        if (term.length < 2) {
            setSearchResults([]);
            return;
        }

        try {
            setSearching(true);
            // Assuming we pass companyId if available, or just search broadly if not restricted
            // Note: searchVehicles uses companyId eq filter in dataService
            const results = await dataService.searchVehicles(term, companyId || '');

            // Filter out vehicles already added
            const existingIds = visitVehicles.map(v => v.vehicleId);
            setSearchResults(results.filter(r => !existingIds.includes(r.id)));
        } catch (error) {
            console.error('Error searching vehicles:', error);
        } finally {
            setSearching(false);
        }
    };

    const handleAddVehicle = async (vehicle: Vehicle, userId: string) => {
        if (visitVehicles.some(v => v.vehicleId === vehicle.id)) {
            toast.warning('Veículo já adicionado a esta visita.');
            return;
        }

        try {
            setAddingVehicleId(vehicle.id);
            const discount = await loadVisitAdFactor(visitId, 'km');
            await dataService.addVehicleToOrderVisit(visitId, vehicle.id, userId, { discount });
            
            setAddingVehicleId(null);
            setSuccessVehicleId(vehicle.id);
            toast.success('Veículo adicionado!');

            setTimeout(() => {
                setSuccessVehicleId(null);
            }, 1500);

            // Removed premature close to allow adding multiple vehicles
            // setSearchTerm('');
            
            loadVehicles();
            if (onVisitRefresh) onVisitRefresh();
        } catch (error) {
            console.error('Error adding vehicle:', error);
            // Mostra o motivo real (ex.: sem internet / fila) em vez só do genérico
            const reason = error instanceof Error ? error.message : (error as any)?.message;
            toast.error(reason ? `Erro ao adicionar veículo: ${reason}` : 'Erro ao adicionar veículo', { duration: 8000 });
            setAddingVehicleId(null);
        }
    };

    const [vehicleToDelete, setVehicleToDelete] = useState<OrderVisitVehicle | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const handleRemoveVehicle = (vv: OrderVisitVehicle) => {
        setVehicleToDelete(vv);
    };

    const confirmRemoveVehicle = async () => {
        if (!vehicleToDelete) return;
        // Linhas de rateio (aluguel/despesas) são geradas pela apuração
        // mensal e nunca são removíveis aqui
        if (isRateioLine(vehicleToDelete.costType)) {
            setVehicleToDelete(null);
            return;
        }
        setIsDeleting(true);
        try {
            await dataService.removeVehicleFromOrderVisit(vehicleToDelete.id);
            toast.success('Veículo removido com sucesso!');
            // Update local state directly to feel instant, then load
            setVisitVehicles(prev => prev.filter(v => v.id !== vehicleToDelete.id));
            setVehicleToDelete(null);
            loadVehicles();
            if (onVisitRefresh) onVisitRefresh();
        } catch (error) {
            console.error('Error removing vehicle:', error);
            toast.error('Erro ao remover veículo');
        } finally {
            setIsDeleting(false);
        }
    };

    // Percurso alto: pede confirmação antes de gravar (alteração do início ou do fim).
    const [kmConfirm, setKmConfirm] = useState<{ id: string; type: KmType; plates: string; initial?: number; final?: number; jumpFrom?: number } | null>(null);
    /** Último Km gravado por registro: é o valor devolvido ao campo quando a alteração não é salva. */
    const savedKmRef = useRef<Record<string, Partial<Record<KmType, number>>>>({});

    /** Registros com consulta de faixa em andamento: Km somente leitura para não haver gravações cruzadas. */
    const [checkingKm, setCheckingKm] = useState<Record<string, boolean>>({});

    const setKmField = (id: string, type: KmType, value: number | undefined) => {
        const field = type === 'initial' ? 'recorderStart' : 'recorderEnd';
        setVisitVehicles(prev => prev.map(v => v.id === id ? { ...v, [field]: value } : v));
    };

    const restoreKm = (id: string, type: KmType) => setKmField(id, type, savedKmRef.current[id]?.[type]);

    const cancelKmConfirm = () => {
        if (!kmConfirm) return;
        restoreKm(kmConfirm.id, kmConfirm.type);
        setKmConfirm(null);
    };

    const setOdometerPhoto = (id: string, type: KmType, path: string | null, name: string | null) => {
        const prefix = type === 'initial' ? 'odometerStart' : 'odometerEnd';
        setVisitVehicles(prev => prev.map(v => v.id === id ? { ...v, [`${prefix}ImgPath`]: path, [`${prefix}ImgName`]: name } : v));
    };

    const handleUpdateKm = async (visitVehicleId: string, type: KmType, value: string, confirmed = false) => {
        const targetVehicle = visitVehicles.find(v => v.id === visitVehicleId);
        if (!targetVehicle) return;

        // Use null instead of undefined to explicitly clear DB field
        const numValue = value ? parseFloat(value) : null;
        const saved = savedKmRef.current[visitVehicleId]?.[type];
        // Nada mudou: não valida, não pergunta e não grava
        if (numValue === (saved ?? null)) return;

        if (numValue !== null) {
            // 0 no fim continua aceito (campo ainda não apurado)
            if (type === 'final' && numValue !== 0 && targetVehicle.recorderStart != null && numValue < targetVehicle.recorderStart) {
                toast.warning('Valor final menor que o inicial — mantido o valor anterior.');
                restoreKm(visitVehicleId, type);
                return;
            }
            if (type === 'initial' && targetVehicle.recorderEnd != null && targetVehicle.recorderEnd > 0 && numValue > targetVehicle.recorderEnd) {
                toast.warning('Aviso: Valor inicial maior que o final.');
            }
        }

        const newStart = type === 'initial' ? (numValue ?? undefined) : targetVehicle.recorderStart;
        const newEnd = type === 'final' ? (numValue ?? undefined) : targetVehicle.recorderEnd;

        if (!confirmed) {
            // Faixa livre? Sem internet (ou se a consulta falhar) quem decide é o banco, ao gravar.
            if (numValue !== null && navigator.onLine) {
                setCheckingKm(prev => ({ ...prev, [visitVehicleId]: true }));
                try {
                    const conflict = await dataService.findVehicleKmConflict(
                        targetVehicle.vehicleId, visitVehicleId, newStart ?? null, newEnd ?? null
                    );
                    if (conflict) {
                        toast.error(`Faixa ocupada: ${conflict.start.toLocaleString('pt-BR')}–${conflict.end.toLocaleString('pt-BR')} (visita ${conflict.visitMask}). Para mover o lançamento para outro trecho, apague o Fim antes.`);
                        restoreKm(visitVehicleId, type);
                        return;
                    }
                } catch (error) {
                    console.error('Error checking KM range:', error);
                } finally {
                    setCheckingKm(prev => ({ ...prev, [visitVehicleId]: false }));
                }
            }

            const lastKm = lastOdometers[visitVehicleId];
            const jumpFrom = type === 'initial' && isKmJump(newStart, lastKm) ? lastKm! : undefined;
            if (jumpFrom !== undefined || needsKmConfirmation(newStart, newEnd)) {
                setKmConfirm({ id: visitVehicleId, type, plates: targetVehicle.plates || '', initial: newStart, final: newEnd, jumpFrom });
                return;
            }
        }

        // Optimistic update for UI responsiveness
        savedKmRef.current[visitVehicleId] = { ...savedKmRef.current[visitVehicleId], [type]: numValue ?? undefined };
        setVisitVehicles(prev => prev.map(v => {
            if (v.id !== visitVehicleId) return v;
            // Recalculate total optimistically (só o campo alterado: o outro pode ter mudado durante a consulta)
            const next = { ...v, [type === 'initial' ? 'recorderStart' : 'recorderEnd']: numValue ?? undefined };
            const valueTotal = next.recorderStart != null && next.recorderEnd != null
                ? Math.max(0, next.recorderEnd - next.recorderStart) * (v.valueUnit || 0) * (v.discount ?? 1)
                : v.valueTotal;
            return { ...next, valueTotal };
        }));

        try {
            // Force cast to any to allow null until service is updated
            await dataService.updateVehicleKm(
                visitVehicleId,
                type === 'initial' ? (numValue as any) : undefined,
                type === 'final' ? (numValue as any) : undefined
            );
            if (onVisitRefresh) onVisitRefresh();
        } catch (error: any) {
            console.error('Error updating KM:', error);
            toast.error(`Erro ao salvar KM: ${error.message || 'Erro desconhecido'}`);
            // Devolve o valor original sem recarregar a lista
            savedKmRef.current[visitVehicleId] = { ...savedKmRef.current[visitVehicleId], [type]: saved };
            setVisitVehicles(prev => prev.map(v => v.id === visitVehicleId
                ? {
                    ...v,
                    [type === 'initial' ? 'recorderStart' : 'recorderEnd']: saved,
                    valueTotal: targetVehicle.valueTotal,
                }
                : v));
        }
    };

    const saveDiscount = async (vv: OrderVisitVehicle) => {
        const draft = adDrafts[vv.id];
        if (draft === undefined) return;
        const clearDraft = () => setAdDrafts(({ [vv.id]: _, ...rest }) => rest);
        const value = sanitizeCostNumber(draft, 4).value;
        const previous = vv.discount ?? 1;
        if (value === null || value <= 0 || value === previous) {
            clearDraft();
            return;
        }
        const apply = (discount: number, valueTotal?: number) =>
            setVisitVehicles(prev => prev.map(v => v.id === vv.id ? { ...v, discount, valueTotal } : v));
        const total = vv.recorderStart != null && vv.recorderEnd != null
            ? Math.max(0, vv.recorderEnd - vv.recorderStart) * (vv.valueUnit || 0) * value
            : vv.valueTotal;
        apply(value, total);
        clearDraft();
        try {
            await dataService.updateVehicleDiscount(vv.id, value);
            onVisitRefresh?.();
        } catch (error: any) {
            console.error('Error updating vehicle A/D:', error);
            toast.error(error?.message || 'Erro ao salvar o A/D');
            apply(previous, vv.valueTotal);
        }
    };

    // Get current user ID for adding vehicles
    const [currentUserId, setCurrentUserId] = useState<string>('');
    useEffect(() => {
        dataService.getCurrentUser().then(u => {
            if (u) setCurrentUserId(u.id);
        });
    }, []);

    if (loading) {
        return (
            <div className="flex justify-center p-8">
                <Loading size="sm" />
            </div>
        );
    }

    const count = visitVehicles.length;
    const sumTotal = (idle: boolean) => visitVehicles
        .filter(vv => isIdleLine(vv.costType) === idle)
        .reduce((sum, vv) => sum + (vv.valueTotal || 0), 0);
    const split = isEditable && !stacked;

    return (
        // Mesmo layout das abas Serviços e Materiais. Desktop (lg+): voltar e busca à esquerda,
        // resumo e veículos à direita. Mobile: empilhado — voltar, resumo, busca, lista.
        <div className={`flex flex-col gap-4 ${split ? 'lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-6 lg:items-start' : ''}`}>
            {onBack && (
                <Button
                    type="button"
                    variant="secondary"
                    onClick={onBack}
                    className={`self-start ${split ? 'lg:col-start-1 lg:row-start-1 lg:justify-self-start' : ''}`}
                >
                    <span className="material-symbols-outlined mr-1 text-base" aria-hidden="true">arrow_back</span>Voltar
                </Button>
            )}

            {/* Resumo */}
            <div className={`flex items-end justify-between gap-3 ${split ? 'lg:col-start-2 lg:row-start-1' : ''}`}>
                <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">
                    Veículos na visita ({count})
                </h3>
                {count > 0 && (
                    <div className="text-right">
                        <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Total</span>
                        <span className="text-xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{brl(sumTotal(false))}</span>
                        {visitVehicles.some(vv => isIdleLine(vv.costType)) && (
                            <span className="block text-xs font-bold text-amber-600 dark:text-amber-300">
                                Ociosidade (fora do total): {brl(sumTotal(true))}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {costsApproved && <CostsApprovedNotice items="veículos" />}

            {/* Busca na frota */}
            {isEditable && (
                <section
                    className={`space-y-2 ${split ? 'lg:col-start-1 lg:row-start-2 lg:sticky lg:top-0 lg:p-4 lg:rounded-2xl lg:border lg:border-slate-200 lg:dark:border-slate-800 lg:bg-white lg:dark:bg-slate-900/60' : ''}`}
                    aria-label="Frota"
                >
                    {split && (
                        <h3 className="hidden lg:block text-[11px] font-black text-slate-500 uppercase tracking-widest">
                            Frota
                        </h3>
                    )}
                    <SearchInput
                        inputMode="search"
                        aria-label="Buscar placa ou modelo..."
                        placeholder="Buscar placa ou modelo..."
                        value={searchTerm}
                        onChange={(e) => handleSearch(e.target.value)}
                        onClear={() => handleSearch('')}
                        className="text-base"
                    />

                    {searching && (
                        <div className="p-4 text-center text-slate-400 text-xs font-bold">
                            BUSCANDO...
                        </div>
                    )}

                    {!searching && searchTerm.length >= 2 && searchResults.length === 0 && (
                        <div className="p-4 text-center text-slate-400 text-xs font-bold">
                            NENHUM VEÍCULO ENCONTRADO
                        </div>
                    )}

                    <div className={`mt-2 max-h-60 ${stacked ? '' : 'lg:max-h-[calc(100vh-18rem)]'} overflow-y-auto space-y-2`}>
                        {searchResults.filter(vehicle => !visitVehicles.some(vv => vv.vehicleId === vehicle.id)).map(vehicle => (
                            <div key={vehicle.id} className="flex items-center justify-between p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-100 dark:border-white/5 shadow-sm">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 bg-indigo-50 dark:bg-indigo-500/10 rounded-lg flex items-center justify-center text-indigo-500">
                                        <span className="material-symbols-outlined">directions_car</span>
                                    </div>
                                    <div>
                                        <p className="font-bold text-slate-900 dark:text-white text-sm leading-tight">
                                            {vehicle.plates}
                                        </p>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                                            {vehicle.model} {vehicle.brand ? `- ${vehicle.brand}` : ''}
                                        </p>
                                    </div>
                                </div>
                                <ButtonNew
                                    isLoading={addingVehicleId === vehicle.id}
                                    isSuccess={successVehicleId === vehicle.id}
                                    onClick={() => handleAddVehicle(vehicle, currentUserId)}
                                />
                            </div>
                        ))}
                    </div>

                </section>
            )}

            {/* List */}
            <div className={`grid gap-4 content-start min-w-0 ${split ? 'lg:col-start-2 lg:row-start-2' : ''}`}>
                {visitVehicles.length === 0 && (
                    <div className="text-center py-8 opacity-50">
                        <span className="material-symbols-outlined text-4xl mb-2">no_crash</span>
                        <p className="text-xs font-bold uppercase tracking-widest">Nenhum veículo associado</p>
                    </div>
                )}

                {visitVehicles.map(vv => (
                    <Card key={vv.id} className="p-4 bg-white dark:bg-slate-900 border border-slate-100 dark:border-white/5 rounded-2xl! shadow-sm overflow-hidden">
                        <div className="flex items-start justify-between mb-4">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 bg-blue-500/10 dark:bg-blue-500/20 rounded-2xl flex items-center justify-center text-blue-600 dark:text-blue-400">
                                    <span className="material-symbols-outlined text-2xl">directions_car</span>
                                </div>
                                <div>
                                    <h4 className="text-lg font-black text-slate-900 dark:text-white leading-none">
                                        {vv.plates} <span className="text-[10px] font-normal text-slate-300 dark:text-slate-700">#{vv.id}</span>
                                    </h4>
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wide mt-1">
                                        {vv.model}
                                    </p>
                                </div>
                            </div>

                            {isEditable && !isRateioLine(vv.costType) && (
                                <ButtonDelete
                                    onClick={() => handleRemoveVehicle(vv)}
                                    icon="delete"
                                />
                            )}
                        </div>

                        {isIdleLine(vv.costType) ? (
                            /* Registro de ociosidade: somente leitura, fora do total */
                            <div className="bg-amber-50 dark:bg-amber-900/20 p-3 rounded-xl border border-amber-200 dark:border-amber-800/40">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-black text-amber-600 dark:text-amber-300 uppercase tracking-widest flex items-center gap-1">
                                        <span className="material-symbols-outlined text-sm">bedtime</span>
                                        Parado — Ociosidade
                                    </span>
                                    <span className="text-[10px] font-bold text-amber-600 dark:text-amber-300">
                                        {vv.createdAt ? competenceLabel(vv.createdAt.slice(0, 7)) : ''}
                                    </span>
                                </div>
                                <div className="mt-2 flex items-end justify-between gap-2">
                                    <p className="text-[11px] font-medium text-amber-700/80 dark:text-amber-200/70 leading-snug">
                                        Fora do total da visita. Entra na apuração da competência.
                                    </p>
                                    <span className="text-lg font-black text-amber-600 dark:text-amber-300 whitespace-nowrap">
                                        {vv.valueTotal ? `R$ ${vv.valueTotal.toFixed(2)}` : 'R$ 0,00'}
                                    </span>
                                </div>
                            </div>
                        ) : isRateioLine(vv.costType) ? (
                            /* Linha de rateio: somente leitura (gerada pela apuração mensal) */
                            <div className="grid grid-cols-2 gap-4">
                                <div className="flex flex-col bg-slate-50 dark:bg-black/20 p-3 rounded-xl border border-slate-100 dark:border-white/5">
                                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                                        KM INICIAL
                                    </label>
                                    <span className="text-lg font-bold text-slate-700 dark:text-white">
                                        {vv.recorderStart != null ? vv.recorderStart.toLocaleString('pt-BR') : '—'}
                                    </span>
                                    <div className="mt-auto">
                                        <OdometerPhotoField visitVehicleId={vv.id} type="initial" path={vv.odometerStartImgPath} name={vv.odometerStartImgName} />
                                    </div>
                                </div>

                                <div className="flex flex-col bg-slate-50 dark:bg-black/20 p-3 rounded-xl border border-slate-100 dark:border-white/5">
                                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                                        KM FINAL
                                    </label>
                                    <span className="text-lg font-bold text-slate-700 dark:text-white">
                                        {vv.recorderEnd != null ? vv.recorderEnd.toLocaleString('pt-BR') : '—'}
                                    </span>
                                    <div className="mt-auto">
                                        <OdometerPhotoField visitVehicleId={vv.id} type="final" path={vv.odometerEndImgPath} name={vv.odometerEndImgName} />
                                    </div>
                                </div>
                            </div>
                        ) : (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="flex flex-col bg-slate-50 dark:bg-black/20 p-3 rounded-xl border border-slate-100 dark:border-white/5">
                                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                                    INÍCIO
                                </label>
                                <div className="relative">
                                    <input aria-label="INÍCIO"
                                        type="number"
                                        inputMode="numeric"
                                        placeholder="0"
                                        disabled={!isEditable}
                                        readOnly={!!checkingKm[vv.id]}
                                        value={vv.recorderStart ?? ''}
                                        onBlur={(e) => handleUpdateKm(vv.id, 'initial', e.target.value)}
                                        onChange={(e) => {
                                            // Optional: Local state update only if needed for smooth typing, 
                                            // but optimistic update above handles it via prop passed back?
                                            // Actually with current optimistic logic we need onChange to trigger state update 
                                            // BUT input value is bound to visitVehicles state.
                                            // So we need to update state on change too or use uncontrolled input.
                                            // Let's rely on onBlur for API and simple onChange for local state.
                                            const val = e.target.value;
                                            setVisitVehicles(prev => prev.map(item => item.id === vv.id ? { ...item, recorderStart: val ? parseFloat(val) : undefined } : item));
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.currentTarget.blur();
                                            }
                                        }}
                                        className="w-full bg-transparent text-lg font-bold text-slate-700 dark:text-white focus:outline-none p-0 border-none truncate"
                                    />
                                    <span className="text-xs font-bold text-slate-400 absolute right-0 top-1.5 pointer-events-none">{vv.unit || 'KM'}</span>
                                </div>
                                {lastOdometers[vv.id] != null && (
                                    <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5 leading-snug">
                                        Maior Km final registrado: <span className="font-bold">{lastOdometers[vv.id]!.toLocaleString('pt-BR')}</span>
                                    </p>
                                )}
                                <div className="mt-auto">
                                    <OdometerPhotoField
                                        visitVehicleId={vv.id}
                                        type="initial"
                                        path={vv.odometerStartImgPath}
                                        name={vv.odometerStartImgName}
                                        isEditable={isEditable}
                                        onChange={(path, name) => setOdometerPhoto(vv.id, 'initial', path, name)}
                                        currentKm={savedKmRef.current[vv.id]?.initial}
                                        onUseKm={isKmUnit(vv.unit) ? km => handleUpdateKm(vv.id, 'initial', String(km)) : undefined}
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col bg-slate-50 dark:bg-black/20 p-3 rounded-xl border border-slate-100 dark:border-white/5">
                                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                                    FIM
                                </label>
                                <div className="relative">
                                    <input aria-label="FIM"
                                        type="number"
                                        inputMode="numeric"
                                        placeholder="0"
                                        disabled={!isEditable}
                                        readOnly={!!checkingKm[vv.id]}
                                        value={vv.recorderEnd ?? ''}
                                        onBlur={(e) => handleUpdateKm(vv.id, 'final', e.target.value)}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setVisitVehicles(prev => prev.map(item => item.id === vv.id ? { ...item, recorderEnd: val ? parseFloat(val) : undefined } : item));
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.currentTarget.blur();
                                            }
                                        }}
                                        className="w-full bg-transparent text-lg font-bold text-slate-700 dark:text-white focus:outline-none p-0 border-none truncate"
                                    />
                                    <span className="text-xs font-bold text-slate-400 absolute right-0 top-1.5 pointer-events-none">{vv.unit || 'KM'}</span>
                                </div>
                                {!initialPhotoOnly && (
                                    <div className="mt-auto">
                                        <OdometerPhotoField
                                            visitVehicleId={vv.id}
                                            type="final"
                                            path={vv.odometerEndImgPath}
                                            name={vv.odometerEndImgName}
                                            isEditable={isEditable}
                                            onChange={(path, name) => setOdometerPhoto(vv.id, 'final', path, name)}
                                            currentKm={savedKmRef.current[vv.id]?.final}
                                            onUseKm={isKmUnit(vv.unit) ? km => handleUpdateKm(vv.id, 'final', String(km)) : undefined}
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                        )}

                        {/* A/D só na linha de Km rodado */}
                        {(vv.costType || 'odometer') === 'odometer' && (
                            <div className="mt-3 ml-auto max-w-[10rem]" title={AD_TOOLTIP}>
                                <NumberInput
                                    label="A / D (fator)"
                                    value={adDrafts[vv.id] ?? String(vv.discount ?? 1).replace('.', ',')}
                                    disabled={!isEditable || !canEditCosts}
                                    onChange={(t) => setAdDrafts(prev => ({ ...prev, [vv.id]: sanitizeCostNumber(t, 4).display }))}
                                    onBlur={() => saveDiscount(vv)}
                                />
                                <AdjustHint factor={vv.discount} />
                            </div>
                        )}

                        {/* Registrar ociosidade: veículo parado com contrato só-aluguel e sem Km */}
                        {isEditable && !isRateioLine(vv.costType) && !isIdleLine(vv.costType)
                            && isRentalOnlyContract(rentalContracts[vv.vehicleId])
                            && (vv.recorderStart == null || vv.recorderEnd == null) && (
                            <div className="mt-3">
                                {idleTargetId !== vv.id ? (
                                    <button
                                        onClick={() => openIdleForm(vv)}
                                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">bedtime</span>
                                        Registrar ociosidade
                                    </button>
                                ) : (
                                    <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800/40 p-3 space-y-3">
                                        <p className="text-[10px] font-black text-amber-600 dark:text-amber-300 uppercase tracking-widest">
                                            Ociosidade — {vv.plates}
                                        </p>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                                                    Competência
                                                </label>
                                                <input aria-label="Competência"
                                                    type="month"
                                                    value={idleMonth}
                                                    onChange={(e) => setIdleMonth(e.target.value)}
                                                    className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-bold text-slate-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                                />
                                                <p className="text-[10px] text-slate-400 mt-1">
                                                    Conta no último dia do mês escolhido.
                                                </p>
                                            </div>
                                            <div>
                                                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                                                    Aluguel (R$)
                                                </label>
                                                <input aria-label="Aluguel (R$)"
                                                    disabled={!canEditCosts}
                                                    type="number"
                                                    inputMode="decimal"
                                                    placeholder="0,00"
                                                    value={idleValue}
                                                    onChange={(e) => setIdleValue(e.target.value)}
                                                    className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-bold text-slate-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                                />
                                            </div>
                                        </div>
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => setIdleTargetId(null)}
                                                disabled={idleSaving}
                                                className="flex-1 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 transition-colors disabled:opacity-50"
                                            >
                                                Cancelar
                                            </button>
                                            <button
                                                onClick={confirmIdleRecord}
                                                disabled={idleSaving}
                                                className="flex-1 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-amber-500 text-white hover:bg-amber-600 transition-colors disabled:opacity-50"
                                            >
                                                {idleSaving ? 'Salvando...' : 'Confirmar'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}


                        {/* Mileage Calc Display */}
                        {vv.recorderEnd != null && vv.recorderStart != null && vv.recorderEnd > vv.recorderStart && (
                            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/5 grid grid-cols-2 gap-4">
                                {/* DIFERENÇA - Esquerda */}
                                <div className="text-left">
                                    <span className="text-[10px] font-bold text-slate-400 block mb-1">DIFERENÇA</span>
                                    <span className="text-lg font-black text-emerald-500 block leading-none">
                                        {(vv.recorderEnd - vv.recorderStart).toFixed(1)}
                                    </span>
                                    {vv.valueUnit != null && (
                                        <span
                                            className="text-[10px] font-medium text-slate-400 mt-1 block"
                                            title="R$/km do contrato de R$/km vigente na data do lançamento (Apuração > Contratos de R$/km). Sem contrato vigente, salvar o Km é bloqueado."
                                        >
                                            x R$ {vv.valueUnit.toFixed(2)} / km
                                        </span>
                                    )}
                                </div>

                                {/* VALOR - Direita */}
                                <div className="text-right">
                                    <span className="text-[10px] font-bold text-slate-400 block mb-1">VALOR</span>
                                    <span className="text-lg font-black text-blue-500">
                                        {vv.valueTotal ? `R$ ${vv.valueTotal.toFixed(2)}` : 'R$ 0,00'}
                                    </span>
                                </div>
                            </div>
                        )}

                    </Card>
                ))}
            </div>
            {/* Confirmação do percurso alto ou do salto de odômetro */}
            <AlertModal
                isOpen={!!kmConfirm}
                onClose={cancelKmConfirm}
                icon="speed"
                iconClassName="text-amber-500"
                iconBgClassName="bg-amber-50 dark:bg-amber-900/20"
                iconRingClassName="ring-amber-50/50 dark:ring-amber-900/10"
                title="Confirmar quilometragem"
                description={kmConfirm ? (
                    <>
                        Confira os valores{kmConfirm.plates ? <> do veículo <strong>{kmConfirm.plates}</strong></> : null}:
                        {kmConfirm.initial != null && <><br />Início: <strong>{kmConfirm.initial.toLocaleString('pt-BR')} km</strong></>}
                        {!!kmConfirm.final && <><br />Fim: <strong>{kmConfirm.final.toLocaleString('pt-BR')} km</strong></>}
                        {kmConfirm.initial != null && !!kmConfirm.final && <><br />Diferença: <strong>{(kmConfirm.final - kmConfirm.initial).toLocaleString('pt-BR')} km</strong></>}
                        {kmConfirm.jumpFrom !== undefined && (
                            <><br />Início {kmConfirm.initial!.toLocaleString('pt-BR')} está {(kmConfirm.initial! - kmConfirm.jumpFrom).toLocaleString('pt-BR')} km acima do maior registrado ({kmConfirm.jumpFrom.toLocaleString('pt-BR')}). Confirmar?</>
                        )}
                    </>
                ) : undefined}
                primaryAction={{
                    label: 'Confirmar',
                    variant: 'primary',
                    onClick: () => {
                        if (!kmConfirm) return;
                        const { id, type, initial, final } = kmConfirm;
                        setKmConfirm(null);
                        void handleUpdateKm(id, type, String((type === 'initial' ? initial : final) ?? ''), true);
                    },
                }}
                secondaryAction={{ label: 'Corrigir', onClick: cancelKmConfirm }}
            />

            {/* Modal de Exclusão */}
            <ConfirmDeleteModal
                isOpen={!!vehicleToDelete}
                onClose={() => setVehicleToDelete(null)}
                onConfirm={confirmRemoveVehicle}
                title="Remover Veículo"
                description={
                    vehicleToDelete ? (
                        <>
                            Confirma a exclusão do veículo <strong className="text-slate-700 dark:text-slate-200">{vehicleToDelete.plates}</strong>?
                        </>
                    ) : undefined
                }
                isLoading={isDeleting}
            />
        </div>
    );
};
