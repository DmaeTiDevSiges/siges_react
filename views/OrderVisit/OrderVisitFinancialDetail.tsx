import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { VisitMaterialOrigins } from '../../components/ordersVisits/ordersVisitsCosts/VisitMaterialOrigins';
import { formatDateInBrazil } from '../../utils/formatters';

import { OrderVisit, User } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { isFinancialApprovalEnabled, isVehicleRentalEnabled, type VisitCostsStatus } from '../../features';
import { dataService } from '../../services/dataService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { Modal } from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/Textarea';
import { Button } from '../../components/ui/Button';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';

interface OrderVisitFinancialDetailProps {
    visit: OrderVisit;
    onVisitUpdated?: () => void;
    /** Indica se o usuário atual pode aprovar financeiramente (contratante/gestor do contrato) */
    isApprover?: boolean;
    currentUser?: User | null;
}

export const OrderVisitFinancialDetail: React.FC<OrderVisitFinancialDetailProps> = ({ visit, onVisitUpdated, isApprover = false, currentUser }) => {
    const { canView } = usePermissions();
    const [isLoading, setIsLoading] = useState(false);
    const [showZeroCostModal, setShowZeroCostModal] = useState(false);
    const [showApproveModal, setShowApproveModal] = useState(false);
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [rejectionReason, setRejectionReason] = useState('');
    const [showRevertModal, setShowRevertModal] = useState(false);
    const [revertReason, setRevertReason] = useState('');
    const { isConnected } = useNetworkStatus();

    const costsStatus = visit.ovCostsStatus as VisitCostsStatus | null;

    // Subdivisão do card Transporte: Km (odômetro) × Rateio R$/km ×
    // Rateio de Aluguel × Rateio de Despesas. A ociosidade ('idle') tem
    // linha própria. A soma total vem de visit.vehiclesValue.
    const [vehicleSplit, setVehicleSplit] = useState<{ km: number; rate: number; rental: number; variable: number; idle: number } | null>(null);

    useEffect(() => {
        if (!isVehicleRentalEnabled() || !visit.id) {
            setVehicleSplit(null);
            return;
        }
        let cancelled = false;
        dataService.getOrderVisitVehicles(visit.id)
            .then(rows => {
                if (cancelled) return;
                const km = rows
                    .filter(r => r.costType === 'odometer')
                    .reduce((sum, r) => sum + (r.valueTotal || 0), 0);
                // Linha de Km convertida para o componente R$/km
                const rate = rows
                    .filter(r => r.costType === 'rate')
                    .reduce((sum, r) => sum + (r.valueTotal || 0), 0);
                const rental = rows
                    .filter(r => r.costType === 'rental')
                    .reduce((sum, r) => sum + (r.valueTotal || 0), 0);
                const variable = rows
                    .filter(r => r.costType === 'variable')
                    .reduce((sum, r) => sum + (r.valueTotal || 0), 0);
                // Ociosidade do veículo parado (compõe o total da visita)
                const idle = rows
                    .filter(r => r.costType === 'idle')
                    .reduce((sum, r) => sum + (r.valueTotal || 0), 0);
                setVehicleSplit({ km, rate, rental, variable, idle });
            })
            .catch(error => {
                console.error('Error loading transport split:', error);
            });
        return () => { cancelled = true; };
    }, [visit.id, visit.vehiclesValue]);

    // Transporte pendente: rateio de aluguel/despesas ainda não injetado na
    // visita (período da competência não alocado). Estimativa vem do RPC de
    // detalhe (mesmo da tela SIMULAR). Consultado quando o financeiro está em
    // análise ou já aprovado (para o delta pós-aprovação).
    const [vehiclePending, setVehiclePending] = useState<{ pending: boolean; estimated: number } | null>(null);

    useEffect(() => {
        if (!isVehicleRentalEnabled() || !visit.id) {
            setVehiclePending(null);
            return;
        }
        const status = visit.ovCostsStatus;
        if (status !== 'waiting' && status !== 'approved') {
            setVehiclePending(null);
            return;
        }
        let cancelled = false;
        dataService.getVisitVehiclePending(visit.id)
            .then(res => {
                if (!cancelled) setVehiclePending(res);
            })
            .catch(error => {
                console.error('Error loading transport pending:', error);
            });
        return () => { cancelled = true; };
    }, [visit.id, visit.ovCostsStatus]);

    const items = [
        {
            label: 'Serviços',
            value: visit.servicesValue || 0,
            icon: 'construction',
            color: 'text-indigo-500',
            bgColor: 'bg-indigo-500/10'
        },
        {
            label: 'Materiais',
            value: visit.materialsValue || 0,
            icon: 'inventory_2',
            color: 'text-amber-500',
            bgColor: 'bg-amber-500/10'
        },
        {
            label: 'Transporte',
            value: visit.vehiclesValue || 0,
            icon: 'local_shipping',
            color: 'text-emerald-500',
            bgColor: 'bg-emerald-500/10'
        }
    ];

    // Quem envia custos (contratada): visita aprovada tecnicamente e custos ainda não enviados ou rejeitados
    // Botão "Enviar/Reenviar para Análise" aparece quando costsStatus é null, pending ou rejected
    const canSubmitCosts = isFinancialApprovalEnabled() && 
                            canView('orders_visits_costs') &&
                            visit.ovProcessingId === 5 && 
                            (costsStatus === null || costsStatus === 'pending' || costsStatus === 'rejected');
    // Quem já enviou e está aguardando a aprovação da contratante (não é aprovador)
    const isAwaitingApproval = isFinancialApprovalEnabled() && 
                                costsStatus === 'waiting' &&
                                !isApprover;
    // Quem pode aprovar financeiramente (contratante): apenas quando waiting
    const canApproveFinancial = isFinancialApprovalEnabled() && 
                                costsStatus === 'waiting' &&
                                isApprover;

    const totalValue = (visit.servicesValue || 0) + (visit.materialsValue || 0) + (visit.vehiclesValue || 0);
    const isRejected = isFinancialApprovalEnabled() && costsStatus === 'rejected';

    // Estorno da aprovação: mesmos que aprovam; nunca em visita arquivada.
    const canRevertFinancial = isFinancialApprovalEnabled() &&
                               costsStatus === 'approved' &&
                               isApprover &&
                               !visit.isFiled;
    const { data: hasLinkedInvoice = false } = useQuery({
        queryKey: ['orders_visits_service_invoices_linked', visit.id],
        queryFn: () => dataService.hasVisitServiceInvoiceLinked(visit.id),
        enabled: canRevertFinancial && !!visit.id,
    });
    // Rejeição vinda de estorno: a função grava o mesmo instante nos dois campos.
    const { data: costsRevert = null } = useQuery({
        queryKey: ['orders_visits_costs_revert', visit.id],
        queryFn: () => dataService.getVisitCostsRevert(visit.id),
        enabled: isRejected && !!visit.id,
    });
    const isRevertRejection = !!costsRevert && !!visit.ovCostsRejectedAt &&
        new Date(costsRevert.revertedAt).getTime() === new Date(visit.ovCostsRejectedAt).getTime();

    // Visita com transporte envolvido: valor total > 0 ou linhas de transporte lançadas
    const hasVehicle = (visit.vehiclesValue || 0) > 0 ||
        (!!vehicleSplit &&
            (vehicleSplit.km + vehicleSplit.rate + vehicleSplit.rental + vehicleSplit.variable + vehicleSplit.idle) > 0);

    const handleSubmitCosts = async () => {
        if (!visit.id) return;
        
        // Sempre abre modal de confirmação
        setShowZeroCostModal(true);
    };

    const confirmSubmitCosts = async () => {
        if (!visit.id || !currentUser?.id) return;
        
        setShowZeroCostModal(false);
        setIsLoading(true);
        try {
            await dataService.submitVisitCosts(visit.id, currentUser.id);
            onVisitUpdated?.();
        } catch (error: any) {
            console.error('Error submitting costs:', error);
            const msg = error?.message || error?.details || JSON.stringify(error);
            alert(`Erro ao enviar custos: ${msg}`);
        } finally {
            setIsLoading(false);
        }
    };

    const handleApproveFinancial = async () => {
        if (!visit.id || !currentUser?.id) return;

        setShowApproveModal(false);
        setIsLoading(true);
        try {
            await dataService.approveVisitFinancial(visit.id, currentUser.id, {
                total: totalValue,
                services: visit.servicesValue || 0,
                materials: visit.materialsValue || 0,
                vehicles: visit.vehiclesValue || 0,
                vehiclePending: vehiclePending?.pending || false,
                vehicleEstimated: vehiclePending?.pending ? vehiclePending.estimated : null
            });
            onVisitUpdated?.();
        } catch (error) {
            console.error('Error approving financial:', error);
            alert('Erro ao aprovar financeiramente. Tente novamente.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleRejectFinancial = async () => {
        if (!visit.id || !rejectionReason.trim() || !currentUser?.id) return;
        
        setIsLoading(true);
        try {
            await dataService.rejectVisitFinancial(visit.id, currentUser.id, rejectionReason);
            setShowRejectModal(false);
            setRejectionReason('');
            onVisitUpdated?.();
        } catch (error) {
            console.error('Error rejecting financial:', error);
            alert('Erro ao rejeitar custos. Tente novamente.');
        } finally {
            setIsLoading(false);
        }
    };

    const closeRevertModal = () => {
        setShowRevertModal(false);
        setRevertReason('');
    };

    const handleRevertFinancial = async () => {
        if (!visit.id || !revertReason.trim()) return;

        setIsLoading(true);
        try {
            await dataService.revertVisitFinancialApproval(visit.id, revertReason.trim());
            closeRevertModal();
            onVisitUpdated?.();
        } catch (error) {
            console.error('Error reverting financial approval:', error);
            alert(error instanceof Error && error.message ? error.message : 'Erro ao estornar a aprovação. Tente novamente.');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Total Highlight */}
            <div className={`rounded-2xl p-8 text-white shadow-xl relative overflow-hidden transition-all duration-300 ${
                isRejected
                    ? 'bg-red-600 dark:bg-red-600 shadow-red-600/30'
                    : 'bg-slate-900 dark:bg-indigo-600 shadow-indigo-500/20'
            }`}>
                <div className="relative z-10 text-center">
                    <p className={`text-xs font-black uppercase tracking-[0.2em] mb-2 ${
                        isRejected ? 'text-red-100' : 'text-indigo-200 dark:text-indigo-100'
                    }`}>
                        Total Geral da Visita
                    </p>
                    <h2 className="text-4xl font-black mb-4">
                        {formatCurrency(visit.totalValue || 0)}
                    </h2>

                    {isFinancialApprovalEnabled() && canSubmitCosts && (
                        <button
                            onClick={handleSubmitCosts}
                            disabled={isLoading}
                            className={`w-full px-4 py-3 font-bold rounded-xl transition-all shadow-md active:scale-95 text-sm mt-2 ${
                                isRejected
                                    ? 'bg-white text-red-600 hover:bg-red-50 disabled:bg-white/50'
                                    : 'bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white'
                            }`}
                        >
                            {isLoading ? 'Enviando...' : (costsStatus === 'rejected' ? 'Reenviar para Análise' : 'Enviar para Análise')}
                        </button>
                    )}

                    {isAwaitingApproval && (
                        <button
                            disabled
                            className="w-full px-4 py-3 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium rounded-xl cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            <span className="material-symbols-outlined text-lg animate-pulse">hourglass_top</span>
                            Aguardando Aprovação
                        </button>
                    )}

                    {canApproveFinancial && (
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowRejectModal(true)}
                                disabled={isLoading}
                                className="flex-1 px-4 py-3 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white font-medium rounded-xl transition-colors"
                            >
                                REJEITAR
                            </button>
                            <button
                                onClick={() => setShowApproveModal(true)}
                                disabled={isLoading}
                                className="flex-1 px-4 py-3 bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white font-medium rounded-xl transition-colors"
                            >
                                {isLoading ? 'Processando...' : 'APROVAR'}
                            </button>
                        </div>
                    )}

                    {isFinancialApprovalEnabled() && costsStatus === 'approved' && visit.ovCostsApprovedAt && (
                        <div className="mt-2 space-y-1">
                            <p className="text-indigo-200 dark:text-indigo-100 text-xs font-medium">
                                Aprovado por {visit.ovCostsApprovedUserNameShort || '...'} em {formatDateInBrazil(visit.ovCostsApprovedAt, 'date', 'pt-BR')} {formatDateInBrazil(visit.ovCostsApprovedAt, 'time', 'pt-BR', { hour: '2-digit', minute: '2-digit' })}h
                            </p>
                            {visit.ovCostsApprovedTotal != null && (() => {
                                const approvedTotal = Number(visit.ovCostsApprovedTotal);
                                const delta = totalValue - approvedTotal;
                                if (Math.abs(delta) < 0.01) return null;
                                return (
                                    <p className="text-amber-300 text-xs font-bold">
                                        Valor aprovado: {formatCurrency(approvedTotal)}
                                        {' — '}{delta > 0 ? '+' : ''}{formatCurrency(delta)} após rateio de transporte
                                    </p>
                                );
                            })()}
                            {canRevertFinancial && (
                                <div className="pt-3 space-y-1.5">
                                    <Button
                                        variant="danger"
                                        fullWidth
                                        onClick={() => setShowRevertModal(true)}
                                        disabled={isLoading || hasLinkedInvoice || !isConnected}
                                    >
                                        Estornar aprovação
                                    </Button>
                                    {hasLinkedInvoice && (
                                        <p className="text-amber-300 text-xs font-medium">
                                            Há nota fiscal vinculada a serviço desta visita: desvincule a nota para estornar.
                                        </p>
                                    )}
                                    {!isConnected && (
                                        <p className="text-amber-300 text-xs font-medium">Estorno só com internet.</p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {isRejected && (
                        <div className="mt-4 flex flex-col items-center gap-2.5">
                            {visit.ovCostsRejectionReason && (
                                <div className="w-full bg-black/20 backdrop-blur-md rounded-xl p-3.5 border border-white/10 text-left">
                                    <div className="flex items-center gap-1.5 text-white/90 text-[11px] font-black uppercase tracking-wider mb-1">
                                        <span className="material-symbols-outlined text-[16px]">error</span>
                                        <span>{isRevertRejection ? 'Motivo do estorno:' : 'Motivo da Rejeição:'}</span>
                                    </div>
                                    <p className="text-sm font-semibold text-white leading-relaxed break-words">
                                        {visit.ovCostsRejectionReason}
                                    </p>
                                </div>
                            )}
                            {visit.ovCostsRejectedAt && (
                                <p className="text-white/80 text-xs font-medium">
                                    {isRevertRejection ? 'Aprovação estornada por' : 'Rejeitado por'} <span className="font-bold">{visit.ovCostsRejectedUserNameShort || '...'}</span> em {formatDateInBrazil(visit.ovCostsRejectedAt, 'date', 'pt-BR')} {formatDateInBrazil(visit.ovCostsRejectedAt, 'time', 'pt-BR', { hour: '2-digit', minute: '2-digit' })}h
                                </p>
                            )}
                        </div>
                    )}
                </div>

                {/* Decorative background elements */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -mr-16 -mt-16 blur-3xl" />
                <div className={`absolute bottom-0 left-0 w-32 h-32 rounded-full -ml-16 -mb-16 blur-3xl ${
                    isRejected ? 'bg-red-400/20' : 'bg-indigo-500/20'
                }`} />
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 gap-4">
                {items.map((item, index) => {
                    // Subdivisão Km × Rateio R$/km × Rateio Aluguel × Despesas,
                    // exibida abaixo do valor em fontes menores. A ociosidade
                    // aparece em linha própria.
                    const splitLines = item.label === 'Transporte' && vehicleSplit
                        ? [
                            { label: 'Km', value: vehicleSplit.km, cls: 'text-slate-500 dark:text-slate-400', dot: 'bg-slate-400' },
                            { label: 'Rateio R$/km', value: vehicleSplit.rate, cls: 'text-blue-500 dark:text-blue-400', dot: 'bg-blue-500' },
                            { label: 'Rateio Aluguel', value: vehicleSplit.rental, cls: 'text-indigo-500 dark:text-indigo-400', dot: 'bg-indigo-500' },
                            { label: 'Rateio Despesas', value: vehicleSplit.variable, cls: 'text-amber-500 dark:text-amber-400', dot: 'bg-amber-500' }
                        ].filter(line => line.value > 0)
                        : [];
                    const idleLine = item.label === 'Transporte' && vehicleSplit && vehicleSplit.idle > 0
                        ? { label: 'Ociosidade', value: vehicleSplit.idle }
                        : null;
                    const hasSplit = splitLines.length > 0 || !!idleLine;
                    return (
                        <div
                            key={index}
                            className={`bg-white dark:bg-slate-900 rounded-2xl px-6 border border-slate-100 dark:border-white/5 flex items-center shadow-sm ${hasSplit ? 'min-h-[80px] py-3' : 'h-[80px]'
                                }`}
                        >
                            <div className="flex items-center gap-4">
                                <div className={`${item.bgColor} ${item.color} w-12 h-12 rounded-2xl flex items-center justify-center`}>
                                    <span className="material-symbols-outlined text-2xl">{item.icon}</span>
                                </div>
                                <div>
                                    <p className="text-slate-500 dark:text-slate-400 text-xs font-black uppercase tracking-widest mb-0.5">
                                        {item.label}
                                    </p>
                                    <p className="text-slate-900 dark:text-white text-lg font-black">
                                        {formatCurrency(item.value)}
                                    </p>

                                    {hasSplit && (
                                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                                            {splitLines.map(line => (
                                                <p
                                                    key={line.label}
                                                    className={`flex items-center gap-1.5 text-[10px] font-bold ${line.cls}`}
                                                >
                                                    <span className={`w-1.5 h-1.5 rounded-full ${line.dot}`} />
                                                    {line.label} · {formatCurrency(line.value)}
                                                </p>
                                            ))}
                                            {idleLine && (
                                                <p className="flex items-center gap-1.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                    {idleLine.label} · {formatCurrency(idleLine.value)}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Aviso: transporte envolvido — custo definido após despesas variáveis */}
            {hasVehicle && (
                <div className="bg-amber-50 dark:bg-amber-500/5 rounded-2xl p-4 flex gap-4 items-start border border-amber-100/60 dark:border-amber-500/10">
                    <div className="w-8 h-8 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-500 shrink-0 mt-0.5">
                        <span className="material-symbols-outlined text-lg">local_shipping</span>
                    </div>
                    <div>
                        <p className="text-[10px] uppercase font-black text-amber-600 dark:text-amber-400 tracking-widest mb-1">Atenção</p>
                        {vehiclePending?.pending ? (
                            <>
                                <p className="text-amber-900/80 dark:text-amber-200/60 text-[13px] font-medium leading-relaxed">
                                    O <strong>rateio de transporte (aluguel/despesas)</strong> desta visita ainda não foi
                                    definido. O valor total pode aumentar após a alocação da competência.
                                </p>
                                <p className="text-amber-900/90 dark:text-amber-200/80 text-[13px] font-bold mt-1.5">
                                    Estimativa do rateio: {formatCurrency(vehiclePending.estimated)}
                                </p>
                            </>
                        ) : (
                            <p className="text-amber-900/80 dark:text-amber-200/60 text-[13px] font-medium leading-relaxed">
                                Esta visita possui <strong>transporte</strong> envolvido. O custo do transporte será definido
                                somente após a confirmação de <strong>todos os dados de despesas variáveis</strong>.
                            </p>
                        )}
                    </div>
                </div>
            )}

            {(visit.materialsValue || 0) > 0 && <VisitMaterialOrigins visitId={String(visit.id)} />}

            {/* Info Message */}
            <div className="bg-indigo-50 dark:bg-indigo-500/5 rounded-2xl p-4 flex gap-4 items-start border border-indigo-100/50 dark:border-indigo-500/10">
                <div className="w-8 h-8 rounded-full bg-indigo-500/10 flex items-center justify-center text-indigo-500 shrink-0 mt-0.5">
                    <span className="material-symbols-outlined text-lg">receipt_long</span>
                </div>
                <p className="text-indigo-900/70 dark:text-indigo-200/50 text-[13px] font-medium leading-relaxed">
                    Os valores acima representam o consolidado de todos os lançamentos realizados nesta visita.
                    Para detalhes, consulte as abas de <strong>Serviços</strong> e <strong>Transporte</strong>.
                </p>
            </div>

            {/* Submit Costs Confirmation Modal */}
            <Modal
                isOpen={showZeroCostModal}
                onClose={() => setShowZeroCostModal(false)}
                title={costsStatus === 'rejected' ? 'Reenviar para Análise' : 'Enviar para Análise'}
                maxWidth="sm"
                draggable
            >
                <div className="flex flex-col gap-4 py-2">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-blue-500">send</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 text-sm">
                            {costsStatus === 'rejected'
                                ? 'Confirma o reenvio dos custos corrigidos desta visita para análise financeira?'
                                : 'Confirma o envio dos custos desta visita para análise financeira?'}
                        </p>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Valor Total</span>
                        <p className="text-slate-900 dark:text-white font-black text-2xl">
                            {formatCurrency(totalValue)}
                        </p>
                    </div>
                    <div className="flex gap-3 mt-2">
                        <button
                            onClick={() => setShowZeroCostModal(false)}
                            className="flex-1 px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
                        >
                            Cancelar
                        </button>
                        <button
                            onClick={confirmSubmitCosts}
                            disabled={isLoading}
                            className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold rounded-xl transition-colors text-sm shadow-md"
                        >
                            {isLoading ? 'Enviando...' : (costsStatus === 'rejected' ? 'Confirmar Reenvio' : 'Confirmar Envio')}
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Approve Confirmation Modal */}
            <Modal
                isOpen={showApproveModal}
                onClose={() => setShowApproveModal(false)}
                title="Confirmar Aprovação Financeira"
                maxWidth="sm"
                draggable
            >
                <div className="flex flex-col gap-4 py-2">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-green-500/10 flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-green-500">check_circle</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 text-sm">
                            Confirma a aprovação financeira dos custos desta visita?
                        </p>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800 space-y-1.5">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Valores Aprovados</span>
                        <div className="flex justify-between text-sm text-slate-600 dark:text-slate-400">
                            <span>Serviços</span>
                            <span className="font-bold">{formatCurrency(visit.servicesValue || 0)}</span>
                        </div>
                        <div className="flex justify-between text-sm text-slate-600 dark:text-slate-400">
                            <span>Materiais</span>
                            <span className="font-bold">{formatCurrency(visit.materialsValue || 0)}</span>
                        </div>
                        <div className="flex justify-between text-sm text-slate-600 dark:text-slate-400">
                            <span>Transporte</span>
                            <span className="font-bold">{formatCurrency(visit.vehiclesValue || 0)}</span>
                        </div>
                        <div className="flex justify-between text-base font-black text-slate-900 dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-700">
                            <span>Total</span>
                            <span>{formatCurrency(totalValue)}</span>
                        </div>
                    </div>

                    {vehiclePending?.pending && (
                        <div className="bg-amber-50 dark:bg-amber-500/5 p-4 rounded-xl border border-amber-100/60 dark:border-amber-500/10 flex gap-3 items-start">
                            <span className="material-symbols-outlined text-amber-500 text-lg shrink-0 mt-0.5">warning</span>
                            <div>
                                <p className="text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase tracking-widest mb-1">Transporte pendente</p>
                                <p className="text-amber-900/80 dark:text-amber-200/60 text-sm font-medium leading-relaxed">
                                    O rateio de aluguel/despesas ainda não foi definido. Estimativa: <strong>{formatCurrency(vehiclePending.estimated)}</strong>.
                                    O valor total pode aumentar após a alocação da competência.
                                </p>
                            </div>
                        </div>
                    )}

                    <p className="text-slate-500 dark:text-slate-500 text-xs leading-relaxed">
                        Os valores serão congelados no momento da aprovação. Alterações posteriores (como rateio de transporte) serão exibidas como diferença sobre o valor aprovado.
                    </p>

                    <div className="flex gap-3 mt-2">
                        <button
                            onClick={() => setShowApproveModal(false)}
                            className="flex-1 px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
                        >
                            Cancelar
                        </button>
                        <button
                            onClick={handleApproveFinancial}
                            disabled={isLoading}
                            className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white font-bold rounded-xl transition-colors text-sm shadow-md"
                        >
                            {isLoading ? 'Aprovando...' : 'Confirmar Aprovação'}
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Reject Modal */}
            <Modal
                isOpen={showRejectModal}
                onClose={() => {
                    setShowRejectModal(false);
                    setRejectionReason('');
                }}
                title="Motivo da Rejeição"
                maxWidth="sm"
                type="error"
                draggable
            >
                <div className="flex flex-col gap-4 py-2">
                    <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-2xl border border-red-100 dark:border-red-900/30">
                        <p className="text-[10px] uppercase font-black text-red-500 dark:text-red-400 tracking-widest mb-1">Atenção</p>
                        <p className="text-sm font-medium text-red-700 dark:text-red-300">
                            Informe detalhadamente o motivo pelo qual os custos desta visita estão sendo rejeitados.
                        </p>
                    </div>

                    <Textarea
                        label="Justificativa da Rejeição"
                        placeholder="Descreva o motivo da rejeição dos custos..."
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        rows={4}
                        required
                        disabled={isLoading}
                    />

                    <div className="flex gap-3 mt-2">
                        <button
                            onClick={() => {
                                setShowRejectModal(false);
                                setRejectionReason('');
                            }}
                            className="flex-1 px-4 py-3 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
                        >
                            Cancelar
                        </button>
                        <button
                            onClick={handleRejectFinancial}
                            disabled={!rejectionReason.trim() || isLoading}
                            className="flex-1 px-4 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:grayscale disabled:cursor-not-allowed text-white font-bold rounded-xl transition-all shadow-lg active:scale-95 text-sm"
                        >
                            {isLoading ? 'Rejeitando...' : 'Confirmar Rejeição'}
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Revert Modal */}
            <Modal
                isOpen={showRevertModal}
                onClose={closeRevertModal}
                title="Estornar aprovação financeira"
                maxWidth="sm"
                type="error"
                draggable
            >
                <div className="flex flex-col gap-4 py-2">
                    <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-2xl border border-red-100 dark:border-red-900/30">
                        <p className="text-[10px] uppercase font-black text-red-500 dark:text-red-400 tracking-widest mb-1">Atenção</p>
                        <p className="text-sm font-medium text-red-700 dark:text-red-300">
                            Os custos voltam como rejeitados e a contratada poderá corrigir e reenviar.
                        </p>
                    </div>

                    <Textarea
                        label="Motivo do estorno"
                        placeholder="Descreva o motivo do estorno..."
                        value={revertReason}
                        onChange={(e) => setRevertReason(e.target.value)}
                        rows={4}
                        required
                        disabled={isLoading}
                    />

                    <div className="flex gap-3 mt-2">
                        <Button variant="secondary" fullWidth onClick={closeRevertModal} disabled={isLoading}>
                            Cancelar
                        </Button>
                        <Button
                            variant="danger"
                            fullWidth
                            onClick={handleRevertFinancial}
                            disabled={!revertReason.trim() || isLoading}
                        >
                            {isLoading ? 'Estornando...' : 'Confirmar estorno'}
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
};
