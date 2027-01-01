import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = {
    getCommunityComments: jest.fn(), saveCommunityComment: jest.fn(), deleteCommunityComment: jest.fn(),
    reportCommunityContent: jest.fn(), searchCommunityPeople: jest.fn(),
    getCommunityRulesAccepted: jest.fn(), acceptCommunityRules: jest.fn(),
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { CommunityComments } from './CommunityComments';
import { makeComment } from '../../tests/communityFixtures';

const onOpenProfile = jest.fn();
const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CommunityComments postId="10" onOpenProfile={onOpenProfile} />
    </QueryClientProvider>,
);
const button = (name: RegExp | string) => screen.getByRole('button', { name });
const field = () => screen.getByLabelText('Escreva um comentário') as HTMLTextAreaElement;

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityComments.mockReset().mockResolvedValue([makeComment()]);
    mockData.getCommunityRulesAccepted.mockReset().mockResolvedValue(true);
    mockData.acceptCommunityRules.mockReset().mockResolvedValue(undefined);
    mockData.saveCommunityComment.mockReset().mockResolvedValue('6');
    mockData.deleteCommunityComment.mockReset().mockResolvedValue(undefined);
    mockData.reportCommunityContent.mockReset().mockResolvedValue(true);
    mockData.searchCommunityPeople.mockReset().mockResolvedValue([]);
});

it('envia, limpa o campo e atualiza a lista', async () => {
    open();
    await screen.findByText('Muito bom');
    fireEvent.change(field(), { target: { value: 'Parabéns' } });
    fireEvent.click(button('Comentar'));
    await waitFor(() => expect(field().value).toBe(''));
    expect(mockData.saveCommunityComment).toHaveBeenCalledWith({ id: undefined, postId: '10', body: 'Parabéns', mentionIds: [] });
    await waitFor(() => expect(mockData.getCommunityComments).toHaveBeenCalledTimes(2));
});

it('erro ao enviar mantém o texto', async () => {
    mockData.saveCommunityComment.mockRejectedValue(new Error('Sem conexão.'));
    open();
    fireEvent.change(field(), { target: { value: 'Parabéns' } });
    fireEvent.click(button('Comentar'));
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    expect(field().value).toBe('Parabéns');
});

it('toque duplo envia um só comentário; vazio não envia', async () => {
    open();
    fireEvent.click(button('Comentar'));
    expect(mockData.saveCommunityComment).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: 'Parabéns' } });
    const send = button('Comentar');
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(field().value).toBe(''));
    expect(mockData.saveCommunityComment).toHaveBeenCalledTimes(1);
});

it('acima de 1.000 caracteres explica e não envia', () => {
    open();
    fireEvent.change(field(), { target: { value: 'a'.repeat(1001) } });
    fireEvent.click(button('Comentar'));
    expect(screen.getByText('O comentário pode ter até 1.000 caracteres.')).toBeTruthy();
    expect(mockData.saveCommunityComment).not.toHaveBeenCalled();
});

it('edita o próprio comentário', async () => {
    mockData.getCommunityComments.mockResolvedValue([makeComment({ canEdit: true, canDelete: true })]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar comentário de Bruno' }));
    fireEvent.change(screen.getByLabelText('Editar comentário'), { target: { value: 'Ótimo' } });
    fireEvent.click(button('Salvar'));
    await waitFor(() => expect(screen.queryByLabelText('Editar comentário')).toBeNull());
    expect(mockData.saveCommunityComment).toHaveBeenCalledWith({ id: '5', postId: '10', body: 'Ótimo', mentionIds: [] });
});

it('excluir pede confirmação', async () => {
    mockData.getCommunityComments.mockResolvedValue([makeComment({ canDelete: true })]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir comentário de Bruno' }));
    expect(mockData.deleteCommunityComment).not.toHaveBeenCalled();
    fireEvent.click(button('Excluir comentário'));
    await waitFor(() => expect(mockData.deleteCommunityComment).toHaveBeenCalledWith('5'));
});

it('denuncia o comentário dos outros, sem editar nem excluir', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Denunciar comentário de Bruno' }));
    expect(screen.queryByRole('button', { name: /^(editar|excluir)/i })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }));
    fireEvent.click(button('Enviar denúncia'));
    await waitFor(() => expect(mockData.reportCommunityContent).toHaveBeenCalledWith({ target: { commentId: '5' }, reason: 'OTHER', comments: '' }));
});

it('próprio comentário não oferece denunciar; sem comentários avisa', async () => {
    mockData.getCommunityComments.mockResolvedValue([makeComment({ canEdit: true })]);
    const { unmount } = open();
    await screen.findByText('Muito bom');
    expect(screen.queryByRole('button', { name: /denunciar/i })).toBeNull();
    unmount();
    mockData.getCommunityComments.mockResolvedValue([]);
    open();
    expect(await screen.findByText('Nenhum comentário ainda')).toBeTruthy();
});

it('erro ao carregar oferece tentar de novo', async () => {
    mockData.getCommunityComments.mockRejectedValueOnce(new Error('Sem conexão.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Muito bom')).toBeTruthy();
});

it('sem aceite das regras: fechar mantém o texto; aceitar envia uma vez', async () => {
    mockData.getCommunityRulesAccepted.mockResolvedValue(false);
    open();
    fireEvent.change(field(), { target: { value: 'Parabéns' } });
    fireEvent.click(button('Comentar'));
    fireEvent.click(await screen.findByRole('button', { name: 'Agora não' }));
    expect(field().value).toBe('Parabéns');
    expect(mockData.saveCommunityComment).not.toHaveBeenCalled();
    fireEvent.click(button('Comentar'));
    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar e continuar' }));
    await waitFor(() => expect(field().value).toBe(''));
    expect(mockData.saveCommunityComment).toHaveBeenCalledTimes(1);
});
