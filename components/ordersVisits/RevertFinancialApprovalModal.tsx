import React, { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';
import { Button } from '../ui/Button';
import { dataService } from '../../services/dataService';

interface RevertFinancialApprovalModalProps {
    visitId: string;
    isOpen: boolean;
    onClose: () => void;
    onReverted: () => void;
}

/**
 * Estorno da aprovação financeira da visita, com motivo obrigatório.
 * Usado na aba Financeiro e nos cards de Gestão → Visitas. As regras (quem
 * pode, visita arquivada) ficam na função fc_visit_costs_revert do banco.
 */
export const RevertFinancialApprovalModal: React.FC<RevertFinancialApprovalModalProps> = ({ visitId, isOpen, onClose, onReverted }) => {
    const [reason, setReason] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const close = () => {
        setReason('');
        onClose();
    };

    const handleConfirm = async () => {
        if (!visitId || !reason.trim()) return;
        setIsSaving(true);
        try {
            await dataService.revertVisitFinancialApproval(visitId, reason.trim());
            close();
            onReverted();
        } catch (error) {
            console.error('Error reverting financial approval:', error);
            alert(error instanceof Error && error.message ? error.message : 'Erro ao estornar a aprovação. Tente novamente.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={close}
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
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={4}
                    required
                    disabled={isSaving}
                />

                <div className="flex gap-3 mt-2">
                    <Button variant="secondary" fullWidth onClick={close} disabled={isSaving}>
                        Cancelar
                    </Button>
                    <Button variant="danger" fullWidth onClick={handleConfirm} disabled={!reason.trim() || isSaving}>
                        {isSaving ? 'Estornando...' : 'Confirmar estorno'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
};
