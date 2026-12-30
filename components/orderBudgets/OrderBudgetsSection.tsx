import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Order, OrderBudget, User } from '../../types';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { dataService } from '../../services/dataService';
import { formatCurrency } from '../../utils/formatters';
import { canResubmitBudget, summarizeBudgets } from '../../utils/orderBudgets';
import { ButtonNew } from '../ui/ButtonNew';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { Loading } from '../ui/Loading';
import { Modal } from '../ui/Modal';
import { OrderBudgetCancelModal } from './OrderBudgetCancelModal';
import { OrderBudgetCard } from './OrderBudgetCard';
import { OrderBudgetDecisionModal } from './OrderBudgetDecisionModal';
import { OrderBudgetFinalModal } from './OrderBudgetFinalModal';
import { OrderBudgetFormModal } from './OrderBudgetFormModal';

const ROUTE = 'orders_budgets';
const DECIDE_ROUTE = 'orders_budgets_approve_disapprove';
const SUBMIT_ROUTE = 'orders_budgets_send_to_approve';

type Dialog =
    | { kind: 'form'; budget?: OrderBudget }
    | { kind: 'delete' | 'submit' | 'resubmit' | 'cancel' | 'approve' | 'reject' | 'final'; budget: OrderBudget };

const Message: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">{children}</div>
);

const Summary: React.FC<{ budgets: OrderBudget[] }> = ({ budgets }) => {
    const { waiting } = summarizeBudgets(budgets);
    if (!waiting.count) return null;
    return (
        <div data-testid="budgets-summary" className="flex-1 min-w-[220px] space-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <p>
                <strong>Em análise: </strong>
                {`${waiting.count} ${waiting.count === 1 ? 'orçamento' : 'orçamentos'} · ${formatCurrency(waiting.total)}`}
            </p>
        </div>
    );
};

/** Aba Orçamentos da OS. Só funciona com internet; as regras valem também no banco. */
export const OrderBudgetsSection: React.FC<{ order: Order; currentUser: User | null }> = ({ order }) => {
    const { isConnected } = useNetworkStatus();
    const { canView, canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const [busy, setBusy] = useState(false);

    const { data: budgets = [], isPending, isError, refetch } = useQuery({
        queryKey: ['order-budgets', order.id],
        queryFn: () => dataService.getOrderBudgets(order.id),
        enabled: isConnected,
    });
    // O orçamento é sempre da prestadora da OS (o banco grava). `null` = OS sem prestadora; `undefined` = carregando.
    const { data: company } = useQuery({
        queryKey: ['order-budget-company', order.id],
        queryFn: () => dataService.getOrderBudgetCompany(order.id),
        enabled: isConnected,
    });

    /** Aprovar e rejeitar: permissão própria (o banco confere a mesma). */
    const canDecide = canView(DECIDE_ROUTE);

    const reload = () => queryClient.invalidateQueries({ queryKey: ['order-budgets', order.id] });
    const closeAndReload = () => {
        setDialog(null);
        void reload();
    };

    /** Recarrega também no erro: a causa comum é a tela estar desatualizada. */
    const run = async (action: () => Promise<void>, success: string) => {
        setBusy(true);
        try {
            await action();
            toast.success(success);
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível concluir.');
        } finally {
            setBusy(false);
            closeAndReload();
        }
    };

    const list = (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Summary budgets={budgets} />
                {canCreate(ROUTE) && (
                    <div className="ml-auto flex flex-col items-end gap-1">
                        <ButtonNew aria-label="Novo orçamento" title="Novo orçamento" disabled={!company}
                            onClick={() => setDialog({ kind: 'form' })} />
                        {company === null && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">A OS ainda não tem empresa responsável.</p>
                        )}
                    </div>
                )}
            </div>

            {isError ? (
                <Message>
                    <p>Não foi possível carregar os orçamentos.</p>
                    <button type="button" className="text-primary font-bold" onClick={() => refetch()}>Tentar de novo</button>
                </Message>
            ) : isPending ? (
                <Loading overlay={false} />
            ) : budgets.length === 0 ? (
                <Message>Nenhum orçamento nesta OS.</Message>
            ) : (
                <ul className="space-y-3">
                    {budgets.map(budget => {
                        const draft = budget.status === 'draft';
                        return (
                            <OrderBudgetCard
                                key={budget.id}
                                budget={budget}
                                canManage={draft && canEdit(ROUTE)}
                                canSubmit={draft && canView(SUBMIT_ROUTE)}
                                canProposeFinal={(budget.status === 'waiting' || budget.status === 'rejected') && canView(SUBMIT_ROUTE)}
                                canResubmit={canResubmitBudget(budget) && canView(SUBMIT_ROUTE)}
                                canCancel={budget.status === 'rejected' && canView(SUBMIT_ROUTE)}
                                onCancel={() => setDialog({ kind: 'cancel', budget })}
                                onResubmit={() => setDialog({ kind: 'resubmit', budget })}
                                onProposeFinal={() => setDialog({ kind: 'final', budget })}
                                onNotifyFinal={() => void run(async () => { await dataService.notifyOrderBudgetFinalChange(budget.id); }, 'Gestores notificados.')}
                                canRemove={draft && canDelete(ROUTE)}
                                canDecide={budget.status === 'waiting' && canDecide}
                                onEdit={() => setDialog({ kind: 'form', budget })}
                                onDelete={() => setDialog({ kind: 'delete', budget })}
                                onSubmit={() => setDialog({ kind: 'submit', budget })}
                                onApprove={() => setDialog({ kind: 'approve', budget })}
                                onReject={() => setDialog({ kind: 'reject', budget })}
                            />
                        );
                    })}
                </ul>
            )}
        </>
    );

    return (
        <div className="space-y-4">
            {/* Os modais ficam fora da troca: uma queda de conexão não pode descartar o que foi digitado. */}
            {isConnected ? list : <Message>Os orçamentos exigem conexão com a internet.</Message>}

            {dialog?.kind === 'form' && (
                <OrderBudgetFormModal
                    orderId={order.id}
                    companyName={dialog.budget?.companyDescription || company?.name || ''}
                    budget={dialog.budget}
                    onClose={() => setDialog(null)}
                    onSaved={closeAndReload}
                />
            )}
            {dialog?.kind === 'final' && (
                <OrderBudgetFinalModal budget={dialog.budget} onClose={() => setDialog(null)} onSaved={closeAndReload} />
            )}
            {(dialog?.kind === 'approve' || dialog?.kind === 'reject') && (
                <OrderBudgetDecisionModal
                    budget={dialog.budget}
                    mode={dialog.kind}
                    onClose={() => setDialog(null)}
                    onDecided={closeAndReload}
                />
            )}
            {dialog?.kind === 'submit' && (
                <Modal
                    isOpen
                    onClose={busy ? () => { } : () => setDialog(null)}
                    title="Enviar para análise"
                    onConfirm={() => void run(() => dataService.submitOrderBudget(dialog.budget.id), 'Orçamento enviado para análise.')}
                    confirmLabel="Confirmar envio"
                    confirmLoading={busy}
                >
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Depois do envio, os valores e os documentos não podem mais ser alterados.
                    </p>
                </Modal>
            )}
            {dialog?.kind === 'cancel' && (
                <OrderBudgetCancelModal
                    budget={dialog.budget}
                    busy={busy}
                    onClose={() => setDialog(null)}
                    onConfirm={comments => void run(() => dataService.cancelOrderBudget(dialog.budget.id, comments), 'Orçamento cancelado.')}
                />
            )}
            {dialog?.kind === 'resubmit' && (
                <Modal
                    isOpen
                    onClose={busy ? () => { } : () => setDialog(null)}
                    title="Reenviar para Análise"
                    onConfirm={() => void run(() => dataService.resubmitOrderBudget(dialog.budget.id), 'Orçamento reenviado para análise.')}
                    confirmLabel="Confirmar reenvio"
                    confirmLoading={busy}
                >
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        O orçamento volta para análise com o orçamento final corrigido, e os gestores do contrato são notificados.
                    </p>
                </Modal>
            )}
            <ConfirmDeleteModal
                isOpen={dialog?.kind === 'delete'}
                onClose={() => setDialog(null)}
                onConfirm={() => {
                    if (dialog?.kind === 'delete') void run(() => dataService.deleteOrderBudget(dialog.budget.id), 'Orçamento excluído.');
                }}
                isLoading={busy}
                title="Excluir orçamento"
                description={<>Excluir o orçamento <strong>{dialog?.budget?.description}</strong>?</>}
            />
        </div>
    );
};
