import React, { useState } from 'react';
import { toast } from 'sonner';
import type { OrderBudget, OrderBudgetDocument, OrderBudgetFields } from '../../types';
import { dataService } from '../../services/dataService';
import { getMaxUploadBytes } from '../../services/media/r2Service';
import { formatCurrency, getBrazilDateInputValue } from '../../utils/formatters';
import { BUDGET_FILE_ACCEPT, budgetTotal, validateBudgetFields, validateBudgetFile } from '../../utils/orderBudgets';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { IconButton } from '../ui/IconButton';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';
import { BudgetValueFields } from './BudgetValueFields';

interface OrderBudgetFormModalProps {
    orderId: string;
    /** Empresa do usuário: só exibida; quem grava é o banco. */
    companyName: string;
    /** Presente na edição do rascunho. */
    budget?: OrderBudget;
    onClose: () => void;
    onSaved: () => void;
}

const initialFields = (budget?: OrderBudget): OrderBudgetFields => ({
    description: budget?.description ?? '',
    number: budget?.number ?? '',
    budgetDate: budget?.budgetDate ?? getBrazilDateInputValue(),
    expiresAt: budget?.expiresAt ?? null,
    notes: budget?.notes ?? '',
    initial: budget?.initial ?? { services: 0, materials: 0, vehicles: 0 },
});

const FileRow: React.FC<{ name: string; disabled: boolean; onRemove: () => void }> = ({ name, disabled, onRemove }) => (
    <li className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">attach_file</span>
        <span className="flex-1 min-w-0 break-words">{name}</span>
        <IconButton icon="close" size="sm" variant="ghost" ariaLabel={`Remover ${name}`} disabled={disabled} onClick={onRemove} />
    </li>
);

/** Cadastro e edição do rascunho, com vários anexos. Montar de novo a cada abertura. */
export const OrderBudgetFormModal: React.FC<OrderBudgetFormModalProps> = ({ orderId, companyName, budget, onClose, onSaved }) => {
    const [fields, setFields] = useState(() => initialFields(budget));
    /** Orçamento já gravado (na edição, ou depois de criado nesta janela). */
    const [saved, setSaved] = useState(budget ? { id: budget.id, orderId: budget.orderId, companyId: budget.companyId } : null);
    const [savedFields, setSavedFields] = useState(fields);
    const [documents, setDocuments] = useState<OrderBudgetDocument[]>(budget?.documents ?? []);
    const [files, setFiles] = useState<File[]>([]);
    const [removing, setRemoving] = useState<OrderBudgetDocument | null>(null);
    /** Algo já foi gravado: ao fechar, a lista precisa recarregar. */
    const [changed, setChanged] = useState(false);
    const [problem, setProblem] = useState('');
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');

    const set = (values: Partial<OrderBudgetFields>) => setFields(current => ({ ...current, ...values }));
    const close = changed ? onSaved : onClose;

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

    const save = async () => {
        const error = validateBudgetFields(fields);
        setProblem(error ?? '');
        if (error) return;
        setBusy(true);
        try {
            let target = saved;
            if (!target) {
                target = await dataService.createOrderBudget(orderId, fields);
                setSaved(target);
            } else if (JSON.stringify(fields) !== JSON.stringify(savedFields)) {
                await dataService.updateOrderBudget(target.id, fields);
            }
            setSavedFields(fields);
            setChanged(true);

            for (const [index, file] of files.entries()) {
                const label = `Enviando ${index + 1} de ${files.length}`;
                setProgress(`${label}...`);
                try {
                    await dataService.uploadOrderBudgetDocument(target, file, percent => setProgress(`${label} (${percent}%)`));
                } catch (uploadError: any) {
                    console.error('[OrderBudgets] Falha ao enviar anexo', uploadError);
                    const reason = uploadError?.message || 'erro desconhecido';
                    // Enviado ou excluído por outra pessoa: tentar de novo não adianta.
                    if (/não está mais em rascunho|não encontrado/.test(reason)) {
                        toast.error(reason);
                        onSaved();
                        return;
                    }
                    const missing = files.slice(index);
                    setFiles(missing);
                    setProblem(`O orçamento foi salvo, mas faltou enviar: ${missing.map(f => f.name).join(', ')}. (${reason})`);
                    return;
                }
            }
            toast.success('Orçamento salvo.');
            onSaved();
        } catch (saveError: any) {
            toast.error(saveError?.message || 'Não foi possível salvar o orçamento.');
        } finally {
            setBusy(false);
            setProgress('');
        }
    };

    const removeDocument = async () => {
        if (!removing) return;
        setBusy(true);
        try {
            await dataService.deleteOrderBudgetDocument(removing.id);
            setDocuments(current => current.filter(doc => doc.id !== removing.id));
            setChanged(true);
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível remover o documento.');
        } finally {
            setBusy(false);
            setRemoving(null);
        }
    };

    return (
        <>
            <Modal
                isOpen
                // Durante o envio o formulário não fecha (Esc ou voltar), e tocar fora nunca fecha.
                onClose={busy ? () => { } : close}
                closeOnBackdrop={false}
                maxWidth="lg"
                title={budget ? 'Editar orçamento' : 'Novo orçamento'}
                onConfirm={save}
                confirmLabel="Salvar"
                confirmLoading={busy}
                confirmLoadingLabel={progress || 'Salvando...'}
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                        Empresa: <strong className="text-slate-800 dark:text-white">{companyName}</strong>
                    </p>
                    <Input label="Descrição" required maxLength={200} value={fields.description} disabled={busy}
                        onChange={e => set({ description: e.target.value })} />
                    <Input label="Número (opcional)" maxLength={60} value={fields.number} disabled={busy}
                        onChange={e => set({ number: e.target.value })} />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Input label="Data" required type="date" value={fields.budgetDate} disabled={busy}
                            onChange={e => set({ budgetDate: e.target.value })} />
                        <Input label="Validade (opcional)" type="date" value={fields.expiresAt ?? ''} disabled={busy}
                            onChange={e => set({ expiresAt: e.target.value || null })} />
                    </div>
                    <BudgetValueFields values={fields.initial} disabled={busy} onChange={initial => set({ initial })} />
                    <p className="text-right text-sm font-black text-slate-800 dark:text-white tabular-nums">
                        {`Total: ${formatCurrency(budgetTotal(fields.initial))}`}
                    </p>
                    <Textarea label="Observação (opcional)" rows={3} value={fields.notes} disabled={busy}
                        onChange={e => set({ notes: e.target.value })} />
                    <Input
                        label="Documentos (PDF, imagem, Word ou Excel)"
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
                    {(documents.length > 0 || files.length > 0) && (
                        <ul className="space-y-1">
                            {documents.map(doc => (
                                <FileRow key={doc.id} name={doc.originalFileName} disabled={busy} onRemove={() => setRemoving(doc)} />
                            ))}
                            {files.map((file, index) => (
                                <FileRow key={`novo-${index}`} name={file.name} disabled={busy}
                                    onRemove={() => setFiles(current => current.filter(item => item !== file))} />
                            ))}
                        </ul>
                    )}
                    {problem && <p role="alert" className="text-sm font-medium text-red-500">{problem}</p>}
                </div>
            </Modal>
            <ConfirmDeleteModal
                isOpen={!!removing}
                onClose={() => setRemoving(null)}
                onConfirm={() => void removeDocument()}
                isLoading={busy}
                title="Excluir documento"
                description={<>Excluir o documento <strong>{removing?.title}</strong> do orçamento?</>}
            />
        </>
    );
};
