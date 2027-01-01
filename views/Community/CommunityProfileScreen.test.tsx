import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = { getCommunityProfile: jest.fn(), getCommunityFeed: jest.fn() };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('../../services/media/r2Service', () => ({ r2Service: {} }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { CommunityProfileScreen } from './CommunityProfileScreen';
import { makePost, person } from '../../tests/communityFixtures';

const open = () => {
    const props = { userId: '2', onOpenPost: jest.fn(), onOpenProfile: jest.fn(), onOpenFeed: jest.fn() };
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <CommunityProfileScreen {...props} />
        </QueryClientProvider>,
    );
    return props;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityProfile.mockReset().mockResolvedValue({
        person: person('2', 'Ana'), badges: [{ code: 'TOP_1', name: 'Primeiro lugar', year: 2026, month: 11 }],
    });
    mockData.getCommunityFeed.mockReset().mockResolvedValue({ pinned: [], posts: [makePost()] });
});

it('mostra cargo, equipe, empresa, conquistas e as publicações da pessoa', async () => {
    const { onOpenPost } = open();
    expect(await screen.findByRole('heading', { name: 'Ana' })).toBeTruthy();
    expect(screen.getAllByText('Técnico · Equipe 1 · DMAE').length).toBeGreaterThan(0);
    expect(screen.getByText('Primeiro lugar')).toBeTruthy();
    expect(screen.getByText('Nov 2026')).toBeTruthy();
    expect(await screen.findByText('Bom dia, pessoal')).toBeTruthy();
    expect(mockData.getCommunityProfile).toHaveBeenCalledWith('2');
    expect(mockData.getCommunityFeed).toHaveBeenCalledWith({ scope: 'all', authorId: '2', beforeId: undefined });
    fireEvent.click(screen.getByRole('button', { name: '2 comentários' }));
    expect(onOpenPost).toHaveBeenCalledWith('10');
});

it('sem conquistas, a seção não aparece', async () => {
    mockData.getCommunityProfile.mockResolvedValue({ person: person('2', 'Ana'), badges: [] });
    open();
    await screen.findByRole('heading', { name: 'Ana' });
    expect(screen.queryByText('Conquistas')).toBeNull();
});

it('null: avisa e leva à Comunidade, sem buscar publicações', async () => {
    mockData.getCommunityProfile.mockResolvedValue(null);
    const { onOpenFeed } = open();
    expect(await screen.findByText('Perfil não disponível')).toBeTruthy();
    expect(mockData.getCommunityFeed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ir para a Comunidade' }));
    expect(onOpenFeed).toHaveBeenCalled();
});

it('erro mostra a causa e tenta de novo', async () => {
    mockData.getCommunityProfile.mockRejectedValueOnce(new Error('Sem conexão.'));
    open();
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Ana' })).toBeTruthy();
});
