/**
 * No app Android/iOS o login também é o modal da landing (public/about.html), que não usa o supabase-js e só
 * alcança o localStorage. A sessão do app fica em @capacitor/preferences, então a landing a deixa nesta chave
 * temporária e o app a move para o Preferences na primeira leitura. A chave é própria (não a do supabase-js)
 * para uma sessão antiga esquecida no localStorage nunca substituir a atual.
 */
export const NATIVE_LOGIN_HANDOFF_KEY = 'siges_native_login';

type Deps = {
    local: Pick<Storage, 'getItem' | 'removeItem'>;
    save: (key: string, value: string) => Promise<void>;
};

/** Devolve uma função que move a sessão uma única vez; leituras simultâneas esperam a mesma gravação. */
export const createNativeLoginHandoff = (sessionKey: string, { local, save }: Deps) => {
    let pending: Promise<void> | null = null;
    const move = async (): Promise<void> => {
        const raw = local.getItem(NATIVE_LOGIN_HANDOFF_KEY);
        if (!raw) return;
        let valid = false;
        try { valid = Boolean(JSON.parse(raw)?.refresh_token); } catch { /* valor inválido: descarta */ }
        if (valid) await save(sessionKey, raw);
        // Só apaga depois de gravar: se o app fechar no meio, a próxima abertura termina a troca.
        local.removeItem(NATIVE_LOGIN_HANDOFF_KEY);
    };
    return (): Promise<void> => (pending ??= move().catch(e => {
        pending = null;
        console.error('[Login] falha ao guardar a sessão no aparelho:', e);
    }));
};
