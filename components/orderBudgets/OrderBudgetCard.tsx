import React from 'react';
import type { OrderBudget, OrderBudgetDocument, OrderBudgetStatus } from '../../types';
import { formatCurrency, formatDateInBrazil } from '../../utils/formatters';
import { budgetDifference, budgetTotal, formatDifference } from '../../utils/orderBudgets';
import { openStoredDocument, saveStoredDocument } from '../../utils/storedDocument';
import { formatFileSize } from '../../utils/unitDocuments';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { StatusBadge, type StatusType } from '../ui/StatusBadge';
import { BUDGET_CATEGORIES } from './BudgetValueFields';

const STATUS: Record<OrderBudgetStatus, { label: string; badge: StatusType }> = {
    draft: { label: 'Rascunho', badge: 'inactive' },
    waiting: { label: 'Em análise', badge: 'pending' },
    approved: { label: 'Aprovado', badge: 'active' },
    rejected: { label: 'Rejeitado', badge: 'error' },
};

/** Na tabela o "R$" se repetiria em toda célula e não caberia no celular. */
const withoutSymbol = (text: string) => text.replace(/R\$\s*/, '');

interface OrderBudgetCardProps {
    budget: OrderBudget;
    /** Editar e enviar. */
    canManage: boolean;
    canRemove: boolean;
    canDecide: boolean;
    onEdit: () => void;
    onDelete: () => void;
    onSubmit: () => void;
    onApprove: () => void;
    onReject: () => void;
}

const Row: React.FC<{ label: string; initial: number; final: number | null; strong?: boolean }> = ({ label, initial, final, strong }) => (
    <div className={`contents ${strong ? 'font-black text-slate-800 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}>
        <span>{label}</span>
        <span className="text-right">{withoutSymbol(formatCurrency(initial))}</span>
        <span className="text-right">{final === null ? '—' : withoutSymbol(formatCurrency(final))}</span>
        <span className="text-right">
            {final === null ? '—' : withoutSymbol(formatDifference({ ...budgetDifference(initial, final), percent: null }))}
        </span>
    </div>
);

const DocumentList: React.FC<{ title?: string; documents: OrderBudgetDocument[] }> = ({ title, documents }) => {
    if (!documents.length) return null;
    return (
        <div className="space-y-1">
            {title && <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500">{title}</p>}
            {documents.map(doc => (
                <div key={doc.id} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">attach_file</span>
                    <span className="flex-1 min-w-0 break-words">{`${doc.originalFileName} · ${formatFileSize(doc.fileSizeBytes)}`}</span>
                    <IconButton icon="open_in_new" size="sm" ariaLabel={`Abrir ${doc.originalFileName}`}
                        onClick={() => void openStoredDocument(doc)} />
                    <IconButton icon="download" size="sm" ariaLabel={`Baixar ${doc.originalFileName}`}
                        onClick={() => void saveStoredDocument(doc)} />
                </div>
            ))}
        </div>
    );
};

/** Botões de baixar de uma coluna da linha Documentos; "—" quando não há documento. */
const DownloadCell: React.FC<{ documents: OrderBudgetDocument[] }> = ({ documents }) => (
    <span className="flex flex-wrap items-center justify-end gap-1">
        {documents.length
            ? documents.map(doc => (
                <IconButton key={doc.id} icon="download" size="sm" ariaLabel={`Baixar ${doc.originalFileName}`}
                    title={doc.originalFileName} onClick={() => void saveStoredDocument(doc)} />
            ))
            : '—'}
    </span>
);

export const OrderBudgetCard: React.FC<OrderBudgetCardProps> = ({
    budget, canManage, canRemove, canDecide, onEdit, onDelete, onSubmit, onApprove, onReject,
}) => {
    const { label, badge } = STATUS[budget.status];
    const initialTotal = budgetTotal(budget.initial);
    const finalTotal = budget.final && budgetTotal(budget.final);
    const initialDocuments = budget.documents.filter(doc => doc.stage !== 'final');
    const finalDocuments = budget.documents.filter(doc => doc.stage === 'final');
    /** Aprovado o orçamento inicial: o documento final é o próprio inicial. */
    const approvedDocuments = budget.finalSource === 'new' ? finalDocuments
        : budget.finalSource === 'initial' ? initialDocuments : [];

    return (
        <li className="p-4 space-y-3 bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-800 dark:text-white break-words">{budget.description}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {budget.companyDescription}
                        {budget.number && ` · nº ${budget.number}`}
                        {` · ${formatDateInBrazil(budget.budgetDate, 'date')}`}
                        {budget.expiresAt && ` · válido até ${formatDateInBrazil(budget.expiresAt, 'date')}`}
                    </p>
                </div>
                <StatusBadge status={badge} label={label} size="sm" />
            </div>

            <div className="grid grid-cols-[auto_1fr_1fr_1fr] gap-x-2 gap-y-1 text-[11px] sm:text-xs tabular-nums">
                <span />
                {['Inicial', 'Final', 'Diferença'].map(title => (
                    <span key={title} className="text-right font-bold text-slate-400 dark:text-slate-500">{title}</span>
                ))}
                {BUDGET_CATEGORIES.map(category => (
                    <Row key={category.key} label={category.label} initial={budget.initial[category.key]}
                        final={budget.final ? budget.final[category.key] : null} />
                ))}
                <Row label="Total" strong initial={initialTotal} final={finalTotal} />
                <span className="self-center text-slate-600 dark:text-slate-300">Documentos</span>
                <DownloadCell documents={initialDocuments} />
                <DownloadCell documents={approvedDocuments} />
                <span />
            </div>
            {finalTotal !== null && (
                <p className="text-right text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                    {formatDifference(budgetDifference(initialTotal, finalTotal))}
                </p>
            )}

            {budget.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">{budget.notes}</p>
            )}
            {budget.decisionComments && (
                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">
                    <strong>{budget.status === 'rejected' ? 'Motivo: ' : 'Justificativa: '}</strong>
                    {budget.decisionComments}
                </p>
            )}

            {budget.finalSource && (
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {budget.finalSource === 'new' ? 'Aprovado com novo orçamento' : 'Aprovado o orçamento inicial'}
                </p>
            )}

            <DocumentList title={finalDocuments.length ? 'Documentos do orçamento inicial' : undefined} documents={initialDocuments} />
            <DocumentList title="Documentos do novo orçamento" documents={finalDocuments} />

            {(budget.submittedAt || budget.submittedBy || budget.decidedBy) && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {`Enviado por ${budget.submittedBy ?? '—'}`}
                    {budget.submittedAt && ` em ${formatDateInBrazil(budget.submittedAt, 'date')}`}
                    {budget.decidedBy && ` · ${label} por ${budget.decidedBy}`}
                    {budget.decidedAt && ` em ${formatDateInBrazil(budget.decidedAt, 'date')}`}
                </p>
            )}

            {(canManage || canRemove || canDecide) && (
                <div className="flex flex-wrap justify-end gap-2">
                    {canRemove && <Button type="button" size="sm" variant="danger" onClick={onDelete}>Excluir</Button>}
                    {canManage && <Button type="button" size="sm" variant="secondary" onClick={onEdit}>Editar</Button>}
                    {canManage && <Button type="button" size="sm" onClick={onSubmit}>Enviar para análise</Button>}
                    {canDecide && <Button type="button" size="sm" variant="secondary" onClick={onReject}>Rejeitar</Button>}
                    {canDecide && <Button type="button" size="sm" onClick={onApprove}>Aprovar</Button>}
                </div>
            )}
        </li>
    );
};
