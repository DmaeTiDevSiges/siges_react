import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = {
    getCommunityProfile: jest.fn(), getCommunityFeed: jest.fn(), getCommunityRulesAccepted: jest.fn(),
    setCommunityBlock: jest.fn(), reportCommunityContent: jest.fn(),
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('../../services/media/r2Service', () => ({ r2Service: {} }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { CommunityProfileScreen } from './CommunityProfileScreen';
import { makePost, person } from '../../tests/communityFixtures';

const open = (currentUserId = '7') => {
    const props = { userId: '2', currentUserId, onOpenPost: jest.fn(), onOpenProfile: jest.fn(), onOpenFeed: jest.fn() };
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
    mockData.getCommunityRulesAccepted.mockReset().mockResolvedValue(true);
    mockData.setCommunityBlock.mockReset().mockResolvedValue(undefined);
    mockData.reportCommunityContent.mockReset().mockResolvedValue(true);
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

it('bloquear pede confirmação e volta ao feed', async () => {
    const { onOpenFeed } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Bloquear Ana' }));
    expect(mockData.setCommunityBlock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(onOpenFeed).toHaveBeenCalled());
    expect(mockData.setCommunityBlock).toHaveBeenCalledWith('2', true);
});

it('erro ao bloquear mantém o perfil', async () => {
    mockData.setCommunityBlock.mockRejectedValue(new Error('Sem conexão.'));
    const { onOpenFeed } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Bloquear Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(mockData.setCommunityBlock).toHaveBeenCalled());
    expect(onOpenFeed).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Ana' })).toBeTruthy();
});

it('denuncia a pessoa', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Denunciar perfil de Ana' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar denúncia' }));
    await waitFor(() => expect(mockData.reportCommunityContent).toHaveBeenCalledWith({ target: { userId: '2' }, reason: 'OTHER', comments: '' }));
});

it('no próprio perfil não há bloquear nem denunciar', async () => {
    mockData.getCommunityFeed.mockResolvedValue({ pinned: [], posts: [] });
    open('2');
    await screen.findByRole('heading', { name: 'Ana' });
    expect(screen.queryByRole('button', { name: /bloquear|denunciar/i })).toBeNull();
});
