import React, { useState } from 'react';
import type { OrderBudget } from '../../types';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';
import { BudgetActionButton } from './BudgetActionButton';

interface OrderBudgetCancelModalProps {
    budget: OrderBudget;
    busy: boolean;
    onClose: () => void;
    onConfirm: (comments: string) => void;
}

/** Rejeitado → cancelado: definitivo, sem reabrir. A mesma regra vale no banco. */
export const OrderBudgetCancelModal: React.FC<OrderBudgetCancelModalProps> = ({ budget, busy, onClose, onConfirm }) => {
    const [comments, setComments] = useState('');
    return (
        <Modal
            isOpen
            onClose={busy ? () => { } : onClose}
            closeOnBackdrop={false}
            title="Cancelar orçamento"
        >
            <div data-testid="cancel-budget" className="space-y-4">
                <p className="text-sm text-fg-muted break-words">
                    <strong className="block">{budget.description}</strong>
                    O orçamento não poderá mais ser alterado nem reenviado para análise.
                </p>
                <Textarea label="Observação" rows={3} value={comments} disabled={busy} onChange={e => setComments(e.target.value)} />
                <div className="flex flex-col gap-2">
                    <BudgetActionButton tone="danger" icon="block" disabled={busy} onClick={() => onConfirm(comments)}>
                        {busy ? 'Cancelando...' : 'Cancelar orçamento'}
                    </BudgetActionButton>
                    <BudgetActionButton tone="neutral" disabled={busy} onClick={onClose}>Voltar</BudgetActionButton>
                </div>
            </div>
        </Modal>
    );
};
