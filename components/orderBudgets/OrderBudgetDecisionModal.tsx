import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { OrderBudget } from '../../types';
import { dataService } from '../../services/dataService';
import { formatCurrency } from '../../utils/formatters';
import { budgetDifference, budgetTotal, formatDifference, valuesChanged } from '../../utils/orderBudgets';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';
import { BudgetValueFields } from './BudgetValueFields';

interface OrderBudgetDecisionModalProps {
    budget: OrderBudget;
    mode: 'approve' | 'reject';
    onClose: () => void;
    onDecided: () => void;
}

/** Alguém decidiu antes, ou o acesso mudou: a tela está desatualizada. */
const isStale = (message: string) => /já foi decidido|não encontrado/.test(message);

/** Aprovar (com o valor final) ou rejeitar. As mesmas regras valem no banco. */
export const OrderBudgetDecisionModal: React.FC<OrderBudgetDecisionModalProps> = ({ budget, mode, onClose, onDecided }) => {
    const approving = mode === 'approve';
    const [final, setFinal] = useState(budget.initial);
    const [comments, setComments] = useState('');
    const [problem, setProblem] = useState('');
    const [busy, setBusy] = useState(false);
    const submitting = useRef(false);

    const initialTotal = budgetTotal(budget.initial);
    const finalTotal = budgetTotal(final);
    const changed = valuesChanged(budget.initial, final);

    const findProblem = (): string => {
        if (!approving) return comments.trim() ? '' : 'Informe o motivo da rejeição.';
        if (finalTotal <= 0) return 'O valor final deve ser maior que zero. Para recusar, use Rejeitar.';
        return changed && !comments.trim() ? 'Justifique a diferença entre o valor inicial e o final.' : '';
    };

    const confirm = async () => {
        if (submitting.current) return;
        const found = findProblem();
        setProblem(found);
        if (found) return;
        submitting.current = true;
        setBusy(true);
        try {
            if (approving) await dataService.approveOrderBudget(budget.id, final, comments.trim());
            else await dataService.rejectOrderBudget(budget.id, comments.trim());
            toast.success(approving ? 'Orçamento aprovado.' : 'Orçamento rejeitado.');
            onDecided();
        } catch (error: any) {
            const message = error?.message || 'Não foi possível concluir.';
            toast.error(message);
            if (isStale(message)) onDecided();
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={busy ? () => { } : onClose}
            closeOnBackdrop={false}
            type={approving ? 'info' : 'error'}
            title={approving ? 'Aprovar orçamento' : 'Rejeitar orçamento'}
            onConfirm={confirm}
            confirmLabel={approving ? 'Aprovar' : 'Rejeitar'}
            confirmLoading={busy}
        >
            <div className="space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-300 break-words">
                    <strong>{budget.description}</strong>
                    <span className="block tabular-nums">{`Valor inicial: ${formatCurrency(initialTotal)}`}</span>
                </p>
                {approving && (
                    <>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Confirme ou altere os valores finais.</p>
                        <BudgetValueFields values={final} onChange={setFinal} disabled={busy} />
                        <div data-testid="budget-difference" className="text-right text-sm tabular-nums text-slate-600 dark:text-slate-300">
                            <p className="font-black text-slate-800 dark:text-white">{`Valor final: ${formatCurrency(finalTotal)}`}</p>
                            <p>{`Diferença: ${formatDifference(budgetDifference(initialTotal, finalTotal))}`}</p>
                        </div>
                    </>
                )}
                <Textarea
                    label={approving ? 'Justificativa' : 'Motivo da rejeição'}
                    required={!approving || changed}
                    rows={3}
                    value={comments}
                    disabled={busy}
                    onChange={e => setComments(e.target.value)}
                />
                {problem && <p role="alert" className="text-sm font-medium text-red-500">{problem}</p>}
            </div>
        </Modal>
    );
};
