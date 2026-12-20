import { AFTER_LOGIN_KEY, goToLandingLogin, NATIVE_LANDING_URL, nativeRecoveryUrl } from './landingLogin';

const run = (pathname: string, search = '', native = false) => {
    const w = {
        location: { pathname, search, replace: jest.fn(), reload: jest.fn() },
        history: { replaceState: jest.fn() },
        sessionStorage: { setItem: jest.fn(), removeItem: jest.fn() },
    };
    goToLandingLogin(w, native);
    return w;
};

describe('goToLandingLogin', () => {
    it('leva /app para o modal de login da landing', () => {
        const w = run('/app');
        expect(w.location.replace).toHaveBeenCalledWith('/#entrar');
        expect(w.sessionStorage.setItem).not.toHaveBeenCalled();
    });

    it('guarda a tela pedida para voltar a ela depois do login', () => {
        const w = run('/ordens', '?a=1');
        expect(w.sessionStorage.setItem).toHaveBeenCalledWith(AFTER_LOGIN_KEY, '/ordens?a=1');
    });

    it('não guarda links de recuperação de senha', () => {
        expect(run('/app', '?auth=forgot').sessionStorage.setItem).not.toHaveBeenCalled();
    });

    it.each(['/', '/app'])('no app Android/iOS, %s abre a landing do pacote', (pathname) => {
        const w = run(pathname, '', true);
        expect(w.location.replace).toHaveBeenCalledWith(NATIVE_LANDING_URL);
        expect(w.location.reload).not.toHaveBeenCalled();
    });

    it('na raiz, recarrega a página (só a âncora não navegaria)', () => {
        const w = run('/');
        expect(w.history.replaceState).toHaveBeenCalledWith(null, '', '/#entrar');
        expect(w.location.reload).toHaveBeenCalled();
        expect(w.location.replace).not.toHaveBeenCalled();
    });
});

describe('nativeRecoveryUrl (link do e-mail aberto no app Android/iOS)', () => {
    const link = 'https://siges-app.com.br/reset-password?token_hash=abc&type=recovery';

    it('abre o modal "Nova senha" na landing do pacote', () => {
        expect(nativeRecoveryUrl(link, null)).toBe('/about.html?token_hash=abc&type=recovery');
        expect(nativeRecoveryUrl('siges://reset-password?token_hash=abc&type=recovery', 'outro')).toBe('/about.html?token_hash=abc&type=recovery');
    });

    it('ignora link já usado e não trata outros links', () => {
        expect(nativeRecoveryUrl(link, 'abc')).toBe('');
        expect(nativeRecoveryUrl('siges://reset-password?code=abc&type=recovery', null)).toBeNull();
        expect(nativeRecoveryUrl('siges://app/orders', null)).toBeNull();
    });
});
