import React, { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';
import { dataService } from '../../services/dataService';

interface RejectFinancialModalProps {
    visitId: string;
    userId: string;
    isOpen: boolean;
    onClose: () => void;
    onRejected: () => void;
}

/** Rejeição dos custos da visita, com motivo obrigatório (aba Financeiro e card de Gestão → Visitas). */
export const RejectFinancialModal: React.FC<RejectFinancialModalProps> = ({ visitId, userId, isOpen, onClose, onRejected }) => {
    const [reason, setReason] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const close = () => {
        setReason('');
        onClose();
    };

    const handleConfirm = async () => {
        if (!visitId || !userId || !reason.trim()) return;
        setIsSaving(true);
        try {
            await dataService.rejectVisitFinancial(visitId, userId, reason);
            close();
            onRejected();
        } catch (error) {
            console.error('Error rejecting financial:', error);
            alert('Erro ao rejeitar custos. Tente novamente.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
                <Modal
                    isOpen={isOpen}
                    onClose={close}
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
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            rows={4}
                            required
                            disabled={isSaving}
                        />

                        <div className="flex gap-3 mt-2">
                            <button
                                onClick={close}
                                className="flex-1 px-4 py-3 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleConfirm}
                                disabled={!reason.trim() || isSaving}
                                className="flex-1 px-4 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:grayscale disabled:cursor-not-allowed text-white font-bold rounded-xl transition-all shadow-lg active:scale-95 text-sm"
                            >
                                {isSaving ? 'Rejeitando...' : 'Confirmar Rejeição'}
                            </button>
                        </div>
                    </div>
                </Modal>
    );
};
