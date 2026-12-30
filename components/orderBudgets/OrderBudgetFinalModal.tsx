import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { OrderBudget } from '../../types';
import { dataService } from '../../services/dataService';
import { getMaxUploadBytes } from '../../services/media/r2Service';
import { formatCurrency } from '../../utils/formatters';
import {
    BUDGET_FILE_ACCEPT, budgetDifference, budgetTotal, formatDifference, validateBudgetFile,
} from '../../utils/orderBudgets';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { BudgetFileRow } from './BudgetFileRow';
import { BudgetValueFields } from './BudgetValueFields';

interface OrderBudgetFinalModalProps {
    budget: OrderBudget;
    onClose: () => void;
    onSaved: () => void;
}

/** Saiu da análise ou o acesso mudou: a tela está desatualizada. */
const isStale = (message: string) => /em análise|não encontrado/.test(message);

/**
 * Em análise ou rejeitado: inclui ou edita o orçamento final (documento e valores), sem decidir.
 * Os valores vêm do final já proposto ou, na primeira vez, do inicial.
 */
export const OrderBudgetFinalModal: React.FC<OrderBudgetFinalModalProps> = ({ budget, onClose, onSaved }) => {
    const [final, setFinal] = useState(budget.final ?? budget.initial);
    const [kept, setKept] = useState(() => budget.documents.filter(doc => doc.stage === 'final'));
    const [files, setFiles] = useState<File[]>([]);
    const [problem, setProblem] = useState('');
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const submitting = useRef(false);

    const initialTotal = budgetTotal(budget.initial);
    const finalTotal = budgetTotal(final);

    const pickFiles = (picked: File[]) => {
        const problems: string[] = [];
        const valid = picked.filter(file => {
            const error = validateBudgetFile(file, getMaxUploadBytes());
            if (error) problems.push(`${file.name}: ${error}`);
            return !error;
        });
        setProblem(problems.join(' '));
        setFiles(current => [...current, ...valid]);
    };

    const findProblem = (): string => {
        if (!kept.length && !files.length) return 'Anexe o documento do orçamento final.';
        if (finalTotal <= 0) return 'O valor final deve ser maior que zero.';
        return '';
    };

    const save = async () => {
        if (submitting.current) return;
        const found = findProblem();
        setProblem(found);
        if (found) return;
        submitting.current = true;
        setBusy(true);
        try {
            const keptIds = new Set(kept.map(doc => doc.id));
            await dataService.proposeOrderBudgetFinal(
                budget,
                {
                    final,
                    files,
                    removeDocumentIds: budget.documents.filter(doc => doc.stage === 'final' && !keptIds.has(doc.id)).map(doc => doc.id),
                },
                (done, total, percent) => setProgress(`Enviando ${done + 1} de ${total} (${percent}%)`),
            );
            toast.success('Orçamento final salvo.');
            onSaved();
        } catch (error: any) {
            const message = error?.message || 'Não foi possível salvar o orçamento final.';
            toast.error(message);
            if (isStale(message)) onSaved();
        } finally {
            submitting.current = false;
            setBusy(false);
            setProgress('');
        }
    };

    return (
        <Modal
            isOpen
            onClose={busy ? () => { } : onClose}
            closeOnBackdrop={false}
            title="Orçamento final"
            onConfirm={save}
            confirmLabel="Salvar"
            confirmLoading={busy}
            confirmLoadingLabel={progress || undefined}
        >
            <div className="space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-300 break-words">
                    <strong>{budget.description}</strong>
                    <span className="block tabular-nums">{`Valor inicial: ${formatCurrency(initialTotal)}`}</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    {budget.status === 'rejected'
                        ? 'Depois de salvar, use Reenviar para Análise para devolver o orçamento a quem aprova.'
                        : 'O orçamento continua em análise. Quem aprova verá o documento e os valores finais.'}
                </p>
                <Input
                    label="Documento do orçamento final (PDF, imagem, Word ou Excel)"
                    required
                    type="file"
                    multiple
                    accept={BUDGET_FILE_ACCEPT}
                    disabled={busy}
                    className="py-2.5"
                    onChange={e => {
                        pickFiles(Array.from(e.target.files ?? []));
                        e.target.value = ''; // permite escolher de novo o mesmo arquivo
                    }}
                />
                {(kept.length > 0 || files.length > 0) && (
                    <ul className="space-y-1">
                        {kept.map(doc => (
                            <BudgetFileRow key={doc.id} name={doc.originalFileName} disabled={busy}
                                onRemove={() => setKept(current => current.filter(item => item.id !== doc.id))} />
                        ))}
                        {files.map((file, index) => (
                            <BudgetFileRow key={`novo-${index}`} name={file.name} disabled={busy}
                                onRemove={() => setFiles(current => current.filter(item => item !== file))} />
                        ))}
                    </ul>
                )}
                <BudgetValueFields values={final} onChange={setFinal} disabled={busy} />
                <div data-testid="final-difference" className="text-right text-sm tabular-nums text-slate-600 dark:text-slate-300">
                    <p className="font-black text-slate-800 dark:text-white">{`Valor final: ${formatCurrency(finalTotal)}`}</p>
                    <p>{`Diferença: ${formatDifference(budgetDifference(initialTotal, finalTotal))}`}</p>
                </div>
                {problem && <p role="alert" className="text-sm font-medium text-red-500">{problem}</p>}
            </div>
        </Modal>
    );
};
