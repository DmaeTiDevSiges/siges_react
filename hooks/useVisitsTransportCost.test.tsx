import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useVisitsTransportCost } from './useVisitsTransportCost';
import { dataService } from '../services/dataService';

jest.mock('../services/dataService', () => ({ dataService: { getVisitsTransportCosts: jest.fn() } }));
const getCosts = dataService.getVisitsTransportCosts as jest.Mock;

const run = (visits: any[]) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return renderHook(() => useVisitsTransportCost(visits), {
        wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
};

it('mostra o custo/Km sem alterar a visita original', async () => {
    getCosts.mockResolvedValue({ '1': { totalByLine: {}, delta: 38, assetsAmount: 2 } });
    const visits = [{ id: '1', vehiclesValue: 12, totalValue: 112 }, { id: '2', vehiclesValue: 0, totalValue: 5 }, { id: '1' }];
    const { result } = run(visits);
    await waitFor(() => expect(result.current[0]).toEqual({ id: '1', vehiclesValue: 50, totalValue: 150 }));
    expect(result.current[1]).toBe(visits[1]);
    // Sem total conhecido não inventa valor
    expect(result.current[2]).toBe(visits[2]);
    expect(visits[0]).toEqual({ id: '1', vehiclesValue: 12, totalValue: 112 });
});

it('em falha mantém os valores gravados', async () => {
    getCosts.mockRejectedValue(new Error('offline'));
    const visits = [{ id: '1', vehiclesValue: 12, totalValue: 112 }];
    const { result } = run(visits);
    await waitFor(() => expect(getCosts).toHaveBeenCalled());
    expect(result.current).toBe(visits);
});
