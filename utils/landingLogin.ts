/**
 * O login é o modal da landing (public/about.html): no navegador ela é servida na raiz do site; no app
 * Android/iOS, vem do próprio pacote. Só o desktop (Electron) continua com a LoginScreen.
 */

/** Âncora que faz a landing abrir já com o modal de login (ver public/about.html e public/open-app.js). */
export const LANDING_LOGIN_URL = '/#entrar';

/** Landing dentro do app Android/iOS, onde a raiz é o próprio app. Abre na página inicial; "Entrar" abre o modal. */
export const NATIVE_LANDING_URL = '/about.html';

/** Tela pedida antes do login; a landing volta para ela depois de entrar. */
export const AFTER_LOGIN_KEY = 'siges_after_login';

/** Último token de nova senha já usado (gravado pela landing): o Android reentrega o link ao reabrir o app. */
export const USED_RECOVERY_KEY = 'siges_recovery_used';

/**
 * Link do e-mail de nova senha aberto dentro do app Android/iOS: endereço da landing do pacote que mostra o modal
 * "Nova senha". null se não for esse link; '' se for um link já usado, a ignorar.
 */
export function nativeRecoveryUrl(link: string, usedToken: string | null): string | null {
    const params = new URL(link).searchParams;
    const token = params.get('token_hash');
    if (!token || params.get('type') !== 'recovery') return null;
    if (token === usedToken) return '';
    return `${NATIVE_LANDING_URL}?token_hash=${encodeURIComponent(token)}&type=recovery`;
}

type LandingWindow = {
    location: Pick<Location, 'pathname' | 'search' | 'replace' | 'reload'>;
    history: Pick<History, 'replaceState'>;
    sessionStorage: Pick<Storage, 'setItem' | 'removeItem'>;
};

export function goToLandingLogin(w: LandingWindow = window, native = false): void {
    if (native) {
        w.location.replace(NATIVE_LANDING_URL);
        return;
    }
    const { pathname, search } = w.location;
    const isHome = pathname === '/' || pathname === '/app';
    const keep = (!isHome || search !== '') && !/[?&](auth|code|token_hash|type|error)=/.test(search);
    try {
        if (keep) w.sessionStorage.setItem(AFTER_LOGIN_KEY, pathname + search);
        else w.sessionStorage.removeItem(AFTER_LOGIN_KEY);
    } catch { /* sem sessionStorage: depois do login abre a tela inicial */ }

    if (pathname === '/') {
        // O app limpa a URL para "/" na recuperação de senha: só trocar a âncora não recarregaria a página.
        w.history.replaceState(null, '', LANDING_LOGIN_URL);
        w.location.reload();
    } else {
        w.location.replace(LANDING_LOGIN_URL);
    }
}
