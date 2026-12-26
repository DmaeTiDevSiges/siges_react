import React, { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { dataService } from '../../services/dataService';
import { formatCurrency } from '../../utils/formatters';

interface SubmitCostsModalProps {
    visit: { id: string; servicesValue?: number; materialsValue?: number; vehiclesValue?: number };
    userId: string;
    /** Custos rejeitados: os textos falam em reenvio. */
    isResubmit?: boolean;
    isOpen: boolean;
    onClose: () => void;
    onSubmitted: () => void;
}

/**
 * Confirmação do envio dos custos da visita para análise financeira. Usado na
 * aba Financeiro e no ícone do total "a enviar" dos cards de Gestão → Visitas.
 */
export const SubmitCostsModal: React.FC<SubmitCostsModalProps> = ({ visit, userId, isResubmit = false, isOpen, onClose, onSubmitted }) => {
    const [isSaving, setIsSaving] = useState(false);
    const values = [
        { label: 'Serviços', value: visit.servicesValue || 0 },
        { label: 'Materiais', value: visit.materialsValue || 0 },
        { label: 'Transporte', value: visit.vehiclesValue || 0 },
    ];
    const total = values.reduce((sum, { value }) => sum + value, 0);

    const handleConfirm = async () => {
        if (!visit.id || !userId) return;
        setIsSaving(true);
        try {
            await dataService.submitVisitCosts(visit.id, userId);
            onClose();
            onSubmitted();
        } catch (error: any) {
            console.error('Error submitting costs:', error);
            alert(`Erro ao enviar custos: ${error?.message || error?.details || JSON.stringify(error)}`);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={isSaving ? () => {} : onClose}
            title={isResubmit ? 'Reenviar para Análise' : 'Enviar para Análise'}
            maxWidth="sm"
            draggable
        >
            <div className="flex flex-col gap-4 py-2">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-primary" aria-hidden="true">send</span>
                    </div>
                    <p className="text-fg-muted text-sm">
                        {isResubmit
                            ? 'Confirma o reenvio dos custos corrigidos desta visita para análise financeira?'
                            : 'Confirma o envio dos custos desta visita para análise financeira?'}
                    </p>
                </div>
                <dl className="bg-surface-2 p-4 rounded-xl space-y-1.5">
                    {values.map(({ label, value }) => (
                        <div key={label} className="flex justify-between gap-3 text-sm text-fg-muted">
                            <dt>{label}</dt>
                            <dd className="font-bold tabular-nums">{formatCurrency(value)}</dd>
                        </div>
                    ))}
                    <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2 text-fg">
                        <dt className="text-sm font-bold">Total</dt>
                        <dd className="text-xl font-black tabular-nums">{formatCurrency(total)}</dd>
                    </div>
                </dl>
                <div className="flex gap-3 mt-2">
                    <Button variant="secondary" fullWidth onClick={onClose} disabled={isSaving}>Cancelar</Button>
                    <Button variant="primary" fullWidth onClick={handleConfirm} disabled={isSaving}>
                        {isSaving ? 'Enviando...' : 'Confirmar'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
};
