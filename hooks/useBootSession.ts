import { useEffect, useState } from 'react';
import { readStoredSessionUserId } from '../services/core/supabase';

export type BootSession = 'checking' | 'saved' | 'none';

/**
 * Há login salvo no aparelho nesta abertura? Lê só o armazenamento local, sem rede, para a splash
 * aparecer enquanto o login é verificado. Depois da primeira verificação volta a 'none': entrar de
 * novo sem recarregar (desktop, troca de senha) não é abertura do app.
 */
export function useBootSession(authLoading: boolean): BootSession {
    const [session, setSession] = useState<BootSession>('checking');

    useEffect(() => {
        if (!authLoading) { setSession('none'); return; }
        let active = true;
        readStoredSessionUserId().then((id) => {
            if (active) setSession((prev) => (prev === 'checking' ? (id ? 'saved' : 'none') : prev));
        });
        return () => { active = false; };
    }, [authLoading]);

    return session;
}
