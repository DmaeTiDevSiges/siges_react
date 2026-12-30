import React from 'react';
import type { OrderBudget, OrderBudgetDocument, OrderBudgetStatus } from '../../types';
import { formatCurrency, formatDateInBrazil } from '../../utils/formatters';
import { budgetDifference, budgetTotal, formatDifference, hasPendingFinalNotice } from '../../utils/orderBudgets';
import { saveStoredDocument } from '../../utils/storedDocument';
import { BudgetActionButton } from './BudgetActionButton';
import { IconButton } from '../ui/IconButton';
import { StatusBadge, type StatusType } from '../ui/StatusBadge';
import { BUDGET_CATEGORIES } from './BudgetValueFields';

const STATUS: Record<OrderBudgetStatus, { label: string; badge: StatusType }> = {
    draft: { label: 'Rascunho', badge: 'inactive' },
    waiting: { label: 'Em análise', badge: 'pending' },
    approved: { label: 'Aprovado', badge: 'active' },
    rejected: { label: 'Rejeitado', badge: 'error' },
    cancelled: { label: 'Cancelado', badge: 'inactive' },
};

/** Na tabela o "R$" se repetiria em toda célula e não caberia no celular. */
const withoutSymbol = (text: string) => text.replace(/R\$\s*/, '');

interface OrderBudgetCardProps {
    budget: OrderBudget;
    canManage: boolean;
    /** Enviar para análise (permissão própria). */
    canSubmit: boolean;
    canRemove: boolean;
    canDecide: boolean;
    /** Em análise ou rejeitado: incluir/editar o orçamento final (documento e valores). */
    canProposeFinal?: boolean;
    onProposeFinal?: () => void;
    /** Rejeitado com o final já editado: devolver para análise. */
    canResubmit?: boolean;
    onResubmit?: () => void;
    /** Rejeitado: cancelar em definitivo. */
    canCancel?: boolean;
    onCancel?: () => void;
    /** Avisar os gestores da inclusão/alteração do orçamento final. */
    onNotifyFinal?: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onSubmit: () => void;
    onApprove: () => void;
    onReject: () => void;
}

/** Mesmas colunas em todas as linhas da tabela de valores. */
const GRID = 'grid grid-cols-[5.5rem_1fr_1fr_1fr] sm:grid-cols-[7rem_1fr_1fr_1fr] gap-x-2 px-3';

/** Custo: final abaixo do inicial é economia (verde); acima, acréscimo (âmbar). */
const differenceTone = (value: number) =>
    value < 0 ? 'text-emerald-600 dark:text-emerald-400' : value > 0 ? 'text-amber-600 dark:text-amber-400' : '';

const Row: React.FC<{ label: string; initial: number; final: number | null }> = ({ label, initial, final }) => {
    const difference = final === null ? null : budgetDifference(initial, final);
    return (
        <div className={`${GRID} py-1 text-slate-600 dark:text-slate-300`}>
            <span>{label}</span>
            <span className="text-right">{withoutSymbol(formatCurrency(initial))}</span>
            <span className="text-right">{final === null ? '—' : withoutSymbol(formatCurrency(final))}</span>
            <span className={`text-right ${difference ? differenceTone(difference.value) : ''}`}>
                {difference ? withoutSymbol(formatDifference({ ...difference, percent: null })) : '—'}
            </span>
        </div>
    );
};

const TotalRow: React.FC<{ initial: number; final: number | null }> = ({ initial, final }) => {
    const difference = final === null ? null : budgetDifference(initial, final);
    return (
        <div className={`${GRID} py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 font-black text-slate-800 dark:text-white`}>
            <span>Total</span>
            <span className="text-right">{withoutSymbol(formatCurrency(initial))}</span>
            <span className="text-right">{final === null ? '—' : withoutSymbol(formatCurrency(final))}</span>
            <span className={`text-right ${difference ? differenceTone(difference.value) : ''}`}>
                {difference ? withoutSymbol(formatDifference({ ...difference, percent: null })) : '—'}
                {difference?.percent != null && (
                    <span className="block text-[10px] font-bold">
                        {formatDifference(difference).replace(/\s.*$/, '')}
                    </span>
                )}
            </span>
        </div>
    );
};

/** Botões de baixar de uma coluna da linha Documentos; "—" quando não há documento. */
/** Botões de baixar de uma coluna da linha Documentos; "—" quando não há documento nem ação. */
const DownloadCell: React.FC<{ documents: OrderBudgetDocument[]; action?: React.ReactNode }> = ({ documents, action }) => (
    <span className="flex flex-wrap items-center justify-end gap-1">
        {documents.map(doc => (
            <IconButton key={doc.id} icon="download" size="sm" ariaLabel={`Baixar ${doc.originalFileName}`}
                title={doc.originalFileName} onClick={() => void saveStoredDocument(doc)} />
        ))}
        {action}
        {!documents.length && !action && '—'}
    </span>
);

const DECISION: Record<'approved' | 'rejected', { icon: string; box: string; title: string }> = {
    approved: {
        icon: 'task_alt',
        box: 'bg-emerald-50 border-emerald-100 dark:bg-emerald-500/10 dark:border-emerald-500/20',
        title: 'text-emerald-700 dark:text-emerald-300',
    },
    rejected: {
        icon: 'cancel',
        box: 'bg-red-50 border-red-100 dark:bg-red-500/10 dark:border-red-500/20',
        title: 'text-red-700 dark:text-red-300',
    },
};

export const OrderBudgetCard: React.FC<OrderBudgetCardProps> = ({
    budget, canManage, canSubmit, canRemove, canDecide, canProposeFinal, onProposeFinal, canResubmit, onResubmit, canCancel, onCancel, onNotifyFinal, onEdit, onDelete, onSubmit, onApprove, onReject,
}) => {
    const { label, badge } = STATUS[budget.status];
    const initialTotal = budgetTotal(budget.initial);
    const finalTotal = budget.final && budgetTotal(budget.final);
    const initialDocuments = budget.documents.filter(doc => doc.stage !== 'final');
    const finalDocuments = budget.documents.filter(doc => doc.stage === 'final');
    /** Aprovado o orçamento inicial: o documento final é o próprio inicial. */
    /** Aprovado o inicial: o documento final é o próprio inicial. Em análise ou rejeitado: o final proposto. */
    const approvedDocuments = budget.finalSource === 'initial' ? initialDocuments : finalDocuments;
    // Visível em toda a análise; destacado quando há alteração do final ainda não avisada.
    const canNotifyFinal = !!canProposeFinal && !!onNotifyFinal && budget.status === 'waiting';
    const pendingNotice = hasPendingFinalNotice(budget);
    const cancelled = budget.status === 'cancelled';
    /** Reenviado ou cancelado: o motivo da rejeição continua à vista. */
    const previousRejection = (budget.status === 'waiting' || cancelled) && !!budget.decidedAt && !!budget.decisionComments;
    const rejected = budget.status === 'rejected' || previousRejection;
    const decision = rejected ? DECISION.rejected : budget.status === 'approved' ? DECISION.approved : null;
    // No rejeitado o botão é sempre "Editar", mesmo sem orçamento final ainda.
    const editsFinal = finalDocuments.length > 0 || budget.status === 'rejected';

    return (
        <li className="p-4 space-y-3 bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-800 dark:text-white break-words">{budget.description}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {[
                            budget.number && `nº ${budget.number}`,
                            formatDateInBrazil(budget.budgetDate, 'date'),
                            budget.expiresAt && `válido até ${formatDateInBrazil(budget.expiresAt, 'date')}`,
                        ].filter(Boolean).join(' · ')}
                    </p>
                </div>
                <StatusBadge status={badge} label={label} size="sm" />
            </div>

            <div className="@container rounded-lg border border-slate-100 dark:border-slate-800 overflow-hidden text-[11px] sm:text-xs tabular-nums">
                <div className={`${GRID} py-1.5 bg-slate-50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500`}>
                    <span />
                    {['Inicial', 'Final', 'Diferença'].map(title => <span key={title} className="text-right">{title}</span>)}
                </div>
                <div className="py-1">
                    {BUDGET_CATEGORIES.map(category => (
                        <Row key={category.key} label={category.label} initial={budget.initial[category.key]}
                            final={budget.final ? budget.final[category.key] : null} />
                    ))}
                </div>
                <TotalRow initial={initialTotal} final={finalTotal} />
                <div className={`${GRID} py-1 items-center border-t border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300`}>
                    <span className="self-center">Documentos</span>
                    <DownloadCell documents={initialDocuments} />
                    <DownloadCell documents={approvedDocuments} action={canProposeFinal && onProposeFinal ? (
                        <BudgetActionButton compact tone="neutral" icon={editsFinal ? 'edit' : 'add'} onClick={onProposeFinal}
                            aria-label={editsFinal ? 'Editar orçamento final' : 'Novo orçamento final'}>
                            {editsFinal ? 'Editar' : 'Novo'}
                        </BudgetActionButton>
                    ) : undefined} />
                    {canNotifyFinal && (
                        // Cartão estreito: linha própria, porque o botão não cabe na quarta coluna.
                        <span className="col-span-4 flex justify-end py-1 @3xl:col-span-1 @3xl:py-0">
                            <BudgetActionButton compact tone={pendingNotice ? 'primary' : 'neutral'} icon="campaign" onClick={onNotifyFinal}>
                                Notificar alterações
                            </BudgetActionButton>
                        </span>
                    )}
                </div>
            </div>

            {budget.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">
                    <strong>Observação: </strong>{budget.notes}
                </p>
            )}

            {cancelled && (
                <div className="flex gap-2 p-3 rounded-lg border border-line bg-surface-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-fg-muted">block</span>
                    <div className="min-w-0 flex-1 space-y-1 text-xs text-fg-muted">
                        <p className="font-bold text-fg">Cancelado</p>
                        {budget.cancelComments && (
                            <p className="whitespace-pre-wrap break-words"><strong>Observação: </strong>{budget.cancelComments}</p>
                        )}
                        {budget.cancelledBy && (
                            <p className="text-[11px]">
                                {`Por ${budget.cancelledBy}`}
                                {budget.cancelledAt && ` em ${formatDateInBrazil(budget.cancelledAt, 'date')}`}
                            </p>
                        )}
                    </div>
                </div>
            )}

            {decision && (
                <div className={`flex gap-2 p-3 rounded-lg border ${decision.box}`}>
                    <span aria-hidden="true" className={`material-symbols-outlined text-[20px] ${decision.title}`}>{decision.icon}</span>
                    <div className="min-w-0 flex-1 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <p className={`font-bold ${decision.title}`}>
                            {previousRejection ? 'Rejeição anterior' : budget.finalSource === 'new' ? 'Aprovado com novo orçamento'
                                : budget.finalSource === 'initial' ? 'Aprovado o orçamento inicial' : label}
                        </p>
                        {budget.decisionComments && (
                            <p className="whitespace-pre-wrap break-words">
                                <strong>{rejected ? 'Motivo: ' : 'Justificativa: '}</strong>
                                {budget.decisionComments}
                            </p>
                        )}
                        {budget.decidedBy && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {`Por ${budget.decidedBy}`}
                                {budget.decidedAt && ` em ${formatDateInBrazil(budget.decidedAt, 'date')}`}
                            </p>
                        )}
                    </div>
                </div>
            )}

            {(canManage || canSubmit || canResubmit || canCancel || canRemove || canDecide) && (
                // Celular: botões dividem a linha; web: à direita, no tamanho do texto.
                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 [&>button]:flex-1 sm:[&>button]:flex-none">
                    {canRemove && <BudgetActionButton tone="danger" icon="delete" onClick={onDelete}>Excluir</BudgetActionButton>}
                    {canManage && <BudgetActionButton tone="neutral" icon="edit" onClick={onEdit}>Editar</BudgetActionButton>}
                    {canSubmit && <BudgetActionButton tone="primary" icon="send" onClick={onSubmit}>Enviar para análise</BudgetActionButton>}
                    {canCancel && <BudgetActionButton tone="danger-outline" icon="block" onClick={onCancel}>Cancelar orçamento</BudgetActionButton>}
                    {canResubmit && <BudgetActionButton tone="primary" icon="send" onClick={onResubmit}>Reenviar para Análise</BudgetActionButton>}
                    {canDecide && <BudgetActionButton tone="danger-outline" icon="close" onClick={onReject}>Rejeitar</BudgetActionButton>}
                    {canDecide && <BudgetActionButton tone="success" icon="check" onClick={onApprove}>Aprovar</BudgetActionButton>}
                </div>
            )}
        </li>
    );
};
