import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import { summarizeBudgets } from '../utils/orderBudgets';
import { useNetworkStatus } from './useNetworkStatus';

/**
 * Contagens das abas dos Detalhes da OS. A aba aberta já busca a própria lista:
 * ela informa o total por `set…Count` e a consulta daqui não se repete.
 */
export const useOrderTabCounts = (orderId: string, { activeTab, canViewBudgets }: { activeTab: string; canViewBudgets: boolean }) => {
    const queryClient = useQueryClient();
    const { isConnected } = useNetworkStatus();

    const { data: visits } = useQuery({
        queryKey: ['order-visits-count', orderId],
        queryFn: async () => (await dataService.getVisitsByOrderId(orderId))?.length ?? 0,
        enabled: !!orderId && activeTab !== 'Visitas',
    });
    const { data: alerts } = useQuery({
        queryKey: ['order-alerts-count', orderId],
        queryFn: async () => (await dataService.getAlertsByOrderId(orderId))?.length ?? 0,
        enabled: !!orderId && activeTab !== 'Alertas',
    });
    // Mesma chave da aba Orçamentos: uma busca só, e a contagem acompanha envio e decisão.
    const { data: budgets } = useQuery({
        queryKey: ['order-budgets', orderId],
        queryFn: () => dataService.getOrderBudgets(orderId),
        enabled: !!orderId && canViewBudgets && isConnected,
    });

    const setVisitsCount = useCallback((count: number) => {
        queryClient.setQueryData(['order-visits-count', orderId], count);
    }, [queryClient, orderId]);
    const setAlertsCount = useCallback((count: number) => {
        queryClient.setQueryData(['order-alerts-count', orderId], count);
    }, [queryClient, orderId]);

    return {
        counts: { visits, alerts, budgetsWaiting: budgets ? summarizeBudgets(budgets).waiting.count : undefined },
        setVisitsCount,
        setAlertsCount,
    };
};
