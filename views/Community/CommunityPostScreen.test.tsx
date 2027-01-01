import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = { getCommunityPost: jest.fn(), getCommunityComments: jest.fn(), deleteCommunityPost: jest.fn(), getCommunityRulesAccepted: jest.fn(), setCommunityBlock: jest.fn() };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('../../services/media/r2Service', () => ({ r2Service: {} }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { CommunityPostScreen } from './CommunityPostScreen';
import { makeComment, makePost } from '../../tests/communityFixtures';

const open = () => {
    const props = { postId: '10', currentUserId: '7', onOpenProfile: jest.fn(), onOpenFeed: jest.fn() };
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <CommunityPostScreen {...props} />
        </QueryClientProvider>,
    );
    return props;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityPost.mockReset().mockResolvedValue(makePost({ canDelete: true }));
    mockData.getCommunityComments.mockReset().mockResolvedValue([makeComment()]);
    mockData.getCommunityRulesAccepted.mockReset().mockResolvedValue(true);
    mockData.setCommunityBlock.mockReset().mockResolvedValue(undefined);
    mockData.deleteCommunityPost.mockReset().mockResolvedValue(undefined);
});

it('mostra a publicação com os comentários', async () => {
    const { onOpenProfile } = open();
    expect(await screen.findByText('Bom dia, pessoal')).toBeTruthy();
    expect(await screen.findByText('Muito bom')).toBeTruthy();
    expect(mockData.getCommunityPost).toHaveBeenCalledWith('10');
    fireEvent.click(screen.getByRole('button', { name: 'Ver perfil de Ana' }));
    expect(onOpenProfile).toHaveBeenCalledWith('2');
});

it('removida ou sem acesso: avisa e leva à Comunidade, sem buscar comentários', async () => {
    mockData.getCommunityPost.mockResolvedValue(null);
    const { onOpenFeed } = open();
    expect(await screen.findByText('Publicação não disponível')).toBeTruthy();
    expect(mockData.getCommunityComments).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ir para a Comunidade' }));
    expect(onOpenFeed).toHaveBeenCalled();
});

it('erro mostra a causa e tenta de novo', async () => {
    mockData.getCommunityPost.mockRejectedValueOnce(new Error('Sem conexão.'));
    open();
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Bom dia, pessoal')).toBeTruthy();
});

it('excluir a publicação aberta volta à Comunidade', async () => {
    const { onOpenFeed } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Mais opções da publicação de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir publicação' }));
    await waitFor(() => expect(onOpenFeed).toHaveBeenCalled());
    expect(mockData.deleteCommunityPost).toHaveBeenCalledWith('10');
});

it('falha ao excluir mantém a publicação aberta', async () => {
    mockData.deleteCommunityPost.mockRejectedValue(new Error('Sem conexão.'));
    const { onOpenFeed } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Mais opções da publicação de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir publicação' }));
    await waitFor(() => expect(mockData.deleteCommunityPost).toHaveBeenCalled());
    expect(onOpenFeed).not.toHaveBeenCalled();
    expect(screen.getByText('Bom dia, pessoal')).toBeTruthy();
});

it('bloquear quem publicou volta à Comunidade', async () => {
    const { onOpenFeed } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Mais opções da publicação de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(onOpenFeed).toHaveBeenCalled());
});

describe('atualiza sozinha a cada minuto', () => {
    const setVisible = (state: 'visible' | 'hidden') => {
        Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
    };
    const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
    beforeEach(() => { jest.useFakeTimers(); });
    afterEach(() => { setVisible('visible'); jest.useRealTimers(); });

    it('mostra comentário novo e percebe a exclusão', async () => {
        open();
        await wait(100);
        expect(screen.getByText('Muito bom')).toBeTruthy();
        mockData.getCommunityComments.mockResolvedValue([makeComment(), makeComment({ id: '99', body: 'Chegou agora' })]);
        await wait(60_000);
        expect(screen.getByText('Chegou agora')).toBeTruthy();
        mockData.getCommunityPost.mockResolvedValue(null);
        await wait(60_000);
        expect(screen.getByText('Publicação não disponível')).toBeTruthy();
    });
});
