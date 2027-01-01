import { applyReaction, getActiveMentionQuery, getAudienceOptions, getMentionIds, getNotificationPostId, getPostError, splitMentions, splitServicePlace } from './communityRules';
import type { CommunityPost } from '../types/community';

describe('getPostError', () => {
    const post = { body: 'oi', photosCount: 0, kind: 'POST' as const, praisedUserId: null };
    it.each([
        ['vazia', { body: '  \n' }, 'Escreva algo ou adicione uma foto.'],
        ['3.001 caracteres', { body: 'a'.repeat(3001) }, 'O texto pode ter até 3.000 caracteres.'],
        ['5 fotos', { photosCount: 5 }, 'Adicione até 4 fotos.'],
        ['elogio sem pessoa', { kind: 'PRAISE' as const }, 'Escolha quem você quer elogiar.'],
        ['só foto', { body: '', photosCount: 1 }, null],
        ['no limite', { body: 'a'.repeat(3000), photosCount: 4 }, null],
        ['espaço nas pontas não conta', { body: ` ${'a'.repeat(3000)} ` }, null],
        ['emoji conta como um caractere, igual ao banco', { body: '👏'.repeat(3000) }, null],
        ['elogio com pessoa', { kind: 'PRAISE' as const, praisedUserId: '2' }, null],
    ])('%s', (_n, change, expected) => expect(getPostError({ ...post, ...change })).toBe(expected));
});

describe('getAudienceOptions', () => {
    const values = (user: Parameters<typeof getAudienceOptions>[0]) => getAudienceOptions(user).map(o => o.value);
    it('a empresa vem primeiro', () => expect(values({ companyId: '1', teamId: '2' })).toEqual(['COMPANY', 'TEAM', 'ALL', 'GROUP']));
    it('sem equipe', () => expect(values({ companyId: '1', teamId: null })).toEqual(['COMPANY', 'ALL', 'GROUP']));
    it('sem empresa', () => expect(values({ teamId: undefined })).toEqual(['ALL', 'GROUP']));
});

describe('applyReaction', () => {
    const post = { id: '1', reactions: { CLAP: 2, LOVE: 0, IDEA: 1 }, myReaction: 'CLAP' } as CommunityPost;
    it('trocar ajusta os dois totais', () =>
        expect(applyReaction(post, 'IDEA')).toMatchObject({ reactions: { CLAP: 1, LOVE: 0, IDEA: 2 }, myReaction: 'IDEA' }));
    it('remover', () => expect(applyReaction(post, null)).toMatchObject({ reactions: { CLAP: 1, LOVE: 0, IDEA: 1 }, myReaction: null }));
    it('repetir a mesma não soma', () => expect(applyReaction(post, 'CLAP').reactions).toEqual(post.reactions));
    it('nunca fica negativo', () =>
        expect(applyReaction({ ...post, reactions: { CLAP: 0, LOVE: 0, IDEA: 0 } }, null).reactions.CLAP).toBe(0));
    it('não altera a publicação original', () => {
        applyReaction(post, null);
        expect(post.reactions.CLAP).toBe(2);
    });
});

describe('getActiveMentionQuery', () => {
    it.each([
        ['oi @an', 6, 'an'], ['@', 1, ''], ['oi @joão', 8, 'joão'], ['linha\n@b', 8, 'b'], ['(@ana', 5, 'ana'],
        ['a@b.com', 7, null], ['oi @ana tudo', 12, null], ['oi', 2, null], ['oi @ana', 2, null],
    ])('%j na posição %i → %j', (text, caret, expected) => expect(getActiveMentionQuery(text, caret)).toBe(expected));
});

describe('splitMentions', () => {
    const people = [{ id: '1', name: 'Ana' }, { id: '2', name: 'Ana Paula' }, { id: '3', name: 'J. (TI)' }];
    it('marca o nome mais longo', () => expect(splitMentions('oi @Ana Paula e @Ana!', people)).toEqual([
        { text: 'oi ' }, { text: '@Ana Paula', userId: '2' }, { text: ' e ' }, { text: '@Ana', userId: '1' }, { text: '!' },
    ]));
    it('não marca pedaço de outra palavra nem e-mail', () =>
        expect(splitMentions('@Anabela x@Ana', people)).toEqual([{ text: '@Anabela x@Ana' }]));
    it('nome com pontuação', () => expect(splitMentions('@J. (TI) oi', people)).toEqual([{ text: '@J. (TI)', userId: '3' }, { text: ' oi' }]));
    it('sem menções, devolve o texto', () => expect(splitMentions('oi @Ana', [])).toEqual([{ text: 'oi @Ana' }]));
    it('texto vazio', () => expect(splitMentions('', people)).toEqual([]));
});

describe('getMentionIds', () => {
    const people = [{ id: '1', name: 'Ana' }, { id: '2', name: 'Bruno Lima' }];
    it('só quem continua no texto, uma vez cada', () => {
        expect(getMentionIds('oi @Bruno Lima e @Bruno Lima', people)).toEqual(['2']);
        expect(getMentionIds('oi', people)).toEqual([]);
    });
});

describe('getNotificationPostId', () => {
    it.each(['community_mention', 'community_praise', 'community_comment', 'community_report'])('%s abre a publicação', type => {
        expect(getNotificationPostId({ type, tableId: '10' })).toBe('10');
    });

    it('denúncia de pessoa vem sem publicação: não abre tela', () => {
        expect(getNotificationPostId({ type: 'community_report' })).toBeNull();
    });

    it('aviso de outro assunto não abre a Comunidade', () => {
        expect(getNotificationPostId({ type: 'visit_chat', tableId: '10' })).toBeNull();
    });
});

describe('splitServicePlace', () => {
    it('separa a unidade e o setor/posição do resto do texto', () => {
        expect(splitServicePlace('Unidade: EBAP 04\nSetor/Posição: ENT.ENERGIA > CONCESSIONARIA\n\nFaltou energia.\n\nVoltou.'))
            .toEqual({ unit: 'EBAP 04', position: 'ENT.ENERGIA > CONCESSIONARIA', text: 'Faltou energia.\n\nVoltou.' });
    });
    it('só um dos dois, e sem mais texto', () => {
        expect(splitServicePlace('Unidade: EBAP 04\n\nOi')).toEqual({ unit: 'EBAP 04', position: '', text: 'Oi' });
        expect(splitServicePlace('Setor/Posição: GMB 1\n\nOi')).toEqual({ unit: '', position: 'GMB 1', text: 'Oi' });
        expect(splitServicePlace('Unidade: EBAP 04')).toEqual({ unit: 'EBAP 04', position: '', text: '' });
    });
    it('texto comum não muda, nem quando cita a unidade no meio', () => {
        for (const body of ['', 'Bom dia', 'Oi\nUnidade: EBAP 04', 'Unidade: EBAP 04 parou\nSegue o aviso']) {
            expect(splitServicePlace(body)).toEqual({ unit: '', position: '', text: body });
        }
    });
});
