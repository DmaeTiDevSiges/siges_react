import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HELP_GUIDES_FIXTURE as GUIDES } from '../utils/helpGuides.fixture';

const mockGet = jest.fn();
jest.mock('../services/dataService', () => ({ dataService: { getHelpGuides: () => mockGet() } }));
import { useHelpGuides } from './useHelpGuides';

const run = (enabled = true) => renderHook(() => useHelpGuides(enabled), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
    ),
});

beforeEach(() => { localStorage.clear(); mockGet.mockReset(); });

it('sem internet usa a última lista guardada', async () => {
    mockGet.mockResolvedValue(GUIDES);
    const first = run();
    await waitFor(() => expect(first.result.current.data).toEqual(GUIDES));
    first.unmount();
    mockGet.mockRejectedValue(new Error('sem internet'));
    const second = run();
    expect(second.result.current.data).toEqual(GUIDES);
    await waitFor(() => expect(second.result.current.isFetching).toBe(false));
    expect(second.result.current.data).toEqual(GUIDES);
    expect(second.result.current.isError).toBe(false);
});

it('sem internet e sem lista guardada: erro', async () => {
    mockGet.mockRejectedValue(new Error('sem internet'));
    const { result } = run();
    await waitFor(() => expect(result.current.isError).toBe(true));
});

it('desligado (sem usuário) não consulta', () => {
    run(false);
    expect(mockGet).not.toHaveBeenCalled();
});
