import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = { getCommunityBlocked: jest.fn(), setCommunityBlock: jest.fn() };
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a) } }));

import { BlockedPeopleModal } from './BlockedPeopleModal';
import { person } from '../../tests/communityFixtures';

const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BlockedPeopleModal isOpen onClose={jest.fn()} />
    </QueryClientProvider>,
);

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityBlocked.mockReset().mockResolvedValue([person('2', 'Ana')]);
    mockData.setCommunityBlock.mockReset().mockResolvedValue(undefined);
});

it('lista, desbloqueia e atualiza a lista', async () => {
    open();
    const unblock = await screen.findByRole('button', { name: 'Desbloquear Ana' });
    mockData.getCommunityBlocked.mockResolvedValue([]);
    fireEvent.click(unblock);
    expect(await screen.findByText('Você não bloqueou ninguém')).toBeTruthy();
    expect(mockData.setCommunityBlock).toHaveBeenCalledWith('2', false);
});

it('erro ao desbloquear mantém a pessoa e avisa', async () => {
    mockData.setCommunityBlock.mockRejectedValue(new Error('Sem conexão.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Desbloquear Ana' }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Sem conexão.'));
    expect(screen.getByText('Ana')).toBeTruthy();
});

it('erro ao carregar oferece tentar de novo', async () => {
    mockData.getCommunityBlocked.mockRejectedValueOnce(new Error('Sem conexão.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Ana')).toBeTruthy();
});
