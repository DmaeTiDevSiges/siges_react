import React, { useEffect, useState } from 'react';
import { Preferences } from '@capacitor/preferences';
import type { User } from '../../types';
import { isOnline } from '../../services/offline/offlineConfig';
import { firstNameOf, isReminderDue, photoNeed, photoReminderText, registerShown, type PhotoReminderState } from '../../utils/profilePhotoReminder';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** Deixa a tela assentar antes de falar e, se houver outra janela na frente, tenta de novo. */
const CHECK_MS = 1500;

const storageKey = (userId: string) => `profile_photo_reminder_${userId}`;

const parse = (raw: string | null): PhotoReminderState | null => {
    try { return raw ? JSON.parse(raw) as PhotoReminderState : null; } catch { return null; }
};

/** localStorage com cópia no Preferences: no celular o WebView pode perder o localStorage. */
const readState = async (key: string): Promise<PhotoReminderState | null> => {
    try {
        const local = localStorage.getItem(key);
        if (local) return parse(local);
    } catch { /* segue para o Preferences */ }
    const saved = await Preferences.get({ key }).catch(() => null);
    return parse(saved?.value ?? null);
};

const saveState = (key: string, state: PhotoReminderState) => {
    const value = JSON.stringify(state);
    try { localStorage.setItem(key, value); } catch { /* sem storage */ }
    Preferences.set({ key, value }).catch(() => {});
};

const clearState = (key: string) => {
    try { localStorage.removeItem(key); } catch { /* sem storage */ }
    Preferences.remove({ key }).catch(() => {});
};

interface ProfilePhotoReminderProps {
    user?: Partial<User> | null;
    /** Há algo mais importante na frente (abertura, visita em andamento, alerta de turno…). */
    blocked: boolean;
    onTakePhoto: () => void;
}

/** Convite para pôr ou trocar a foto de perfil. Regras e textos em utils/profilePhotoReminder. */
export const ProfilePhotoReminder: React.FC<ProfilePhotoReminderProps> = ({ user, blocked, onTakePhoto }) => {
    const [text, setText] = useState<{ title: string; body: string } | null>(null);
    const [isOpen, setIsOpen] = useState(false);

    const userId = user?.id;
    const need = photoNeed(user);
    const photoOk = !!user?.hasPhoto && user.imgFaceVerified === true;
    const firstName = firstNameOf(user);
    const reason = user?.imgFaceReason;

    useEffect(() => {
        if (userId && photoOk) clearState(storageKey(userId));
    }, [userId, photoOk]);

    useEffect(() => {
        if (!userId || !need || blocked) return;
        const key = storageKey(userId);
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout>;

        const check = async () => {
            const state = await readState(key);
            if (cancelled || !isReminderDue(need, state, Date.now())) return;
            if (!isOnline() || document.querySelector('[role="dialog"]')) {
                timer = setTimeout(check, CHECK_MS);
                return;
            }
            setText(photoReminderText(need, state?.need === need ? state.count : 0, firstName, reason));
            setIsOpen(true);
            saveState(key, registerShown(need, state, Date.now()));
        };
        timer = setTimeout(check, CHECK_MS);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [userId, need, blocked, firstName, reason]);

    const close = () => setIsOpen(false);

    return (
        <Modal isOpen={isOpen && !!need && !blocked} onClose={close} title={text?.title ?? ''} hideHeader>
            <div className="flex flex-col items-center text-center">
                <div aria-hidden="true" className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand">
                    <span className="material-symbols-outlined text-3xl">add_a_photo</span>
                </div>
                <h2 className="text-title text-fg">{text?.title}</h2>
                <p className="mt-2 text-sm text-fg-muted">{text?.body}</p>
                <div className="mt-6 flex w-full flex-col gap-3">
                    <Button fullWidth onClick={() => { close(); onTakePhoto(); }}>Tirar foto agora</Button>
                    <Button fullWidth variant="secondary" onClick={close}>Agora não</Button>
                </div>
            </div>
        </Modal>
    );
};
