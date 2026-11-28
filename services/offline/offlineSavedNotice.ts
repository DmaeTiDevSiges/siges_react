import { toast } from 'sonner';

export const OFFLINE_SAVED_MESSAGE =
    'Sem internet: alterações salvas no aparelho. Elas serão enviadas quando a conexão voltar.';

/** Conexão precisa se manter por este tempo para o aviso poder aparecer de novo. */
const RECONNECT_STABLE_MS = 5000;

/** Avisa uma vez por período sem internet, mesmo com muitas gravações. */
export const createOfflineSavedNotice = () => {
    let shown = false;
    let release: ReturnType<typeof setTimeout> | null = null;

    return {
        show() {
            if (shown) return;
            shown = true;
            try {
                toast.warning(OFFLINE_SAVED_MESSAGE, { id: 'offline-saved' });
            } catch {
                /* sem UI (testes) */
            }
        },
        connectionChanged(isConnected: boolean) {
            if (!isConnected) {
                if (release) clearTimeout(release);
                release = null;
                return;
            }
            if (release) return;
            release = setTimeout(() => {
                release = null;
                shown = false;
            }, RECONNECT_STABLE_MS);
        },
    };
};
