import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useDailyScheduleAvailability } from './useDailyScheduleAvailability';

const mockGet = jest.fn();
jest.mock('../services/dataService', () => ({
    dataService: { getDailyScheduleAvailability: (...args: unknown[]) => mockGet(...args) },
}));

const render = (departmentId?: string) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return renderHook(() => useDailyScheduleAvailability(departmentId, '2026-11-30'), {
        wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
};
const rows = [{ teamId: '1', shifts: ['TN'], monthFilled: true }];

beforeEach(() => mockGet.mockReset());

describe('useDailyScheduleAvailability', () => {
    it('sem departamento não consulta', () => {
        const { result } = render(undefined);
        expect(mockGet).not.toHaveBeenCalled();
        expect(result.current.availability).toEqual({});
    });

    it('devolve a situação por equipe', async () => {
        mockGet.mockResolvedValue(rows);
        const { result } = render('5');
        await waitFor(() => expect(result.current.availability['1']?.status).toBe('available'));
        expect(mockGet).toHaveBeenCalledWith('5', '2026-11-30');
    });

    it('erro depois do sucesso apaga os selos', async () => {
        mockGet.mockResolvedValueOnce(rows).mockRejectedValue(new Error('sem rede'));
        const { result } = render('5');
        await waitFor(() => expect(result.current.availability['1']).toBeDefined());
        act(() => result.current.refetch());
        await waitFor(() => expect(result.current.availability).toEqual({}));
    });
});
