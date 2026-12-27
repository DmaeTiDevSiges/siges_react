import React, { useEffect, useState } from 'react';
import { MdLockOutline } from 'react-icons/md';
import { Button } from '../../components/ui/Button';
import { dataService } from '../../services/dataService';
import { ACCESS_SUSPENDED_MESSAGE, clearAccessSuspended } from '../../services/core/accessSuspension';
import { confirmLogoutWithOfflineQueue } from '../../services/offline/offlineLogoutGuard';
import { getOfflineSyncState, subscribeOfflineSync } from '../../services/offline/offlineSync';

const queueNotice = (n: number) =>
    n === 1
        ? 'Há 1 alteração feita sem internet guardada neste aparelho. Ela será enviada quando seu acesso for liberado e você entrar de novo.'
        : `Há ${n} alterações feitas sem internet guardadas neste aparelho. Elas serão enviadas quando seu acesso for liberado e você entrar de novo.`;

/** Usuário inativo: substitui o app inteiro. Só permite sair; a fila offline fica no aparelho. */
export const AccessSuspendedScreen: React.FC<{ userUuid?: string }> = ({ userUuid }) => {
    const [queued, setQueued] = useState(() => getOfflineSyncState().summary.total);
    const [isLeaving, setIsLeaving] = useState(false);

    useEffect(() => subscribeOfflineSync(s => setQueued(s.summary.total)), []);

    const handleLeave = async () => {
        setIsLeaving(true);
        try {
            if (!(await confirmLogoutWithOfflineQueue())) return;
            clearAccessSuspended();
            await dataService.signOut(userUuid, false);
        } finally {
            setIsLeaving(false);
        }
    };

    return (
        <main className="flex min-h-screen flex-col items-center justify-center bg-bg p-6 text-center safe-area-top safe-area-bottom">
            <div className="flex w-full max-w-sm flex-col items-center gap-5 rounded-3xl bg-surface p-8">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-2 text-fg-muted">
                    <MdLockOutline className="text-3xl" aria-hidden />
                </span>
                <h1 className="text-lg font-semibold text-fg">{ACCESS_SUSPENDED_MESSAGE}</h1>
                {queued > 0 && <p className="text-sm text-fg-muted">{queueNotice(queued)}</p>}
                <Button fullWidth onClick={handleLeave} disabled={isLeaving}>Sair</Button>
            </div>
        </main>
    );
};
