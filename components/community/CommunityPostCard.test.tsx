import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = {
    getCommunityPost: jest.fn(), reactToCommunityPost: jest.fn(), deleteCommunityPost: jest.fn(), pinCommunityPost: jest.fn(),
    updateCommunityPost: jest.fn(), reportCommunityContent: jest.fn(), searchCommunityPeople: jest.fn(),
    getCommunityRulesAccepted: jest.fn(), setCommunityBlock: jest.fn(),
};
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
const mockDownload = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('../../services/media/r2Service', () => ({ r2Service: { downloadPrivateFile: (...a: unknown[]) => mockDownload(...a) } }));
jest.mock('sonner', () => ({
    toast: {
        success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a),
        info: (...a: unknown[]) => mockToast.info(...a),
    },
}));

import { CommunityPostCard } from './CommunityPostCard';
import { makePost, person } from '../../tests/communityFixtures';
import type { CommunityPost } from '../../types/community';

const onOpenPost = jest.fn();
const onOpenProfile = jest.fn();

/** O cartão recebe a postagem do cache, como nas telas. */
const Harness = () => {
    const { data } = useQuery<CommunityPost | null>({ queryKey: ['community', 'post-detail', '10'], queryFn: () => mockData.getCommunityPost('10'), staleTime: Infinity });
    return data ? <CommunityPostCard post={data} onOpenPost={onOpenPost} onOpenProfile={onOpenProfile} /> : null;
};
const open = (extra: Partial<CommunityPost> = {}) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['community', 'post-detail', '10'], makePost(extra));
    return render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>);
};
const button = (name: RegExp | string) => screen.getByRole('button', { name });
const openMenu = () => fireEvent.click(button(/mais opções/i));

let notifyVisible: (() => void)[] = [];
const OriginalObserver = globalThis.IntersectionObserver;

beforeEach(() => {
    jest.clearAllMocks();
    Object.values(mockData).forEach(fn => fn.mockResolvedValue(undefined));
    mockData.getCommunityPost.mockResolvedValue(makePost());
    mockData.getCommunityRulesAccepted.mockResolvedValue(true);
    mockDownload.mockResolvedValue(new Blob(['x'], { type: 'image/webp' }));
    notifyVisible = [];
    (globalThis as any).IntersectionObserver = class {
        constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
        observe() { notifyVisible.push(() => this.cb([{ isIntersecting: true }])); }
        disconnect() {}
    };
    let n = 0;
    (URL as any).createObjectURL = jest.fn(() => `blob:${++n}`);
    (URL as any).revokeObjectURL = jest.fn();
});
afterAll(() => { globalThis.IntersectionObserver = OriginalObserver; });

it('reagir atualiza na hora, antes da resposta do banco', async () => {
    mockData.reactToCommunityPost.mockReturnValue(new Promise(() => {}));
    open();
    fireEvent.click(button('Aplaudir, 1'));
    await waitFor(() => expect(button('Aplaudir, 2')).toHaveAttribute('aria-pressed', 'true'));
    expect(mockData.reactToCommunityPost).toHaveBeenCalledWith('10', 'CLAP');
});

it('tocar de novo tira a reação', async () => {
    open({ myReaction: 'CLAP' });
    fireEvent.click(button('Aplaudir, 1'));
    await waitFor(() => expect(mockData.reactToCommunityPost).toHaveBeenCalledWith('10', null));
    expect(button('Aplaudir, 0')).toHaveAttribute('aria-pressed', 'false');
});

it('reação que falha volta atrás e avisa', async () => {
    mockData.reactToCommunityPost.mockRejectedValue(new Error('Sem conexão.'));
    open();
    fireEvent.click(button('Amei, 0'));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Sem conexão.'));
    await waitFor(() => expect(button('Amei, 0')).toHaveAttribute('aria-pressed', 'false'));
});

it('o autor vê as reações recebidas, mas não reage à própria postagem; comentar continua', () => {
    open({ canEdit: true });
    expect(screen.queryByRole('button', { name: /Aplaudir|Amei|Boa ideia/ })).toBeNull();
    fireEvent.click(screen.getByRole('img', { name: 'Aplaudir, 1' }));
    expect(mockData.reactToCommunityPost).not.toHaveBeenCalled();
    expect(screen.queryByRole('img', { name: 'Amei, 0' })).toBeNull();
    fireEvent.click(button('2 comentários'));
    expect(onOpenPost).toHaveBeenCalledWith('10');
});

it('sem permissão, o menu só oferece bloquear', () => {
    open();
    openMenu();
    const menu = within(screen.getByRole('dialog'));
    expect(menu.getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Fechar', 'Bloquear Ana']);
});

it('bloquear pede confirmação', async () => {
    open();
    openMenu();
    fireEvent.click(button('Bloquear Ana'));
    expect(mockData.setCommunityBlock).not.toHaveBeenCalled();
    fireEvent.click(button('Bloquear'));
    await waitFor(() => expect(mockData.setCommunityBlock).toHaveBeenCalledWith('2', true));
});

it('sem aceite das regras, reagir só vale depois de aceitar', async () => {
    mockData.getCommunityRulesAccepted.mockResolvedValue(false);
    mockData.acceptCommunityRules = jest.fn().mockResolvedValue(undefined);
    open();
    fireEvent.click(button('Amei, 0'));
    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar e continuar' }));
    await waitFor(() => expect(mockData.reactToCommunityPost).toHaveBeenCalledWith('10', 'LOVE'));
    expect(mockData.reactToCommunityPost).toHaveBeenCalledTimes(1);
});

it.each([
    ['canEdit', 'Editar'], ['canDelete', 'Excluir'], ['canPin', 'Fixar no topo'],
] as const)('%s mostra só %s', (flag, label) => {
    open({ [flag]: true });
    openMenu();
    const menu = within(screen.getByRole('dialog'));
    ['Editar', 'Excluir', 'Fixar no topo'].forEach(name =>
        expect(!!menu.queryByRole('button', { name })).toBe(name === label));
    // Só o autor edita, e ninguém bloqueia a si mesmo.
    expect(!!menu.queryByRole('button', { name: 'Bloquear Ana' })).toBe(flag !== 'canEdit');
});

it('excluir pede confirmação', async () => {
    open({ canDelete: true });
    openMenu();
    fireEvent.click(button('Excluir'));
    expect(mockData.deleteCommunityPost).not.toHaveBeenCalled();
    fireEvent.click(button('Excluir postagem'));
    await waitFor(() => expect(mockData.deleteCommunityPost).toHaveBeenCalledWith('10'));
});

it('fixada oferece desafixar', async () => {
    open({ canPin: true, isPinned: true });
    expect(screen.getByText('Fixada')).toBeTruthy();
    openMenu();
    fireEvent.click(button('Desafixar'));
    await waitFor(() => expect(mockData.pinCommunityPost).toHaveBeenCalledWith('10', false));
});

it('editar salva o texto novo; erro mantém o que foi escrito', async () => {
    mockData.updateCommunityPost.mockRejectedValueOnce(new Error('Sem conexão.'));
    open({ canEdit: true });
    openMenu();
    fireEvent.click(button('Editar'));
    const field = screen.getByLabelText('Texto da postagem') as HTMLTextAreaElement;
    expect(field.value).toBe('Bom dia, pessoal');
    fireEvent.change(field, { target: { value: 'Boa tarde' } });
    fireEvent.click(button('Salvar'));
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    expect(field.value).toBe('Boa tarde');
    fireEvent.click(button('Salvar'));
    await waitFor(() => expect(screen.queryByLabelText('Texto da postagem')).toBeNull());
    expect(mockData.updateCommunityPost).toHaveBeenLastCalledWith('10', 'Boa tarde', []);
});

it('denunciar aparece na postagem dos outros e não na própria', async () => {
    const { unmount } = open();
    fireEvent.click(button('Denunciar postagem de Ana'));
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }));
    fireEvent.click(button('Enviar denúncia'));
    await waitFor(() => expect(mockData.reportCommunityContent).toHaveBeenCalledWith({ target: { postId: '10' }, reason: 'OTHER', comments: '' }));
    unmount();
    open({ canEdit: true });
    expect(screen.queryByRole('button', { name: /denunciar/i })).toBeNull();
});

it('texto é mostrado como texto puro e a menção abre o perfil', () => {
    open({ body: '<b>oi</b> @Bruno', mentions: [{ id: '3', name: 'Bruno' }] });
    expect(screen.getByText(/<b>oi<\/b>/)).toBeTruthy();
    fireEvent.click(button('@Bruno'));
    expect(onOpenProfile).toHaveBeenCalledWith('3');
});

it('elogio diz quem foi elogiado; autor e comentários abrem as telas', () => {
    open({ kind: 'PRAISE', praised: person('4', 'Carla') });
    expect(screen.getByText(/elogiou/i)).toBeTruthy();
    fireEvent.click(button('Carla'));
    expect(onOpenProfile).toHaveBeenCalledWith('4');
    fireEvent.click(button('Ver perfil de Ana'));
    expect(onOpenProfile).toHaveBeenCalledWith('2');
    fireEvent.click(button('2 comentários'));
    expect(onOpenPost).toHaveBeenCalledWith('10');
});

it('foto só é baixada quando aparece na tela, abre ampliada e libera o endereço ao sair', async () => {
    const { unmount } = open({ photos: ['community/2/a.webp'] });
    expect(mockDownload).not.toHaveBeenCalled();
    act(() => notifyVisible.forEach(fn => fn()));
    const photo = await screen.findByRole('button', { name: 'Ampliar foto 1 de Ana' });
    expect(mockDownload).toHaveBeenCalledWith('community/2/a.webp');
    fireEvent.click(photo);
    expect(screen.getByRole('button', { name: 'Baixar' })).toBeTruthy();
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
});

it('foto que não abre oferece tentar de novo', async () => {
    mockDownload.mockRejectedValueOnce(new Error('404'));
    open({ photos: ['community/2/a.webp'] });
    act(() => notifyVisible.forEach(fn => fn()));
    fireEvent.click(await screen.findByRole('button', { name: /foto indisponível/i }));
    expect(await screen.findByRole('button', { name: 'Ampliar foto 1 de Ana' })).toBeTruthy();
});

describe('local do serviço', () => {
    const body = 'Unidade: EBAP 04\nSetor/Posição: ENT.ENERGIA > CONCESSIONARIA\n\nFaltou energia.';

    it('mostra a foto da unidade e os nomes, sem os rótulos', () => {
        const { container } = open({ body, unitPhotoUrl: 'https://img/u.webp' });
        expect(screen.getByText('EBAP 04')).toBeInTheDocument();
        expect(screen.getByText('ENT.ENERGIA > CONCESSIONARIA')).toBeInTheDocument();
        expect(screen.getByText('Faltou energia.')).toBeInTheDocument();
        expect(screen.queryByText(/Unidade:|Setor\/Posição:/)).toBeNull();
        expect(container.querySelector('img[src^="https://img/u"]')).not.toBeNull();
    });

    it('unidade sem foto mostra as iniciais; editar traz o texto inteiro', () => {
        open({ body, canEdit: true });
        expect(screen.getByText('E0')).toBeInTheDocument();
        openMenu();
        fireEvent.click(button('Editar'));
        expect(screen.getByRole('textbox')).toHaveValue(body);
    });
});

it.each([
    ['ALL', 'Público'], ['COMPANY', 'Visível para a empresa'], ['TEAM', 'Visível para a equipe'], ['GROUP', 'Visível para um grupo'], ['PRIVATE', 'Privado'],
] as const)('diz quem pode ver: %s', (audience, label) => {
    open({ audience });
    expect(screen.getByText(new RegExp(label))).toBeInTheDocument();
});
