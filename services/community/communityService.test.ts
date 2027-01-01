const mockOnline = jest.fn();
const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (path: string, name: string) => `https://img/${path}/${name}` }));
jest.mock('../offline/offlineConfig', () => ({ isOnline: () => mockOnline() }));

import { communityService as service } from './communityService';

const PERSON = { id: 7, name: 'Ana', img_file_path: 'users/7', img_file_name: 'a.webp', job_name: 'Técnica', team_name: 'T1', company_name: 'C1' };
const ANA = { id: '7', name: 'Ana', avatarUrl: 'https://img/users/7/a.webp', jobName: 'Técnica', teamName: 'T1', companyName: 'C1' };
const ROW = {
    id: 3, kind: 'PRAISE', audience: 'TEAM', body: 'oi @Bia', photos: ['community/7/x.webp'], author: PERSON,
    praised: { ...PERSON, id: 8, name: 'Bia', img_file_name: 'noImageUser.png', job_name: null }, mentions: [{ id: 8, name: 'Bia' }],
    reactions: { CLAP: 1, LOVE: 0, IDEA: 2 }, my_reaction: 'IDEA', comments_count: 4, is_pinned: true,
    created_at: '2027-01-01T10:00:00', edited_at: null, can_edit: true, can_delete: true, can_pin: false,
    unit_img_file_path: 'clients/1/units/4', unit_img_file_name: 'u.webp',
};
const POST = {
    id: '3', kind: 'PRAISE', audience: 'TEAM', body: 'oi @Bia', photos: ['community/7/x.webp'], author: ANA,
    praised: { ...ANA, id: '8', name: 'Bia', avatarUrl: null, jobName: null }, mentions: [{ id: '8', name: 'Bia' }],
    reactions: { CLAP: 1, LOVE: 0, IDEA: 2 }, myReaction: 'IDEA', commentsCount: 4, isPinned: true,
    createdAt: '2027-01-01T10:00:00', editedAt: null, canEdit: true, canDelete: true, canPin: false,
    unitPhotoUrl: 'https://img/clients/1/units/4/u.webp',
};
const respond = (data: unknown, error: unknown = null) => mockRpc.mockResolvedValue({ data, error });

beforeEach(() => {
    mockRpc.mockReset();
    mockOnline.mockReset().mockReturnValue(true);
    respond(null);
});

describe('leitura', () => {
    it('feed com os nomes do app', async () => {
        respond({ pinned: [ROW], posts: [] });
        await expect(service.getCommunityFeed({ scope: 'team', beforeId: '9' })).resolves.toEqual({ pinned: [POST], posts: [] });
        expect(mockRpc).toHaveBeenCalledWith('fn_community_feed', { p_scope: 'team', p_author_id: null, p_before_id: 9 });
    });

    it('publicação que não pode ver vem nula', async () => {
        await expect(service.getCommunityPost('3')).resolves.toBeNull();
        respond({ ...ROW, praised: null });
        await expect(service.getCommunityPost('3')).resolves.toEqual({ ...POST, praised: null });
    });

    it('sem foto da unidade (ou antes da migration 20261319)', async () => {
        respond({ ...ROW, unit_img_file_path: undefined, unit_img_file_name: undefined });
        await expect(service.getCommunityPost('3')).resolves.toMatchObject({ unitPhotoUrl: null });
    });

    it('comentários', async () => {
        respond([{ id: 1, post_id: 3, body: 'x', author: PERSON, mentions: [], created_at: 'c', edited_at: 'e', can_edit: false, can_delete: true }]);
        await expect(service.getCommunityComments('3')).resolves.toEqual([
            { id: '1', postId: '3', body: 'x', photos: [], author: ANA, mentions: [], createdAt: 'c', editedAt: 'e', canEdit: false, canDelete: true }]);
    });

    it('busca por público ou pela publicação', async () => {
        respond([PERSON]);
        await expect(service.searchCommunityPeople('an', { audience: 'TEAM' })).resolves.toEqual([ANA]);
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_people', { p_query: 'an', p_audience: 'TEAM', p_post_id: null });
        await service.searchCommunityPeople('an', { postId: '3' });
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_people', { p_query: 'an', p_audience: null, p_post_id: 3 });
    });

    it('perfil', async () => {
        await expect(service.getCommunityProfile('7')).resolves.toBeNull();
        const badges = [{ code: 'TOP_1', name: '1º Lugar', year: 2026, month: 12 }];
        respond({ person: PERSON, badges });
        await expect(service.getCommunityProfile('7')).resolves.toEqual({ person: ANA, badges });
    });

    it('bloqueados e aceite das regras', async () => {
        respond([PERSON]);
        await expect(service.getCommunityBlocked()).resolves.toEqual([ANA]);
        respond(true);
        await expect(service.getCommunityRulesAccepted()).resolves.toBe(true);
    });
});

describe('gravação', () => {
    it('publica', async () => {
        respond(12);
        await expect(service.createCommunityPost({
            clientUuid: 'u', kind: 'PRAISE', audience: 'TEAM', body: 'oi', photos: ['f'], praisedUserId: '8', mentionIds: ['8', '9'],
        })).resolves.toBe('12');
        expect(mockRpc).toHaveBeenCalledWith('fn_community_post_create', {
            p_client_uuid: 'u', p_kind: 'PRAISE', p_audience: 'TEAM', p_body: 'oi', p_photos: ['f'], p_praised_user_id: 8, p_mention_ids: [8, 9],
        });
    });

    it('só manda quem foi desmarcado quando há alguém', async () => {
        await service.createCommunityPost({
            clientUuid: 'u', kind: 'POST', audience: 'TEAM', body: 'oi', photos: [], praisedUserId: null, mentionIds: [], hiddenUserIds: ['4'],
        });
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_post_create', expect.objectContaining({ p_hidden_user_ids: [4] }));
        await service.createCommunityPost({
            clientUuid: 'u', kind: 'POST', audience: 'TEAM', body: 'oi', photos: [], praisedUserId: null, mentionIds: [], hiddenUserIds: [],
        });
        expect(mockRpc.mock.calls.at(-1)[1]).not.toHaveProperty('p_hidden_user_ids');
    });

    it('só manda quem vê em publicação para grupo', async () => {
        const input = { clientUuid: 'u', kind: 'POST' as const, body: 'oi', photos: [], praisedUserId: null, mentionIds: [] };
        await service.createCommunityPost({ ...input, audience: 'GROUP', visibleUserIds: ['4', '5'] });
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_post_create', expect.objectContaining({ p_audience: 'GROUP', p_visible_user_ids: [4, 5] }));
        await service.createCommunityPost({ ...input, audience: 'ALL', visibleUserIds: [] });
        expect(mockRpc.mock.calls.at(-1)[1]).not.toHaveProperty('p_visible_user_ids');
    });

    it('grupos: lista, grava e exclui', async () => {
        respond([{ id: 6, name: 'Obras', people: [{ ...PERSON, always_sees: true }] }]);
        await expect(service.getCommunityGroups()).resolves.toEqual([{ id: '6', name: 'Obras', people: [{ ...ANA, alwaysSees: true }] }]);
        respond(6);
        await expect(service.saveCommunityGroup({ name: ' Obras ', userIds: ['7'] })).resolves.toBe('6');
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_group_save', { p_group_id: null, p_name: 'Obras', p_user_ids: [7] });
        await service.saveCommunityGroup({ id: '6', name: 'Obras', userIds: ['7'] });
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_group_save', { p_group_id: 6, p_name: 'Obras', p_user_ids: [7] });
        await service.deleteCommunityGroup('6');
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_group_delete', { p_group_id: 6 });
    });

    it('busca de pessoas do grupo leva a lista', async () => {
        respond([]);
        await service.searchCommunityPeople('a', { audience: 'GROUP', visibleUserIds: ['4'] });
        expect(mockRpc).toHaveBeenLastCalledWith('fn_community_people', { p_query: 'a', p_audience: 'GROUP', p_post_id: null, p_visible_user_ids: [4] });
    });

    it('lista a equipe, com quem sempre vê', async () => {
        mockRpc.mockResolvedValue({ data: [{ id: 4, name: 'Ana', always_sees: true }], error: null });
        await expect(service.getCommunityTeam()).resolves.toEqual([expect.objectContaining({ id: '4', name: 'Ana', alwaysSees: true })]);
        expect(mockRpc).toHaveBeenCalledWith('fn_community_team', {});
    });

    it.each<[string, () => Promise<unknown>, string, object]>([
        ['edita', () => service.updateCommunityPost('3', 'x', ['8']), 'fn_community_post_update', { p_post_id: 3, p_body: 'x', p_mention_ids: [8] }],
        ['exclui', () => service.deleteCommunityPost('3'), 'fn_community_post_delete', { p_post_id: 3 }],
        ['fixa', () => service.pinCommunityPost('3', true), 'fn_community_post_pin', { p_post_id: 3, p_pinned: true }],
        ['tira a reação', () => service.reactToCommunityPost('3', null), 'fn_community_react', { p_post_id: 3, p_reaction: null }],
        ['comenta', () => service.saveCommunityComment({ postId: '3', body: 'x', mentionIds: [] }), 'fn_community_comment_save',
            { p_comment_id: null, p_post_id: 3, p_body: 'x', p_mention_ids: [] }],
        ['comenta com foto', () => service.saveCommunityComment({ postId: '3', body: '', mentionIds: [], photos: ['community/7/x.webp'] }), 'fn_community_comment_save',
            { p_comment_id: null, p_post_id: 3, p_body: '', p_mention_ids: [], p_photos: ['community/7/x.webp'] }],
        ['edita comentário', () => service.saveCommunityComment({ id: '5', postId: '3', body: 'x', mentionIds: [] }), 'fn_community_comment_save',
            { p_comment_id: 5, p_post_id: 3, p_body: 'x', p_mention_ids: [] }],
        ['exclui comentário', () => service.deleteCommunityComment('5'), 'fn_community_comment_delete', { p_comment_id: 5 }],
        ['bloqueia', () => service.setCommunityBlock('7', true), 'fn_community_block', { p_user_id: 7, p_blocked: true }],
        ['aceita as regras', () => service.acceptCommunityRules(), 'fn_community_rules_accept', {}],
    ])('%s', async (_n, run, fn, args) => {
        await run();
        expect(mockRpc).toHaveBeenCalledWith(fn, args);
    });

    it.each([
        [{ postId: '3' }, { p_post_id: 3, p_comment_id: null, p_user_id: null }],
        [{ commentId: '5' }, { p_post_id: null, p_comment_id: 5, p_user_id: null }],
        [{ userId: '7' }, { p_post_id: null, p_comment_id: null, p_user_id: 7 }],
    ])('denuncia %j', async (target, args) => {
        respond(true);
        await expect(service.reportCommunityContent({ target, reason: 'OTHER', comments: ' ' })).resolves.toBe(true);
        expect(mockRpc).toHaveBeenCalledWith('fn_community_report', { ...args, p_reason: 'OTHER', p_comments: null });
    });
});

it('sem internet não chama o banco', async () => {
    mockOnline.mockReturnValue(false);
    const message = 'Sem conexão. Conecte-se à internet para usar a Comunidade.';
    await expect(service.deleteCommunityPost('3')).rejects.toThrow(message);
    await expect(service.getCommunityFeed({ scope: 'all' })).rejects.toThrow(message);
    expect(mockRpc).not.toHaveBeenCalled();
});

it('repassa a mensagem do banco', async () => {
    respond(null, { message: 'Aceite as regras da Comunidade para participar.' });
    await expect(service.reactToCommunityPost('3', 'CLAP')).rejects.toThrow('Aceite as regras da Comunidade para participar.');
});
