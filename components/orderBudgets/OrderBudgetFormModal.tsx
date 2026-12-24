import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import type { OrderBudget, OrderBudgetDocument, OrderBudgetFields } from '../../types';
import { dataService } from '../../services/dataService';
import { getMaxUploadBytes } from '../../services/media/r2Service';
import { formatCurrency, getBrazilDateInputValue } from '../../utils/formatters';
import { BUDGET_FILE_ACCEPT, budgetTotal, validateBudgetFields, validateBudgetFile } from '../../utils/orderBudgets';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';
import { BudgetFileRow } from './BudgetFileRow';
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

/** Bloco do formulário com rótulo de seção. */
const FormSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
    <section className="space-y-3 md:space-y-4">
        <h4 className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">{title}</h4>
        {children}
    </section>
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
    const [dragging, setDragging] = useState(false);
    const fileInputId = useId();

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
                maxWidth="2xl"
                fullScreenMobile
                title={budget ? 'Editar orçamento inicial' : 'Novo orçamento inicial'}
                onConfirm={save}
                confirmLabel="Salvar"
                confirmLoading={busy}
                confirmLoadingLabel={progress || 'Salvando...'}
            >
                <div className="space-y-5 md:space-y-6">
                    <div className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2">
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-slate-400">apartment</span>
                        <p className="min-w-0 text-sm text-slate-500 dark:text-slate-400 truncate">
                            Empresa: <strong className="text-slate-800 dark:text-white">{companyName}</strong>
                        </p>
                    </div>

                    <FormSection title="Identificação">
                        <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-4">
                            <Input label="Descrição" required maxLength={200} value={fields.description} disabled={busy}
                                onChange={e => set({ description: e.target.value })} />
                            <Input label="Número (opcional)" maxLength={60} value={fields.number} disabled={busy}
                                onChange={e => set({ number: e.target.value })} />
                        </div>
                        <div className="grid grid-cols-2 gap-3 md:gap-4">
                            <Input label="Data" required type="date" value={fields.budgetDate} disabled={busy}
                                onChange={e => set({ budgetDate: e.target.value })} />
                            <Input label="Validade (opcional)" type="date" value={fields.expiresAt ?? ''} disabled={busy}
                                onChange={e => set({ expiresAt: e.target.value || null })} />
                        </div>
                    </FormSection>

                    <FormSection title="Valores">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
                            <BudgetValueFields values={fields.initial} disabled={busy} onChange={initial => set({ initial })} />
                        </div>
                        <div className="flex items-center justify-between gap-3 rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/20 px-4 py-3">
                            <span className="text-[11px] font-black uppercase tracking-widest text-primary">Total</span>
                            <span className="text-lg md:text-xl font-black text-slate-900 dark:text-white tabular-nums">
                                {formatCurrency(budgetTotal(fields.initial))}
                            </span>
                        </div>
                        <Textarea label="Observação (opcional)" rows={3} value={fields.notes} disabled={busy}
                            onChange={e => set({ notes: e.target.value })} />
                    </FormSection>

                    <FormSection title="Documentos">
                        <label
                            htmlFor={fileInputId}
                            onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={e => {
                                e.preventDefault();
                                setDragging(false);
                                if (!busy) pickFiles(Array.from(e.dataTransfer.files ?? []));
                            }}
                            className={`flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 md:py-6 text-center transition-colors ${
                                busy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-primary hover:bg-primary/5'
                            } ${dragging ? 'border-primary bg-primary/5' : 'border-slate-200 dark:border-slate-700'}`}
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[28px] text-primary">upload_file</span>
                            <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                                <span className="md:hidden">Toque para anexar documentos</span>
                                <span className="hidden md:inline">Clique ou arraste os documentos aqui</span>
                            </span>
                            <span className="text-xs text-slate-400">Documentos (PDF, imagem, Word ou Excel)</span>
                        </label>
                        <input
                            id={fileInputId}
                            type="file"
                            multiple
                            accept={BUDGET_FILE_ACCEPT}
                            disabled={busy}
                            // `hidden`, não `sr-only`: absoluto, o foco nele rolava a caixa do modal
                            // (cabeçalho com o X sumia e sobrava espaço sob o Salvar).
                            className="hidden"
                            onChange={e => {
                                pickFiles(Array.from(e.target.files ?? []));
                                e.target.value = ''; // permite escolher de novo o mesmo arquivo
                            }}
                        />
                        {(documents.length > 0 || files.length > 0) && (
                            <ul className="space-y-1 rounded-xl border border-slate-100 dark:border-slate-800 px-3 py-2">
                                {documents.map(doc => (
                                    <BudgetFileRow key={doc.id} name={doc.originalFileName} disabled={busy} onRemove={() => setRemoving(doc)} />
                                ))}
                                {files.map((file, index) => (
                                    <BudgetFileRow key={`novo-${index}`} name={file.name} disabled={busy}
                                        onRemove={() => setFiles(current => current.filter(item => item !== file))} />
                                ))}
                            </ul>
                        )}
                    </FormSection>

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
