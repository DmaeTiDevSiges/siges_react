import React, { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { OrderBudget, OrderBudgetFinalSource } from '../../types';
import { dataService } from '../../services/dataService';
import { getMaxUploadBytes } from '../../services/media/r2Service';
import { formatCurrency } from '../../utils/formatters';
import {
    BUDGET_FILE_ACCEPT, budgetDifference, budgetTotal, formatDifference, validateBudgetFile, valuesChanged,
} from '../../utils/orderBudgets';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';
import { BudgetFileRow } from './BudgetFileRow';
import { BudgetValueFields } from './BudgetValueFields';

interface OrderBudgetDecisionModalProps {
    budget: OrderBudget;
    mode: 'approve' | 'reject';
    onClose: () => void;
    onDecided: () => void;
}

const SOURCES: { value: OrderBudgetFinalSource; label: string; hint: string }[] = [
    { value: 'initial', label: 'Orçamento inicial', hint: 'Mesmo documento anexado e mesmos valores.' },
    { value: 'new', label: 'Novo orçamento', hint: 'Anexe o documento do novo orçamento e informe os valores.' },
];

/** Alguém decidiu antes, ou o acesso mudou: a tela está desatualizada. */
const isStale = (message: string) => /já foi decidido|não encontrado/.test(message);

/**
 * Aprovar ou rejeitar. Na aprovação, quem decide informa se aprova o orçamento
 * enviado (valores iniciais) ou um novo, com documento anexado. As mesmas regras valem no banco.
 */
export const OrderBudgetDecisionModal: React.FC<OrderBudgetDecisionModalProps> = ({ budget, mode, onClose, onDecided }) => {
    const approving = mode === 'approve';
    const id = useId();
    const [source, setSource] = useState<OrderBudgetFinalSource | null>(null);
    // Final já proposto em análise (fn_order_budget_propose_final) vem preenchido.
    const [final, setFinal] = useState(budget.final ?? budget.initial);
    const proposedDocuments = budget.documents.filter(doc => doc.stage === 'final');
    const [files, setFiles] = useState<File[]>([]);
    const [comments, setComments] = useState('');
    const [problem, setProblem] = useState('');
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const submitting = useRef(false);

    const isNew = source === 'new';
    /** No orçamento inicial os valores são os enviados. */
    const values = isNew ? final : budget.initial;
    const initialTotal = budgetTotal(budget.initial);
    const finalTotal = budgetTotal(values);
    const changed = valuesChanged(budget.initial, values);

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
        if (!approving) return comments.trim() ? '' : 'Informe o motivo da rejeição.';
        if (!source) return 'Informe se está aprovando o orçamento inicial ou um novo orçamento.';
        if (!isNew) return '';
        if (!files.length && !proposedDocuments.length) return 'Anexe o documento do novo orçamento.';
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
            if (approving) {
                await dataService.approveOrderBudget(
                    budget,
                    { source: source!, final: values, comments: comments.trim(), files: isNew ? files : [] },
                    (done, total, percent) => setProgress(`Enviando ${done + 1} de ${total} (${percent}%)`),
                );
            } else {
                await dataService.rejectOrderBudget(budget.id, comments.trim());
            }
            toast.success(approving ? 'Orçamento aprovado.' : 'Orçamento rejeitado.');
            onDecided();
        } catch (error: any) {
            const message = error?.message || 'Não foi possível concluir.';
            toast.error(message);
            if (isStale(message)) onDecided();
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
            type={approving ? 'info' : 'error'}
            title={approving ? 'Aprovar orçamento' : 'Rejeitar orçamento'}
            onConfirm={confirm}
            confirmLabel={approving ? 'Aprovar' : 'Rejeitar'}
            confirmLoading={busy}
            confirmLoadingLabel={progress || undefined}
        >
            <div className="space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-300 break-words">
                    <strong>{budget.description}</strong>
                    <span className="block tabular-nums">{`Valor inicial: ${formatCurrency(initialTotal)}`}</span>
                </p>
                {approving && (
                    <>
                        <fieldset disabled={busy} className="flex flex-col gap-1.5 w-full min-w-0">
                            <legend className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 mb-1.5">
                                O que está sendo aprovado? *
                            </legend>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {SOURCES.map(option => (
                                    <label
                                        key={option.value}
                                        className={`flex items-start gap-2 p-3 rounded-xl border cursor-pointer transition-colors ${source === option.value
                                            ? 'border-primary bg-primary/5'
                                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1e293b]'}`}
                                    >
                                        <input
                                            type="radio"
                                            name={`${id}-source`}
                                            value={option.value}
                                            checked={source === option.value}
                                            onChange={() => { setSource(option.value); setProblem(''); }}
                                            className="mt-0.5 text-primary focus:ring-primary"
                                        />
                                        <span className="min-w-0">
                                            <span className="block text-sm font-bold text-slate-800 dark:text-white">{option.label}</span>
                                            <span className="block text-xs text-slate-500 dark:text-slate-400">{option.hint}</span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        {isNew && (
                            <>
                                {proposedDocuments.length > 0 && (
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Orçamento final já anexado</p>
                                        <ul className="space-y-1">
                                            {proposedDocuments.map(doc => (
                                                <li key={doc.id} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                                                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">attach_file</span>
                                                    <span className="flex-1 min-w-0 break-words">{doc.originalFileName}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                <Input
                                    label={proposedDocuments.length ? 'Outro documento (opcional)' : 'Documento do novo orçamento (PDF, imagem, Word ou Excel)'}
                                    required={!proposedDocuments.length}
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
                                {files.length > 0 && (
                                    <ul className="space-y-1">
                                        {files.map((file, index) => (
                                            <BudgetFileRow key={`novo-${index}`} name={file.name} disabled={busy}
                                                onRemove={() => setFiles(current => current.filter(item => item !== file))} />
                                        ))}
                                    </ul>
                                )}
                                <p className="text-xs text-slate-500 dark:text-slate-400">Informe os valores do novo orçamento.</p>
                                <BudgetValueFields values={final} onChange={setFinal} disabled={busy} />
                            </>
                        )}

                        {source && (
                            <div data-testid="budget-difference" className="text-right text-sm tabular-nums text-slate-600 dark:text-slate-300">
                                <p className="font-black text-slate-800 dark:text-white">{`Valor final: ${formatCurrency(finalTotal)}`}</p>
                                <p>{`Diferença: ${formatDifference(budgetDifference(initialTotal, finalTotal))}`}</p>
                            </div>
                        )}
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
