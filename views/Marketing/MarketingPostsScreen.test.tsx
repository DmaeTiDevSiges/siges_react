import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { getMarketingPosts: jest.fn(), publishMarketingPost: jest.fn(), deleteMarketingPost: jest.fn(), deleteCommunityPost: jest.fn(), getOrderVisitAssetById: jest.fn() };
let mockAllowed: string[] = [];
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k) }) }));
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockData as Record<string, jest.Mock>)[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a) } }));
jest.mock('../../components/marketing/MarketingPostEditor', () => ({
    MarketingPostEditor: (p: { asset: { id: string }; post: { id: string } }) => <div data-testid="editor">{p.asset.id}/{p.post.id}</div>,
}));

import { MarketingPostsScreen } from './MarketingPostsScreen';

const checks = { clientAuthorized: true, teamAuthorized: true, ppeOk: true, photosSafe: true };
const draft = {
    id: '1', ovaId: '9', channel: 'linkedin', status: 'draft', body: 'Bomba recuperada', result: '', duration: '', beforePhotoUrl: 'a', afterPhotoUrl: 'b',
    allowClientName: false, checks, publishedUrl: null, publishedAt: null, createdAt: '2027-01-01T10:00:00',
};
const published = { ...draft, id: '2', channel: 'instagram', status: 'published', body: 'Motor reformado', publishedUrl: 'https://instagram.com/p/1', publishedAt: '2027-01-02T10:00:00' };

const onOpenCommunityPost = jest.fn();
const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MarketingPostsScreen onOpenCommunityPost={onOpenCommunityPost} />
    </QueryClientProvider>,
);
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = ['marketing_posts'];
    mockData.getMarketingPosts.mockResolvedValue([draft, published]);
    mockData.getOrderVisitAssetById.mockResolvedValue({ id: '9' });
    mockData.publishMarketingPost.mockResolvedValue(undefined);
    mockData.deleteMarketingPost.mockResolvedValue(undefined);
    mockData.deleteCommunityPost.mockResolvedValue(undefined);
});

it('sem a permissão de divulgar não carrega nada, mesmo vendo a Comunidade', () => {
    mockAllowed = ['community'];
    open();
    expect(mockData.getMarketingPosts).not.toHaveBeenCalled();
    expect(screen.getByText('Seu perfil não tem permissão para divulgar.')).toBeInTheDocument();
});

it('separa rascunhos e publicados', async () => {
    open();
    expect(await screen.findByText('Bomba recuperada')).toBeInTheDocument();
    expect(screen.queryByText('Motor reformado')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Publicados/ }));
    expect(screen.getByText('Motor reformado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver post' })).toHaveAttribute('href', 'https://instagram.com/p/1');
    expect(screen.queryByRole('button', { name: 'Abrir' })).not.toBeInTheDocument();
});

it('lista vazia ensina a começar', async () => {
    mockData.getMarketingPosts.mockResolvedValue([]);
    open();
    expect(await screen.findByText('Abra um relatório de ativo aprovado e toque em Divulgar.')).toBeInTheDocument();
});

it('erro ao carregar deixa tentar de novo', async () => {
    mockData.getMarketingPosts.mockRejectedValueOnce(new Error('x'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Bomba recuperada')).toBeInTheDocument();
});

it('abrir rascunho busca o relatório e mostra o editor', async () => {
    open();
    await screen.findByText('Bomba recuperada');
    click('Abrir');
    expect(await screen.findByTestId('editor')).toHaveTextContent('9/1');
    expect(mockData.getOrderVisitAssetById).toHaveBeenCalledWith('9');
});

it('publicar pede link https', async () => {
    open();
    await screen.findByText('Bomba recuperada');
    click('Marcar como publicado');
    fireEvent.change(screen.getByLabelText('Link do post'), { target: { value: 'linkedin.com/p' } });
    click('Salvar');
    expect(screen.getByText('Informe o link do post, começando com https://')).toBeInTheDocument();
    expect(mockData.publishMarketingPost).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Link do post'), { target: { value: 'https://linkedin.com/p' } });
    click('Salvar');
    await waitFor(() => expect(mockData.publishMarketingPost).toHaveBeenCalledWith('1', 'https://linkedin.com/p'));
    await waitFor(() => expect(mockData.getMarketingPosts).toHaveBeenCalledTimes(2));
});

it('rascunho sem conferência não pode ser marcado como publicado', async () => {
    mockData.getMarketingPosts.mockResolvedValue([{ ...draft, checks: { ...checks, ppeOk: false } }]);
    open();
    await screen.findByText('Bomba recuperada');
    click('Marcar como publicado');
    expect(mockToast.error).toHaveBeenCalledWith('Abra o rascunho e conclua a conferência antes de publicar.');
    expect(screen.queryByLabelText('Link do post')).not.toBeInTheDocument();
});

it('excluir pede confirmação', async () => {
    open();
    await screen.findByText('Bomba recuperada');
    click('Excluir');
    expect(mockData.deleteMarketingPost).not.toHaveBeenCalled();
    click('EXCLUIR');
    await waitFor(() => expect(mockData.deleteMarketingPost).toHaveBeenCalledWith('1'));
});

it('Comunidade: o rascunho é publicado pelo editor, e o publicado abre dentro do app', async () => {
    mockAllowed = ['marketing_posts', 'community'];
    mockData.getMarketingPosts.mockResolvedValue([
        { ...draft, channel: 'community' }, { ...published, channel: 'community', publishedUrl: '/community/post/55' },
    ]);
    open();
    expect(await screen.findByText(/Comunidade do SIGES/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar como publicado' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Publicados/ }));
    click('Ver post');
    expect(onOpenCommunityPost).toHaveBeenCalledWith('55');
});

it('Comunidade: quem não tem acesso a ela não vê o atalho', async () => {
    mockData.getMarketingPosts.mockResolvedValue([{ ...published, channel: 'community', publishedUrl: '/community/post/55' }]);
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /Publicados/ }));
    expect(await screen.findByText('Motor reformado')).toBeInTheDocument();
    expect(screen.queryByText('Ver post')).not.toBeInTheDocument();
});

describe('excluir o que foi publicado na Comunidade', () => {
    beforeEach(async () => {
        mockData.getMarketingPosts.mockResolvedValue([{ ...published, channel: 'community', publishedUrl: '/community/post/55' }]);
        open();
        fireEvent.click(await screen.findByRole('tab', { name: /Publicados/ }));
        await screen.findByText('Motor reformado');
        click('Excluir');
    });

    it('avisa e exclui também o post', async () => {
        expect(screen.getByText('O post também sai da Comunidade, com os comentários e as reações.')).toBeInTheDocument();
        click('EXCLUIR');
        await waitFor(() => expect(mockData.deleteMarketingPost).toHaveBeenCalledWith('2'));
        expect(mockData.deleteCommunityPost).toHaveBeenCalledWith('55');
    });

    it('sem poder excluir o post, o registro fica', async () => {
        mockData.deleteCommunityPost.mockRejectedValue(new Error('Publicação não disponível.'));
        click('EXCLUIR');
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Publicação não disponível.'));
        expect(mockData.deleteMarketingPost).not.toHaveBeenCalled();
    });
});

it('excluir rascunho ou post de rede social não mexe na Comunidade', async () => {
    open();
    await screen.findByText('Bomba recuperada');
    click('Excluir');
    click('EXCLUIR');
    await waitFor(() => expect(mockData.deleteMarketingPost).toHaveBeenCalledWith('1'));
    expect(mockData.deleteCommunityPost).not.toHaveBeenCalled();
});
