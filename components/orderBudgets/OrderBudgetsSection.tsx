import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Order, OrderBudget, User } from '../../types';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { dataService } from '../../services/dataService';
import { formatCurrency } from '../../utils/formatters';
import { budgetDifference, formatDifference, summarizeBudgets } from '../../utils/orderBudgets';
import { Button } from '../ui/Button';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { Loading } from '../ui/Loading';
import { Modal } from '../ui/Modal';
import { OrderBudgetCard } from './OrderBudgetCard';
import { OrderBudgetDecisionModal } from './OrderBudgetDecisionModal';
import { OrderBudgetFormModal } from './OrderBudgetFormModal';

const ROUTE = 'orders_budgets';

type Dialog =
    | { kind: 'form'; budget?: OrderBudget }
    | { kind: 'delete' | 'submit' | 'approve' | 'reject'; budget: OrderBudget };

const Message: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">{children}</div>
);

const Summary: React.FC<{ budgets: OrderBudget[] }> = ({ budgets }) => {
    const { approved, waiting } = summarizeBudgets(budgets);
    if (!approved.count && !waiting.count) return null;
    return (
        <div data-testid="budgets-summary" className="flex-1 min-w-[220px] space-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            {approved.count > 0 && (
                <p>
                    <strong>Aprovados: </strong>
                    {`inicial ${formatCurrency(approved.initial)} · final ${formatCurrency(approved.final)} · `}
                    <strong>{formatDifference(budgetDifference(approved.initial, approved.final))}</strong>
                </p>
            )}
            {waiting.count > 0 && (
                <p>
                    <strong>Em análise: </strong>
                    {`${waiting.count} ${waiting.count === 1 ? 'orçamento' : 'orçamentos'} · ${formatCurrency(waiting.total)}`}
                </p>
            )}
        </div>
    );
};

/** Aba Orçamentos da OS. Só funciona com internet; as regras valem também no banco. */
export const OrderBudgetsSection: React.FC<{ order: Order; currentUser: User | null }> = ({ order, currentUser }) => {
    const { isConnected } = useNetworkStatus();
    const { canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const [busy, setBusy] = useState(false);

    const isSuper = !!currentUser?.isAdminSuper;

    const { data: budgets = [], isPending, isError, refetch } = useQuery({
        queryKey: ['order-budgets', order.id],
        queryFn: () => dataService.getOrderBudgets(order.id),
        enabled: isConnected,
    });
    // Se falhar, a lista continua visível, só sem os botões de decisão.
    const { data: managers = [] } = useQuery({
        queryKey: ['contract-managers', order.contractId],
        queryFn: () => dataService.getContractManagers(order.contractId!),
        enabled: isConnected && !!order.contractId && !isSuper,
    });
    // `null` = usuário sem empresa; `undefined` = ainda carregando.
    const { data: company } = useQuery({
        queryKey: ['order-budget-company', currentUser?.id],
        queryFn: () => dataService.getOrderBudgetCompany(),
        enabled: isConnected && !!currentUser,
    });

    const canDecide = isSuper || managers.some(manager =>
        String(manager.managerId) === String(currentUser?.id) && manager.role?.toLowerCase() === 'manager');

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
                    <div className="ml-auto text-right space-y-1">
                        <Button type="button" size="sm" disabled={!company} onClick={() => setDialog({ kind: 'form' })}>
                            Novo orçamento
                        </Button>
                        {company === null && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">Seu usuário não tem empresa cadastrada.</p>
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
                        const ownDraft = budget.status === 'draft' && budget.companyId === company?.id;
                        return (
                            <OrderBudgetCard
                                key={budget.id}
                                budget={budget}
                                canManage={ownDraft && canEdit(ROUTE)}
                                canRemove={ownDraft && canDelete(ROUTE)}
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
