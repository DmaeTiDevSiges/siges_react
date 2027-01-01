/** Comunidade: rede social interna (docs/superpowers/specs/2027-01-01-community-design.md). */
export type CommunityAudience = 'ALL' | 'COMPANY' | 'TEAM' | 'GROUP';
export type CommunityScope = 'all' | 'company' | 'team';
export type CommunityReaction = 'CLAP' | 'LOVE' | 'IDEA';
export type CommunityPostKind = 'POST' | 'PRAISE';

export interface CommunityPerson {
    id: string;
    name: string;
    avatarUrl: string | null;
    jobName: string | null;
    teamName: string | null;
    companyName: string | null;
}

/** Integrante da minha equipe ou de um grupo meu. */
export interface CommunityTeammate extends CommunityPerson {
    /** Administra a Comunidade da empresa: vê mesmo se for desmarcado. */
    alwaysSees: boolean;
}

/** Grupo particular: só quem criou vê. */
export interface CommunityGroup { id: string; name: string; people: CommunityTeammate[] }

export interface CommunityMention { id: string; name: string }

export interface CommunityPost {
    id: string;
    kind: CommunityPostKind;
    audience: CommunityAudience;
    body: string;
    /** Caminhos no bucket privado: abrir com r2Service.downloadPrivateFile. */
    photos: string[];
    author: CommunityPerson;
    /** Quem recebeu o elogio (kind PRAISE). */
    praised: CommunityPerson | null;
    mentions: CommunityMention[];
    reactions: Record<CommunityReaction, number>;
    myReaction: CommunityReaction | null;
    commentsCount: number;
    isPinned: boolean;
    createdAt: string;
    editedAt: string | null;
    canEdit: boolean;
    canDelete: boolean;
    canPin: boolean;
    /** Foto da unidade atendida, na publicação feita pela divulgação de serviço. */
    unitPhotoUrl: string | null;
}

export interface CommunityComment {
    id: string;
    postId: string;
    body: string;
    /** Caminhos no bucket privado, como na publicação. */
    photos: string[];
    author: CommunityPerson;
    mentions: CommunityMention[];
    createdAt: string;
    editedAt: string | null;
    canEdit: boolean;
    canDelete: boolean;
}

export interface CommunityProfile {
    person: CommunityPerson;
    badges: { code: string; name: string; year: number; month: number }[];
}

export interface CommunityPostInput {
    /** Gerado uma vez por formulário: reenviar com o mesmo não duplica a publicação. */
    clientUuid: string;
    kind: CommunityPostKind;
    audience: CommunityAudience;
    body: string;
    photos: string[];
    praisedUserId: string | null;
    mentionIds: string[];
    /** Só com público TEAM: integrantes que não veem a publicação. */
    hiddenUserIds?: string[];
    /** Só com público GROUP: quem vê a publicação. A lista fica fixa, mesmo se o grupo mudar depois. */
    visibleUserIds?: string[];
}
