import React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { OrdersBreakdownGroup, OrdersBreakdownItem, Period } from '../../../types/assetsManagement';
import { dataService } from '../../../services/dataService';
import { formatCurrency, formatDateInBrazil } from '../../../utils/formatters';
import { Loading } from '../../ui/Loading';
import { Modal } from '../../ui/Modal';
import { MUTED } from './styles';

/** Total calculado no banco (busca as OS) ou na tela (já traz as OS). */
export type OrdersBreakdownRequest =
    | { title: string; group: OrdersBreakdownGroup; key: string | null }
    | { title: string; items: OrdersBreakdownItem[] };

interface OrdersBreakdownModalProps {
    request: OrdersBreakdownRequest | null;
    period: Period;
    contractIds: string[];
    userId?: string;
    onClose: () => void;
    onOpenOrder: (orderId: string) => void;
}

/** As OS que formaram um total da tela. */
export const OrdersBreakdownModal: React.FC<OrdersBreakdownModalProps> = ({ request, period, contractIds, userId, onClose, onOpenOrder }) => {
    const remote = request && 'group' in request ? request : null;
    const query = useQuery({
        queryKey: ['assets-management-orders', userId, period, contractIds, remote?.group, remote?.key],
        queryFn: () => dataService.getAssetsManagementOrders(period, contractIds, remote!.group, remote!.key),
        enabled: !!remote,
    });
    const data = request && 'items' in request ? { total: request.items.length, items: request.items } : query.data;

    return (
        <Modal isOpen={!!request} onClose={onClose} title={request?.title ?? ''} maxWidth="lg">
            {!data && !query.isError ? (
                <div className="py-10 flex justify-center"><Loading size="md" /></div>
            ) : !data ? (
                <div className="py-8 text-center text-sm text-slate-500 space-y-2">
                    <p>Não foi possível carregar as OS.</p>
                    <button type="button" className="min-h-[44px] text-primary font-bold" onClick={() => query.refetch()}>Tentar de novo</button>
                </div>
            ) : data.items.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">Nenhuma OS no filtro.</p>
            ) : (
                <>
                    {data.total > data.items.length && <p className={`${MUTED} mb-2`}>{`Mostrando as ${data.items.length} mais recentes de ${data.total}.`}</p>}
                    <ul>
                        {data.items.map((item, index) => (
                            // A mesma OS pode aparecer uma vez para cada ativo.
                            <li key={`${item.orderId}-${index}`} className="border-t border-slate-100 dark:border-slate-800">
                                <button type="button" onClick={() => onOpenOrder(item.orderId)} className="w-full min-h-[52px] py-2 px-1 text-left text-xs text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                    <span className="flex justify-between gap-3 text-sm font-bold text-slate-800 dark:text-white">
                                        <span>{item.orderMask}</span><span className="tabular-nums whitespace-nowrap">{formatCurrency(item.cost)}</span>
                                    </span>
                                    <span className="block break-words">{[formatDateInBrazil(item.startedAt, 'date'), item.assetName, item.unitName, item.cause].filter(Boolean).join(' · ')}</span>
                                    {item.note && <span className="block font-bold">{item.note}</span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </Modal>
    );
};
