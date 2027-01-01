import type { CommunityComment, CommunityPerson, CommunityPost } from '../types/community';

export const person = (id: string, name: string, extra: Partial<CommunityPerson> = {}): CommunityPerson => ({
    id, name, avatarUrl: null, jobName: 'Técnico', teamName: 'Equipe 1', companyName: 'DMAE', ...extra,
});

export const makePost = (extra: Partial<CommunityPost> = {}): CommunityPost => ({
    id: '10', kind: 'POST', audience: 'COMPANY', body: 'Bom dia, pessoal', photos: [], author: person('2', 'Ana'), praised: null,
    mentions: [], reactions: { CLAP: 1, LOVE: 0, IDEA: 0 }, myReaction: null, commentsCount: 2, isPinned: false,
    createdAt: '2026-12-31T10:00:00', editedAt: null, canEdit: false, canDelete: false, canPin: false, unitPhotoUrl: null, ...extra,
});

export const makeComment = (extra: Partial<CommunityComment> = {}): CommunityComment => ({
    id: '5', postId: '10', body: 'Muito bom', photos: [], author: person('3', 'Bruno'), mentions: [],
    createdAt: '2026-12-31T11:00:00', editedAt: null, canEdit: false, canDelete: false, ...extra,
});
