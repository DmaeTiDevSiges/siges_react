import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Modal } from '../ui/Modal';
import { dataService } from '../../services/dataService';
import { formatCurrency } from '../../utils/formatters';
import { isVehicleRentalEnabled } from '../../features';

export interface VehiclePendingInfo {
    pending: boolean;
    estimated: number;
}

interface ApproveFinancialModalProps {
    visit: { id: string; servicesValue?: number; materialsValue?: number; vehiclesValue?: number };
    userId: string;
    isOpen: boolean;
    onClose: () => void;
    onApproved: () => void;
    /** Transporte pendente já carregado pela tela; sem ele, o modal consulta ao abrir. */
    vehiclePending?: VehiclePendingInfo | null;
}

/**
 * Confirmação da aprovação financeira da visita: mostra os valores e o aviso de
 * transporte pendente e congela os valores aprovados (snapshot). Usado na aba
 * Financeiro e no menu do total em análise dos cards de Gestão → Visitas.
 */
export const ApproveFinancialModal: React.FC<ApproveFinancialModalProps> = ({ visit, userId, isOpen, onClose, onApproved, vehiclePending }) => {
    const [isSaving, setIsSaving] = useState(false);
    const services = visit.servicesValue || 0;
    const materials = visit.materialsValue || 0;
    const vehicles = visit.vehiclesValue || 0;
    const total = services + materials + vehicles;

    const { data: fetchedPending = null } = useQuery<VehiclePendingInfo | null>({
        queryKey: ['orders_visits_vehicle_pending', visit.id],
        queryFn: () => dataService.getVisitVehiclePending(visit.id),
        enabled: isOpen && vehiclePending === undefined && isVehicleRentalEnabled() && !!visit.id,
    });
    const pendingInfo = vehiclePending === undefined ? fetchedPending : vehiclePending;

    const handleConfirm = async () => {
        if (!visit.id || !userId) return;
        setIsSaving(true);
        try {
            await dataService.approveVisitFinancial(visit.id, userId, {
                total,
                services,
                materials,
                vehicles,
                vehiclePending: pendingInfo?.pending || false,
                vehicleEstimated: pendingInfo?.pending ? pendingInfo.estimated : null
            });
            onClose();
            onApproved();
        } catch (error) {
            console.error('Error approving financial:', error);
            alert('Erro ao aprovar financeiramente. Tente novamente.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
                <Modal
                    isOpen={isOpen}
                    onClose={onClose}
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
                                <span className="font-bold">{formatCurrency(services)}</span>
                            </div>
                            <div className="flex justify-between text-sm text-slate-600 dark:text-slate-400">
                                <span>Materiais</span>
                                <span className="font-bold">{formatCurrency(materials)}</span>
                            </div>
                            <div className="flex justify-between text-sm text-slate-600 dark:text-slate-400">
                                <span>Transporte</span>
                                <span className="font-bold">{formatCurrency(vehicles)}</span>
                            </div>
                            <div className="flex justify-between text-base font-black text-slate-900 dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-700">
                                <span>Total</span>
                                <span>{formatCurrency(total)}</span>
                            </div>
                        </div>

                        {pendingInfo?.pending && (
                            <div className="bg-amber-50 dark:bg-amber-500/5 p-4 rounded-xl border border-amber-100/60 dark:border-amber-500/10 flex gap-3 items-start">
                                <span className="material-symbols-outlined text-amber-500 text-lg shrink-0 mt-0.5">warning</span>
                                <div>
                                    <p className="text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase tracking-widest mb-1">Transporte pendente</p>
                                    <p className="text-amber-900/80 dark:text-amber-200/60 text-sm font-medium leading-relaxed">
                                        O rateio de aluguel/despesas ainda não foi definido. Estimativa: <strong>{formatCurrency(pendingInfo.estimated)}</strong>.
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
                                onClick={onClose}
                                className="flex-1 px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleConfirm}
                                disabled={isSaving}
                                className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white font-bold rounded-xl transition-colors text-sm shadow-md"
                            >
                                {isSaving ? 'Aprovando...' : 'Confirmar Aprovação'}
                            </button>
                        </div>
                    </div>
                </Modal>
    );
};
