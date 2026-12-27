/**
 * Acesso suspenso (usuário inativo).
 *
 * Com a sessão aberta, a situação vem do cadastro (statusId 3). Quando o login
 * recusa renovar a sessão de um inativo, ela some do aparelho e não há mais
 * cadastro para ler: a marca daqui explica por que o app parou.
 */
export const ACCESS_SUSPENDED_MESSAGE = 'Seu acesso está suspenso. Fale com o administrador da sua empresa.';

const INACTIVE_STATUS_ID = 3;

const listeners = new Set<() => void>();
/** Só em memória: reaberto o app, quem explica é o login — e ninguém herda a tela de outra pessoa. */
let isMarkedNow = false;

export const isAccessSuspended = (): boolean => isMarkedNow;

const setMark = (isMarked: boolean): void => {
    if (isMarkedNow === isMarked) return;
    isMarkedNow = isMarked;
    listeners.forEach(l => l());
};

export const markAccessSuspended = (): void => setMark(true);
export const clearAccessSuspended = (): void => setMark(false);

export const subscribeAccessSuspension = (cb: () => void): (() => void) => {
    listeners.add(cb);
    return () => {
        listeners.delete(cb);
    };
};

/** Erro do login para usuário bloqueado (AuthError do supabase-js). */
export const isUserBannedError = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === 'user_banned';

const urlOf = (input: RequestInfo | URL): string =>
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

/**
 * Observa as respostas do login: renovação recusada por bloqueio marca a
 * suspensão; sessão aceita limpa. Entrada recusada não marca — em aparelho
 * compartilhado, quem tentou pode não ser quem usa a seguir.
 */
export const withSuspensionDetection = (baseFetch: typeof fetch): typeof fetch => async (input, init) => {
    const res = await baseFetch(input, init);
    const url = urlOf(input);
    if (!url.includes('/auth/v1/token')) return res;
    if (res.ok) {
        clearAccessSuspended();
    } else if (res.status < 500 && url.includes('grant_type=refresh_token')) {
        const body = await res.clone().json().catch(() => null);
        if (body?.error_code === 'user_banned' || body?.code === 'user_banned') markAccessSuspended();
    }
    return res;
};

export const shouldShowSuspended = (i: {
    statusId?: number;
    hasOpenVisit: boolean;
    /** Início de visita ainda por enviar (useSuspensionHold). */
    isHeld: boolean;
    hasUser: boolean;
    isMarked: boolean;
    isImpersonating: boolean;
}): boolean => {
    if (i.isImpersonating) return false;
    if (!i.hasUser) return i.isMarked;
    return i.statusId === INACTIVE_STATUS_ID && !i.hasOpenVisit && !i.isHeld;
};
