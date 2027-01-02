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
const mockUpload = jest.fn();
jest.mock('../../services/community/communityPhotos', () => ({ uploadCommunityPhoto: (...a: unknown[]) => mockUpload(...a) }));
const mockDownload = jest.fn();
jest.mock('../../services/media/r2Service', () => ({ r2Service: { downloadPrivateFile: (...a: unknown[]) => mockDownload(...a) } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { CommunityComments } from './CommunityComments';
import { makeComment } from '../../tests/communityFixtures';

const onOpenProfile = jest.fn();
const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CommunityComments postId="10" currentUserId="7" onOpenProfile={onOpenProfile} />
    </QueryClientProvider>,
);
const button = (name: RegExp | string) => screen.getByRole('button', { name });
const field = () => screen.getByLabelText('Escreva um comentário') as HTMLTextAreaElement;
const pick = (...names: string[]) => fireEvent.change(screen.getByLabelText('Escolher fotos da galeria'), {
    target: { files: names.map(name => new File(['x'], name, { type: 'image/jpeg' })) },
});

const OriginalObserver = globalThis.IntersectionObserver;
afterAll(() => { globalThis.IntersectionObserver = OriginalObserver; });

beforeEach(() => {
    jest.clearAllMocks();
    mockUpload.mockReset().mockImplementation(async (file: File) => `community/7/${file.name}`);
    mockDownload.mockReset().mockResolvedValue(new Blob(['x']));
    let n = 0;
    (URL as any).createObjectURL = jest.fn(() => `blob:${++n}`);
    (URL as any).revokeObjectURL = jest.fn();
    // Tudo perto da tela.
    (globalThis as any).IntersectionObserver = class {
        constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
        observe() { this.callback([{ isIntersecting: true }]); }
        disconnect() {}
    };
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
    expect(mockData.saveCommunityComment).toHaveBeenCalledWith({ id: undefined, postId: '10', body: 'Parabéns', mentionIds: [], photos: [] });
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

it('envia só com foto, sem texto, e limpa as miniaturas', async () => {
    open();
    pick('a.jpg');
    fireEvent.click(button('Comentar'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remover foto 1' })).toBeNull());
    expect(mockUpload).toHaveBeenCalledWith(expect.any(File), '7');
    expect(mockData.saveCommunityComment).toHaveBeenCalledWith({ id: undefined, postId: '10', body: '', mentionIds: [], photos: ['community/7/a.jpg'] });
});

it('foto removida antes do envio não vai; no máximo 4', async () => {
    open();
    pick('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg');
    expect(screen.getAllByRole('button', { name: /remover foto/i })).toHaveLength(4);
    expect(button(/adicionar foto/i)).toBeDisabled();
    fireEvent.click(button('Remover foto 1'));
    fireEvent.click(button('Comentar'));
    await waitFor(() => expect(mockData.saveCommunityComment).toHaveBeenCalled());
    expect(mockData.saveCommunityComment.mock.lastCall![0].photos).toEqual(['community/7/b.jpg', 'community/7/c.jpg', 'community/7/d.jpg']);
});

it('falha em uma foto mantém tudo; a nova tentativa só envia a que faltou', async () => {
    mockUpload.mockImplementationOnce(async () => 'community/7/a.jpg').mockRejectedValueOnce(new Error('Falha na foto.'));
    open();
    fireEvent.change(field(), { target: { value: 'Veja' } });
    pick('a.jpg', 'b.jpg');
    fireEvent.click(button('Comentar'));
    expect(await screen.findByText('Falha na foto.')).toBeTruthy();
    expect(field().value).toBe('Veja');
    expect(mockData.saveCommunityComment).not.toHaveBeenCalled();
    fireEvent.click(button('Comentar'));
    await waitFor(() => expect(field().value).toBe(''));
    expect(mockUpload.mock.calls.map(([file]) => file.name)).toEqual(['a.jpg', 'b.jpg', 'b.jpg']);
    expect(mockData.saveCommunityComment.mock.lastCall![0].photos).toEqual(['community/7/a.jpg', 'community/7/b.jpg']);
});

it('mostra a foto do comentário e amplia ao tocar', async () => {
    mockData.getCommunityComments.mockResolvedValue([makeComment({ body: '', photos: ['community/3/a.webp'] })]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Ampliar foto 1 do comentário de Bruno' }));
    expect(mockDownload).toHaveBeenCalledWith('community/3/a.webp');
    expect(await screen.findByRole('dialog')).toBeTruthy();
});

it('editar muda só o texto: com foto pode ficar vazio, sem foto não', async () => {
    mockData.getCommunityComments.mockResolvedValue([makeComment({ canEdit: true, photos: ['community/3/a.webp'] })]);
    const { unmount } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar comentário de Bruno' }));
    expect(screen.getAllByRole('button', { name: /adicionar foto/i })).toHaveLength(1); // só a do comentário novo
    expect(await screen.findByRole('button', { name: 'Ampliar foto 1 do comentário de Bruno' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Editar comentário'), { target: { value: '' } });
    fireEvent.click(button('Salvar'));
    await waitFor(() => expect(mockData.saveCommunityComment).toHaveBeenCalledWith({ id: '5', postId: '10', body: '', mentionIds: [] }));
    unmount();
    mockData.saveCommunityComment.mockClear();
    mockData.getCommunityComments.mockResolvedValue([makeComment({ canEdit: true })]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar comentário de Bruno' }));
    fireEvent.change(screen.getByLabelText('Editar comentário'), { target: { value: '' } });
    fireEvent.click(button('Salvar'));
    expect(screen.getByText('Escreva algo ou adicione uma foto.')).toBeTruthy();
    expect(mockData.saveCommunityComment).not.toHaveBeenCalled();
});
