/**
 * No navegador, o login é o modal da landing (public/about.html), servida na raiz do site.
 * O app Android/iOS e o desktop não passam pela landing e continuam com a LoginScreen.
 */

/** Âncora que faz a landing abrir já com o modal de login (ver public/about.html e public/open-app.js). */
export const LANDING_LOGIN_URL = '/#entrar';

/** Tela pedida antes do login; a landing volta para ela depois de entrar. */
export const AFTER_LOGIN_KEY = 'siges_after_login';

type LandingWindow = {
    location: Pick<Location, 'pathname' | 'search' | 'replace' | 'reload'>;
    history: Pick<History, 'replaceState'>;
    sessionStorage: Pick<Storage, 'setItem' | 'removeItem'>;
};

export function goToLandingLogin(w: LandingWindow = window): void {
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
