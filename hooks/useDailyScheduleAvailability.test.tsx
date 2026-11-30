import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useDailyScheduleAvailability } from './useDailyScheduleAvailability';

const mockGet = jest.fn();
const mockSet = jest.fn();
const mockToastError = jest.fn();
jest.mock('sonner', () => ({ toast: { error: (...args: unknown[]) => mockToastError(...args) } }));
jest.mock('../services/dataService', () => ({
    dataService: {
        getDailyScheduleAvailability: (...args: unknown[]) => mockGet(...args),
        setDailyScheduleShift: (...args: unknown[]) => mockSet(...args),
    },
}));

const render = (departmentId?: string) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return renderHook(() => useDailyScheduleAvailability(departmentId, '2026-11-30'), {
        wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
};
const rows = [{ teamId: '1', shifts: ['TN'], monthFilled: true }];

beforeEach(() => { mockGet.mockReset(); mockSet.mockReset(); mockToastError.mockReset(); });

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

    it('liga o turno na hora, grava e recarrega', async () => {
        mockGet.mockResolvedValueOnce(rows).mockResolvedValue([{ teamId: '1', shifts: ['TN', 'TE'], monthFilled: true }]);
        let finish: () => void = () => {};
        mockSet.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
        const { result } = render('5');
        await waitFor(() => expect(result.current.availability['1']).toBeDefined());
        act(() => { void result.current.toggleShift('1', 'TE', true); });
        await waitFor(() => expect(result.current.availability['1']).toEqual({ status: 'available', shifts: ['TN', 'TE'] }));
        expect(mockSet).toHaveBeenCalledWith('1', '2026-11-30', 'TE', true);
        await act(async () => { finish(); });
        await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    });

    it('informa que há turno gravando até a gravação terminar', async () => {
        mockGet.mockResolvedValue(rows);
        let finish: () => void = () => {};
        mockSet.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
        const { result } = render('5');
        await waitFor(() => expect(result.current.availability['1']).toBeDefined());
        expect(result.current.isSavingShift).toBe(false);
        act(() => { void result.current.toggleShift('1', 'TE', true); });
        expect(result.current.isSavingShift).toBe(true);
        await act(async () => { finish(); });
        expect(result.current.isSavingShift).toBe(false);
    });

    it('toggleShift informa se gravou', async () => {
        mockGet.mockResolvedValue(rows);
        mockSet.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('x'));
        const { result } = render('5');
        await waitFor(() => expect(result.current.availability['1']).toBeDefined());
        let saved: boolean | undefined;
        await act(async () => { saved = await result.current.toggleShift('1', 'TE', true); });
        expect(saved).toBe(true);
        await act(async () => { saved = await result.current.toggleShift('1', 'TE', true); });
        expect(saved).toBe(false);
    });

    it('falha ao gravar: desfaz e avisa', async () => {
        mockGet.mockResolvedValue(rows);
        mockSet.mockRejectedValue(new Error('Este mês está fechado'));
        const { result } = render('5');
        await waitFor(() => expect(result.current.availability['1']).toBeDefined());
        await act(async () => { await result.current.toggleShift('1', 'TN', false); });
        await waitFor(() => expect(result.current.availability['1']).toEqual({ status: 'available', shifts: ['TN'] }));
        expect(mockToastError).toHaveBeenCalledWith('Turno não alterado: Este mês está fechado');
    });
});
