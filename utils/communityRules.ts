/** Regras puras da Comunidade. Os limites são os mesmos da migration 20261308. */
import type { CommunityAudience, CommunityMention, CommunityPost, CommunityPostKind, CommunityReaction } from '../types/community';

export const MAX_POST_LENGTH = 3000;
export const MAX_COMMENT_LENGTH = 1000;
export const MAX_PHOTOS = 4;

/** Conta como o Postgres (emoji = 1), e não como `length` (emoji = 2). */
export const countChars = (text: string): number => [...text.trim()].length;

/** O que impede de publicar, ou null. */
export const getPostError = (p: { body: string; photosCount: number; kind: CommunityPostKind; praisedUserId: string | null }): string | null => {
    const length = countChars(p.body);
    if (p.kind === 'PRAISE' && !p.praisedUserId) return 'Escolha quem você quer elogiar.';
    if (!length && !p.photosCount) return 'Escreva algo ou adicione uma foto.';
    if (length > MAX_POST_LENGTH) return 'O texto pode ter até 3.000 caracteres.';
    if (p.photosCount > MAX_PHOTOS) return 'Adicione até 4 fotos.';
    return null;
};

/** O que impede de comentar, ou null. */
export const getCommentError = (length: number, photosCount: number): string | null => {
    if (!length && !photosCount) return 'Escreva algo ou adicione uma foto.';
    return length > MAX_COMMENT_LENGTH ? 'O comentário pode ter até 1.000 caracteres.' : null;
};

/** De quanto em quanto tempo o feed e a publicação aberta se atualizam, com o app visível. */
export const COMMUNITY_REFRESH_MS = 60_000;

/** Opções de "quem vê"; a primeira é a padrão. */
export const getAudienceOptions = (user: { companyId?: string | null; teamId?: string | null }): { value: CommunityAudience; label: string }[] => [
    ...(user.companyId ? [{ value: 'COMPANY' as const, label: 'Minha empresa' }] : []),
    ...(user.teamId ? [{ value: 'TEAM' as const, label: 'Minha equipe' }] : []),
    { value: 'ALL' as const, label: 'Todos' },
    { value: 'GROUP' as const, label: 'Grupo' },
];

/** A publicação com a minha reação trocada, para a tela responder antes do banco. */
export const applyReaction = (post: CommunityPost, next: CommunityReaction | null): CommunityPost => {
    const reactions = { ...post.reactions };
    if (post.myReaction) reactions[post.myReaction] = Math.max(0, reactions[post.myReaction] - 1);
    if (next) reactions[next] += 1;
    return { ...post, reactions, myReaction: next };
};

/** O que está sendo digitado depois do @, na posição do cursor; null fora de uma menção. */
export const getActiveMentionQuery = (text: string, caret: number): string | null =>
    /(?:^|[\s(])@([\p{L}\p{N}._-]*)$/u.exec(text.slice(0, caret))?.[1] ?? null;

/** Separa o texto para destacar "@Nome" de quem foi mencionado. */
export const splitMentions = (body: string, mentions: CommunityMention[]): { text: string; userId?: string }[] => {
    if (!body) return [];
    if (!mentions.length) return [{ text: body }];
    const names = mentions.map(m => m.name).sort((a, b) => b.length - a.length)
        .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // Sem lookbehind: o iOS anterior ao 16.4 não aceita.
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])@(${names.join('|')})(?![\\p{L}\\p{N}])`, 'gu');
    const parts: { text: string; userId?: string }[] = [];
    let last = 0;
    for (const match of body.matchAll(pattern)) {
        const start = match.index + match[1].length;
        if (start > last) parts.push({ text: body.slice(last, start) });
        parts.push({ text: `@${match[2]}`, userId: mentions.find(m => m.name === match[2])!.id });
        last = match.index + match[0].length;
    }
    if (last < body.length) parts.push({ text: body.slice(last) });
    return parts;
};

/** Ids de quem continua mencionado no texto: quem escolheu e depois apagou o nome não avisa a pessoa. */
export const getMentionIds = (body: string, mentions: CommunityMention[]): string[] =>
    [...new Set(splitMentions(body, mentions).flatMap(part => part.userId ?? []))];

/** Publicação que o aviso abre, ou null. Denúncia de pessoa vem sem publicação. */
export const getNotificationPostId = (notification: { type: string; tableId?: string }): string | null =>
    (notification.type.startsWith('community_') && notification.tableId) || null;

/** Publicação de serviço abre com "Unidade: …" e "Setor/Posição: …" (getServicePlace) e uma linha em branco. */
export const splitServicePlace = (body: string): { unit: string; position: string; text: string } => {
    const match = /^(?=Unidade: |Setor\/Posição: )(?:Unidade: (.+))?(?:\n?Setor\/Posição: (.+))?(?:\n\n([\s\S]*))?$/.exec(body);
    return match ? { unit: match[1] ?? '', position: match[2] ?? '', text: match[3] ?? '' } : { unit: '', position: '', text: body };
};
