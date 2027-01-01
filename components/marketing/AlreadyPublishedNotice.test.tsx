import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
let mockAllowed: string[] = [];
jest.mock('../../services/dataService', () => ({ dataService: { getMarketingPosts: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k) }) }));

import { AlreadyPublishedNotice } from './AlreadyPublishedNotice';

const post = { id: '1', channel: 'community', status: 'published', publishedUrl: '/community/post/55', publishedAt: '2027-01-01T20:00:00' };
const onOpen = jest.fn();
const open = (onOpenCommunityPost: ((id: string) => void) | undefined = onOpen) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AlreadyPublishedNotice ovaId="9" onOpenCommunityPost={onOpenCommunityPost} />
    </QueryClientProvider>,
);

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = ['marketing_posts', 'community'];
    mockGet.mockResolvedValue([post]);
});

it('mostra canal e data, e abre o post no app', async () => {
    open();
    expect(await screen.findByText('Já divulgado')).toBeInTheDocument();
    expect(screen.getByText('Comunidade do SIGES · 01/01/2027')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ver post/ }));
    expect(onOpen).toHaveBeenCalledWith('55');
    expect(mockGet).toHaveBeenCalledWith('9');
});

it('rascunho não conta como divulgado', async () => {
    mockGet.mockResolvedValue([{ ...post, status: 'draft', publishedUrl: null }]);
    const { container } = open();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
});

it('mais de uma vez: lista todas; rede social abre o link', async () => {
    mockGet.mockResolvedValue([post, { ...post, id: '2', channel: 'linkedin', publishedUrl: 'https://linkedin.com/p/1' }]);
    open();
    expect(await screen.findByText('Já divulgado 2 vezes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver post/ })).toHaveAttribute('href', 'https://linkedin.com/p/1');
});

it('sem acesso à Comunidade avisa, sem o atalho', async () => {
    mockAllowed = ['marketing_posts'];
    open();
    expect(await screen.findByText('Já divulgado')).toBeInTheDocument();
    expect(screen.queryByText('Ver post')).not.toBeInTheDocument();
});
