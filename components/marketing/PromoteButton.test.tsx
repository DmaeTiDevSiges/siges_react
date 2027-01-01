import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: { getMarketingPosts: (...a: unknown[]) => mockGet(...a) } }));

import { PromoteButton } from './PromoteButton';

const onClick = jest.fn();
const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PromoteButton ovaId="9" onClick={onClick} />
    </QueryClientProvider>,
);

beforeEach(() => jest.clearAllMocks());

it('já divulgado: "Divulgar Novamente", e continua abrindo o post', async () => {
    mockGet.mockResolvedValue([{ id: '1', status: 'published' }]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Divulgar Novamente' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith('9');
});

it.each([['sem posts', []], ['só rascunho', [{ id: '1', status: 'draft' }]]])('%s: "Divulgar"', async (_nome, posts) => {
    mockGet.mockResolvedValue(posts);
    open();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Divulgar' })).toBeInTheDocument());
});
