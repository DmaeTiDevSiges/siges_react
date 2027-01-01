import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = {
    generateMarketingDraft: jest.fn(), saveMarketingPost: jest.fn(), getCompanyById: jest.fn(),
    getCommunityRulesAccepted: jest.fn(), createCommunityPost: jest.fn(), publishMarketingPost: jest.fn(), getCommunityTeam: jest.fn(), getCommunityGroups: jest.fn(),
};
let mockAllowed: string[] = [];
const mockUpload = jest.fn();
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '7', companyId: '4', teamId: '2' } }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k) }) }));
jest.mock('../../services/community/communityPhotos', () => ({ uploadCommunityPhoto: (...a: unknown[]) => mockUpload(...a) }));
const mockToast = { success: jest.fn(), error: jest.fn() };
const mockCompose = jest.fn();
const mockShare = jest.fn();
const mockCopy = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockData as Record<string, jest.Mock>)[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a) } }));
jest.mock('../../utils/marketingImage', () => ({ composeMarketingImage: (...a: unknown[]) => mockCompose(...a) }));
jest.mock('../../utils/FileUtils', () => ({ FileUtils: { shareImage: (...a: unknown[]) => mockShare(...a) } }));
jest.mock('../../utils/clipboard', () => ({ copyText: (...a: unknown[]) => mockCopy(...a) }));

import { MarketingPostEditor } from './MarketingPostEditor';
import type { MarketingPost } from '../../services/marketing/marketingPostsService';
import type { OrderVisitAssetView } from '../../types';

const ASSET = {
    id: '9', oCompanyId: '4', clientName: 'DMAE', beforeComments: 'Travada no DMAE', afterComments: 'Operando', activitiesDescription: 'Troca',
    initialPhotoUrls: ['a1.jpg', 'a2.jpg'], finalPhotoUrls: ['d1.jpg'],
} as unknown as OrderVisitAssetView;

const onClose = jest.fn();
const open = (asset = ASSET) => render(
    <QueryClientProvider client={new QueryClient()}><MarketingPostEditor asset={asset} onClose={onClose} /></QueryClientProvider>,
);
/** Rascunho antigo de rede social: continua abrindo no canal dele. */
const LINKEDIN = {
    id: '8', ovaId: '9', channel: 'linkedin', status: 'draft', body: '', result: '', duration: '', beforePhotoUrl: 'a1.jpg', afterPhotoUrl: 'd1.jpg', allowClientName: false,
    checks: { clientAuthorized: false, teamAuthorized: false, ppeOk: false, photosSafe: false }, publishedUrl: null, publishedAt: null, createdAt: '',
} as MarketingPost;
const openLinkedIn = (asset = ASSET) => render(
    <QueryClientProvider client={new QueryClient()}><MarketingPostEditor asset={asset} post={LINKEDIN} onClose={onClose} /></QueryClientProvider>,
);
const body = () => screen.getByLabelText('Texto do post') as HTMLTextAreaElement;
const write = (value: string) => fireEvent.change(body(), { target: { value } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const check = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));
const checkAll = () => [/cliente autorizou/i, /equipe autorizou/i, /EPI/, /nada sensível/i].forEach(check);
const copyButton = () => screen.getByRole('button', { name: /copiar texto/i }) as HTMLButtonElement;
const imageButton = () => screen.getByRole('button', { name: /baixar ou compartilhar/i }) as HTMLButtonElement;

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = ['marketing_posts', 'community'];
    mockUpload.mockResolvedValue('community/7/foto.webp');
    mockData.getCommunityRulesAccepted.mockResolvedValue(true);
    mockData.createCommunityPost.mockResolvedValue('55');
    mockData.getCommunityTeam.mockResolvedValue([{ id: '1', name: 'Ana', avatarUrl: null, alwaysSees: false }, { id: '2', name: 'Bia', avatarUrl: null, alwaysSees: false }]);
    mockData.getCommunityGroups.mockResolvedValue([{ id: '6', name: 'Obras', people: [{ id: '1', name: 'Ana', avatarUrl: null, alwaysSees: false }, { id: '2', name: 'Bia', avatarUrl: null, alwaysSees: false }] }]);
    mockData.publishMarketingPost.mockResolvedValue(undefined);
    mockData.generateMarketingDraft.mockResolvedValue({ body: 'Texto da IA', questions: ['Qual foi o prazo?'] });
    mockData.saveMarketingPost.mockImplementation(async (input: object, id?: string) => ({ ...input, id: id ?? '3' }));
    mockData.getCompanyById.mockResolvedValue({ name: 'Executora', logoName: 'logo.png', logoUrl: 'logo.png' });
    mockCompose.mockResolvedValue('data:image/jpeg;base64,eA==');
    mockCopy.mockResolvedValue(true);
});

it('gera o texto sem enviar o nome do cliente e mostra as perguntas', async () => {
    open();
    click(/gerar texto/i);
    await waitFor(() => expect(body().value).toBe('Texto da IA'));
    expect(screen.getByText('Qual foi o prazo?')).toBeTruthy();
    expect(JSON.stringify(mockData.generateMarketingDraft.mock.calls[0][0])).not.toContain('DMAE');
});

it('IA fora do ar: deixa escrever à mão', async () => {
    mockData.generateMarketingDraft.mockRejectedValue(new Error('Não foi possível gerar o texto.'));
    open();
    click(/gerar texto/i);
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Não foi possível gerar o texto.'));
    write('Escrito à mão');
    expect(body().value).toBe('Escrito à mão');
});

it('não pede resultado nem prazo; rascunho antigo mantém os que tinha', async () => {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <MarketingPostEditor asset={ASSET} post={{ ...LINKEDIN, result: 'Vazão normal', duration: '3 dias' }} onClose={onClose} />
        </QueryClientProvider>,
    );
    expect(screen.queryByLabelText(/resultado|prazo/i)).toBeNull();
    click(/salvar rascunho/i);
    await waitFor(() => expect(mockData.saveMarketingPost).toHaveBeenCalledWith(expect.objectContaining({ result: 'Vazão normal', duration: '3 dias' }), '8'));
});

it('gerar por cima de um texto pede confirmação', async () => {
    open();
    write('Meu texto');
    click(/gerar texto/i);
    expect(mockData.generateMarketingDraft).not.toHaveBeenCalled();
    click('Substituir');
    await waitFor(() => expect(body().value).toBe('Texto da IA'));
});

it('só libera depois da conferência completa', async () => {
    openLinkedIn();
    write('Texto pronto');
    expect(copyButton().disabled).toBe(true);
    expect(imageButton().disabled).toBe(true);
    expect(screen.getByText('Faltam 4 itens da conferência.')).toBeTruthy();
    checkAll();
    expect(copyButton().disabled).toBe(false);
    fireEvent.click(copyButton());
    await waitFor(() => expect(mockCopy).toHaveBeenCalledWith('Texto pronto'));
    fireEvent.click(imageButton());
    await waitFor(() => expect(mockShare).toHaveBeenCalledWith('data:image/jpeg;base64,eA==', expect.stringMatching(/\.jpg$/), 'Texto pronto'));
    expect(mockCompose).toHaveBeenCalledWith({ channel: 'linkedin', beforeUrl: 'a1.jpg', afterUrl: 'd1.jpg', logoUrl: 'logo.png', companyName: 'Executora' });
});

it('nome do cliente digitado depois da conferência bloqueia de novo; autorizar a citação libera', () => {
    openLinkedIn();
    write('Texto pronto');
    checkAll();
    write('Serviço para o Dmae');
    expect(copyButton().disabled).toBe(true);
    expect(screen.getByText('Retire do texto: Dmae.')).toBeTruthy();
    check(/citar o nome do cliente/i);
    expect(copyButton().disabled).toBe(false);
});

it('marca de dado removido não sai no post', () => {
    openLinkedIn();
    checkAll();
    write('Serviço em [removido]');
    expect(copyButton().disabled).toBe(true);
});

it('trocar a foto desfaz a conferência das fotos', () => {
    openLinkedIn();
    write('Texto pronto');
    checkAll();
    click('Foto de antes 2');
    expect((screen.getByRole('checkbox', { name: /EPI/ }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: /nada sensível/i }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: /cliente autorizou/i }) as HTMLInputElement).checked).toBe(true);
    expect(copyButton().disabled).toBe(true);
});

it('relatório sem foto de depois explica e não libera', () => {
    openLinkedIn({ ...ASSET, finalPhotoUrls: [] } as OrderVisitAssetView);
    expect(screen.getByText('Este relatório não tem foto de depois.')).toBeTruthy();
    write('Texto pronto');
    checkAll();
    expect(imageButton().disabled).toBe(true);
});

it('salvar duas vezes atualiza o mesmo rascunho', async () => {
    open();
    write('Um');
    click(/salvar rascunho/i);
    await waitFor(() => expect(mockData.saveMarketingPost).toHaveBeenCalledWith(expect.objectContaining({ ovaId: '9', body: 'Um' }), undefined));
    await waitFor(() => expect(mockToast.success).toHaveBeenCalled());
    write('Dois');
    click(/salvar rascunho/i);
    await waitFor(() => expect(mockData.saveMarketingPost).toHaveBeenLastCalledWith(expect.objectContaining({ body: 'Dois' }), '3'));
});

it('fechar com texto não salvo pede confirmação', () => {
    open();
    write('Não salvo');
    click('Fechar');
    expect(onClose).not.toHaveBeenCalled();
    click('Sair sem salvar');
    expect(onClose).toHaveBeenCalled();
});

it('o que foi digitado durante o salvamento continua pendente', async () => {
    let finish: (v: unknown) => void = () => undefined;
    mockData.saveMarketingPost.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    open();
    write('Um');
    click(/salvar rascunho/i);
    write('Um e mais');
    finish({ id: '3' });
    await waitFor(() => expect(mockToast.success).toHaveBeenCalled());
    click('Fechar');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sair sem salvar' })).toBeTruthy();
});

it('código parecido com placa pode ser liberado; dado do relatório, não', () => {
    openLinkedIn();
    checkAll();
    write('Rolamento SKF-6205 trocado no DMAE');
    expect(screen.queryByRole('button', { name: 'DMAE não é dado sensível' })).toBeNull();
    click('SKF-6205 não é dado sensível');
    expect(screen.getByText('Retire do texto: DMAE.')).toBeTruthy();
    write('Rolamento SKF-6205 trocado');
    expect(copyButton().disabled).toBe(false);
});

it('empresa sem logo usa o nome, não a imagem genérica', async () => {
    mockData.getCompanyById.mockResolvedValue({ name: 'Executora', logoPath: '', logoName: '', logoUrl: 'https://via.placeholder.com/150' });
    openLinkedIn();
    write('Texto pronto');
    checkAll();
    fireEvent.click(imageButton());
    await waitFor(() => expect(mockCompose).toHaveBeenCalledWith(expect.objectContaining({ logoUrl: undefined, companyName: 'Executora' })));
});

describe('canal Comunidade do SIGES', () => {
    const POST = {
        id: '3', ovaId: '9', channel: 'community', status: 'draft', body: 'Bomba recuperada', result: '', duration: '', beforePhotoUrl: 'a1.jpg', afterPhotoUrl: 'd1.jpg',
        allowClientName: false, checks: { clientAuthorized: true, teamAuthorized: true, ppeOk: true, photosSafe: true }, publishedUrl: null, publishedAt: null, createdAt: '',
    } as MarketingPost;
    const openPost = (post = POST) => render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MarketingPostEditor asset={ASSET} post={post} onClose={onClose} /></QueryClientProvider>,
    );
    const publishButton = () => screen.getByRole('button', { name: /publicar na comunidade/i }) as HTMLButtonElement;

    it('post novo já abre na Comunidade, sem escolha de canal', () => {
        open();
        expect(screen.getByRole('group', { name: 'Quem pode ver' })).toBeTruthy();
        expect(publishButton().disabled).toBe(true);
        expect(screen.queryByRole('button', { name: /copiar texto/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /baixar ou compartilhar/i })).toBeNull();
        expect(screen.queryByRole('combobox', { name: /Canal/ })).toBeNull();
    });

    it('rascunho antigo do LinkedIn mantém o canal e pode passar para a Comunidade', async () => {
        openLinkedIn();
        expect(copyButton()).toBeTruthy();
        fireEvent.click(screen.getByRole('combobox', { name: /Canal/ }));
        expect(await screen.findAllByRole('option')).toHaveLength(2);
        fireEvent.click(screen.getByRole('option', { name: 'Comunidade do SIGES' }));
        expect(publishButton()).toBeTruthy();
    });

    it('sem acesso à Comunidade explica e não publica', () => {
        mockAllowed = ['marketing_posts'];
        openPost();
        expect(publishButton().disabled).toBe(true);
        expect(screen.getByText('Seu perfil não tem acesso à Comunidade.')).toBeTruthy();
    });

    it('publica a imagem e o texto, registra em Divulgações e fecha', async () => {
        openPost();
        click('Todos');
        fireEvent.click(publishButton());
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mockData.saveMarketingPost).toHaveBeenCalledWith(expect.objectContaining({ channel: 'community', body: 'Bomba recuperada' }), '3');
        expect(mockUpload).toHaveBeenCalledWith(expect.any(File), '7');
        expect(mockData.createCommunityPost).toHaveBeenCalledWith({
            clientUuid: '6d61726b-6574-4000-8000-000000000003', kind: 'POST', audience: 'ALL', body: 'Bomba recuperada',
            photos: ['community/7/foto.webp'], praisedUserId: null, mentionIds: [], hiddenUserIds: [],
        });
        expect(mockData.publishMarketingPost).toHaveBeenCalledWith('3', '/community/post/55');
    });

    it('o público começa na própria empresa', async () => {
        openPost();
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledWith(expect.objectContaining({ audience: 'COMPANY' })));
    });

    it('Minha equipe lista os integrantes e não mostra o post a quem foi desmarcado', async () => {
        openPost();
        expect(mockData.getCommunityTeam).not.toHaveBeenCalled();
        click('Minha equipe');
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Bia' }));
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledWith(expect.objectContaining({ audience: 'TEAM', hiddenUserIds: ['2'] })));
    });

    it('Grupo: exige a escolha e publica só para quem está marcado', async () => {
        openPost();
        click('Grupo');
        expect(publishButton().disabled).toBe(true);
        fireEvent.click(await screen.findByText('Escolha um grupo'));
        fireEvent.click(await screen.findByRole('option', { name: 'Obras' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Bia' }));
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledWith(
            expect.objectContaining({ audience: 'GROUP', visibleUserIds: ['1'], hiddenUserIds: [] })));
    });

    it('desmarcar todos bloqueia; trocar o público descarta a seleção', async () => {
        openPost();
        click('Minha equipe');
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Ana' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Bia' }));
        expect(publishButton().disabled).toBe(true);
        expect(screen.getByText('Escolha pelo menos uma pessoa da equipe.')).toBeTruthy();
        click('Todos');
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledWith(expect.objectContaining({ audience: 'ALL', hiddenUserIds: [] })));
    });

    it('sem o aceite das regras não publica', async () => {
        mockData.getCommunityRulesAccepted.mockResolvedValue(false);
        openPost();
        fireEvent.click(publishButton());
        expect(await screen.findByText('Regras da Comunidade')).toBeTruthy();
        expect(mockData.saveMarketingPost).not.toHaveBeenCalled();
        expect(mockData.createCommunityPost).not.toHaveBeenCalled();
    });

    it('rascunho que não grava não vai para a Comunidade', async () => {
        mockData.saveMarketingPost.mockRejectedValue(new Error('negado'));
        openPost();
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('negado'));
        expect(mockData.createCommunityPost).not.toHaveBeenCalled();
    });

    it('falha ao publicar mantém o editor; tentar de novo não reenvia a foto', async () => {
        mockData.createCommunityPost.mockRejectedValueOnce(new Error('Sem conexão.'));
        openPost();
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Sem conexão.'));
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(publishButton());
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mockUpload).toHaveBeenCalledTimes(1);
    });

    it('publicado sem registro: explica e a nova tentativa usa o mesmo identificador', async () => {
        mockData.publishMarketingPost.mockRejectedValueOnce(new Error('x'));
        openPost();
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(expect.stringContaining('já está na Comunidade')));
        fireEvent.click(publishButton());
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        const [first, second] = mockData.createCommunityPost.mock.calls.map(call => call[0].clientUuid);
        expect(second).toBe(first);
    });

    it('setor e código do relatório liberados; pessoa continua bloqueando', () => {
        const asset = { ...ASSET, beforeTagDescription: 'GMB 04', code: 'BMB-0042', oTeamLeaderNameShort: 'Carlos Lima' } as OrderVisitAssetView;
        render(
            <QueryClientProvider client={new QueryClient()}>
                <MarketingPostEditor asset={asset} post={{ ...POST, body: 'Painel GMB 04, bomba BMB-0042, funcionando.' }} onClose={onClose} />
            </QueryClientProvider>,
        );
        expect(publishButton().disabled).toBe(false);
        write('Painel GMB 04 rearmado por Carlos');
        expect(publishButton().disabled).toBe(true);
        expect(screen.getByText('Retire do texto: Carlos.')).toBeTruthy();
    });

    it('unidade e setor/posição aparecem no form e abrem o texto publicado', async () => {
        const asset = { ...ASSET, beforeUnitDescription: 'EBAP 1', beforeTagDescription: 'GMB 04', beforeTagSubDescription: 'Painel' } as OrderVisitAssetView;
        render(
            <QueryClientProvider client={new QueryClient()}><MarketingPostEditor asset={asset} post={POST} onClose={onClose} /></QueryClientProvider>,
        );
        expect(screen.getByText('EBAP 1')).toBeTruthy();
        expect(screen.getByText('GMB 04 > Painel')).toBeTruthy();
        expect(screen.queryByText(/Unidade:/)).toBeNull();
        fireEvent.click(publishButton());
        await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledWith(expect.objectContaining({
            body: 'Unidade: EBAP 1\nSetor/Posição: GMB 04 > Painel\n\nBomba recuperada',
        })));
        expect(mockData.saveMarketingPost).toHaveBeenCalledWith(expect.objectContaining({ body: 'Bomba recuperada' }), '3');
    });

    it('sem texto continua bloqueado, mesmo com o local', () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <MarketingPostEditor asset={{ ...ASSET, beforeUnitDescription: 'EBAP 1' } as OrderVisitAssetView} post={{ ...POST, body: '' }} onClose={onClose} />
            </QueryClientProvider>,
        );
        expect(publishButton().disabled).toBe(true);
    });

    it('texto acima do limite bloqueia', () => {
        openPost({ ...POST, body: 'a'.repeat(3001) });
        expect(publishButton().disabled).toBe(true);
        expect(screen.getByText('Reduza o texto para até 3.000 caracteres.')).toBeTruthy();
    });
});
