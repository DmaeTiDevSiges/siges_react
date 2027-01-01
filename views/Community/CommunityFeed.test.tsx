import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = {
    getCommunityFeed: jest.fn(), createCommunityPost: jest.fn(), searchCommunityPeople: jest.fn(),
    getCommunityRulesAccepted: jest.fn(), setCommunityBlock: jest.fn(), getCommunityBlocked: jest.fn(),
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('../../services/media/r2Service', () => ({ r2Service: {} }));
jest.mock('../../services/community/communityPhotos', () => ({ uploadCommunityPhoto: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { CommunityFeed } from './CommunityFeed';
import { makePost } from '../../tests/communityFixtures';
import type { User } from '../../types';

const USER = { id: '7', companyId: '1', teamId: '2', nameShort: 'Edu' } as User;
const open = (user = USER) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CommunityFeed currentUser={user} onOpenPost={jest.fn()} onOpenProfile={jest.fn()} />
    </QueryClientProvider>,
);
const page = (from: number, count: number) => Array.from({ length: count }, (_, i) => makePost({ id: String(from - i), body: `Post ${from - i}` }));
const bodies = () => screen.getAllByText(/^(Post|Fixo)/).map(el => el.textContent);

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityFeed.mockReset().mockResolvedValue({ pinned: [], posts: page(2, 2) });
    mockData.getCommunityRulesAccepted.mockReset().mockResolvedValue(true);
    mockData.setCommunityBlock.mockReset().mockResolvedValue(undefined);
    mockData.getCommunityBlocked.mockReset().mockResolvedValue([]);
    mockData.createCommunityPost.mockReset().mockResolvedValue('3');
    mockData.searchCommunityPeople.mockReset().mockResolvedValue([]);
});

it('filtros trocam a consulta', async () => {
    open();
    await screen.findByText('Post 2');
    expect(mockData.getCommunityFeed).toHaveBeenCalledWith({ scope: 'all', authorId: undefined, beforeId: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Minha equipe' }));
    await waitFor(() => expect(mockData.getCommunityFeed).toHaveBeenLastCalledWith({ scope: 'team', authorId: undefined, beforeId: undefined }));
});

it('sem equipe, o filtro não aparece', async () => {
    open({ ...USER, teamId: undefined });
    await screen.findByText('Post 2');
    expect(screen.queryByRole('button', { name: 'Minha equipe' })).toBeNull();
});

it('vazio avisa', async () => {
    mockData.getCommunityFeed.mockResolvedValue({ pinned: [], posts: [] });
    open();
    expect(await screen.findByText('Nenhuma publicação ainda')).toBeTruthy();
});

it('erro mostra a causa e tenta de novo', async () => {
    mockData.getCommunityFeed.mockRejectedValueOnce(new Error('Sem conexão.'));
    open();
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Post 2')).toBeTruthy();
});

it('fixadas primeiro', async () => {
    mockData.getCommunityFeed.mockResolvedValue({ pinned: [makePost({ id: '1', body: 'Fixo', isPinned: true })], posts: page(3, 2) });
    open();
    await screen.findByText('Fixo');
    expect(bodies()).toEqual(['Fixo', 'Post 3', 'Post 2']);
});

it('página cheia oferece mais, a partir da última publicação', async () => {
    mockData.getCommunityFeed.mockResolvedValueOnce({ pinned: [], posts: page(40, 20) }).mockResolvedValueOnce({ pinned: [], posts: page(20, 3) });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver mais publicações' }));
    expect(await screen.findByText('Post 18')).toBeTruthy();
    expect(mockData.getCommunityFeed).toHaveBeenLastCalledWith({ scope: 'all', authorId: undefined, beforeId: '21' });
    expect(bodies()).toHaveLength(23);
    expect(screen.queryByRole('button', { name: 'Ver mais publicações' })).toBeNull();
});

it('falha na página seguinte mantém as publicações e avisa', async () => {
    mockData.getCommunityFeed.mockResolvedValueOnce({ pinned: [], posts: page(40, 20) }).mockRejectedValueOnce(new Error('Sem conexão.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver mais publicações' }));
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    expect(bodies()).toHaveLength(20);
});

it('Atualizar busca de novo; publicar atualiza o feed e fechar guarda o rascunho', async () => {
    open();
    await screen.findByText('Post 2');
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => expect(mockData.getCommunityFeed).toHaveBeenCalledTimes(2));

    const start = () => fireEvent.click(screen.getByRole('button', { name: /compartilhe algo/i }));
    start();
    fireEvent.change(screen.getByLabelText('Texto da publicação'), { target: { value: 'Novidade' } });
    fireEvent.click(screen.getByRole('button', { name: /fechar/i }));
    expect(screen.queryByLabelText('Texto da publicação')).toBeNull();
    start();
    expect(screen.getByLabelText('Texto da publicação')).toHaveValue('Novidade');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(mockData.getCommunityFeed).toHaveBeenCalledTimes(3));
    expect(screen.queryByLabelText('Texto da publicação')).toBeNull();
});

it('bloquear tira do feed as publicações da pessoa', async () => {
    mockData.getCommunityFeed.mockResolvedValueOnce({ pinned: [], posts: page(1, 1) }).mockResolvedValue({ pinned: [], posts: [] });
    open();
    await screen.findByText('Post 1');
    fireEvent.click(screen.getByRole('button', { name: /mais opções da publicação/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByText('Nenhuma publicação ainda')).toBeTruthy();
    expect(screen.queryByText('Post 1')).toBeNull();
});

it('o menu da Comunidade abre as pessoas bloqueadas', async () => {
    open();
    await screen.findByText('Post 2');
    expect(mockData.getCommunityBlocked).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Opções da Comunidade' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pessoas bloqueadas' }));
    expect(await screen.findByText('Você não bloqueou ninguém')).toBeTruthy();
});

describe('atualiza sozinha a cada minuto', () => {
    const setVisible = (state: 'visible' | 'hidden') => {
        Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
    };
    const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
    beforeEach(() => { jest.useFakeTimers(); });
    afterEach(() => { setVisible('visible'); jest.useRealTimers(); });

    it('post excluído por outra pessoa some', async () => {
        open();
        await wait(100);
        expect(bodies()).toEqual(['Post 2', 'Post 1']);
        mockData.getCommunityFeed.mockResolvedValue({ pinned: [], posts: page(1, 1) });
        await wait(60_000);
        expect(bodies()).toEqual(['Post 1']);
    });

    it('com o app em segundo plano, não busca', async () => {
        open();
        await wait(100);
        setVisible('hidden');
        await wait(180_000);
        expect(mockData.getCommunityFeed).toHaveBeenCalledTimes(1);
    });
});
