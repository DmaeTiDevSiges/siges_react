import type { User } from '../types';

/**
 * Lembrete gentil da foto de perfil (components/users/ProfilePhotoReminder).
 * Aparece no máximo três vezes: na primeira abertura, 7 dias depois e 30 dias depois.
 * Depois disso resta só o selo no avatar do topo, até a pessoa trocar a foto.
 */

export type PhotoNeed = 'missing' | 'rejected';

export interface PhotoReminderState {
    need: PhotoNeed;
    /** Quantas vezes já apareceu. */
    count: number;
    lastAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Espera antes da 1ª, da 2ª e da 3ª vez. */
const WAIT_DAYS = [0, 7, 30];

/** Situação da foto a partir da linha de `users`. `noImageUser.png` é a imagem genérica. */
export const photoFieldsFromRow = (row: { img_file_name?: string | null; img_face_verified?: boolean | null; img_face_reason?: string | null }) => ({
    hasPhoto: !!row.img_file_name && row.img_file_name !== 'noImageUser.png',
    imgFaceVerified: row.img_face_verified ?? null,
    imgFaceReason: row.img_face_reason ?? null,
});

/** Sem foto ou recusada na revisão. Foto ainda não revisada não é cobrada. */
export const photoNeed = (user?: Partial<User> | null): PhotoNeed | null => {
    if (user?.hasPhoto === false) return 'missing';
    if (user?.hasPhoto && user.imgFaceVerified === false) return 'rejected';
    return null;
};

/** Mudou o motivo (ex.: pôs a foto e ela foi recusada): a contagem recomeça. */
const countFor = (need: PhotoNeed, state: PhotoReminderState | null) => (state?.need === need ? state.count : 0);

export const isReminderDue = (need: PhotoNeed, state: PhotoReminderState | null, now: number): boolean => {
    const count = countFor(need, state);
    if (count === 0) return true;
    return count < WAIT_DAYS.length && now - state!.lastAt >= WAIT_DAYS[count] * DAY_MS;
};

export const registerShown = (need: PhotoNeed, state: PhotoReminderState | null, now: number): PhotoReminderState =>
    ({ need, count: countFor(need, state) + 1, lastAt: now });

export const firstNameOf = (user?: Partial<User> | null): string => {
    const first = (user?.nameFull || user?.nameShort || '').trim().split(/\s+/)[0] ?? '';
    return first.charAt(0).toLocaleUpperCase('pt-BR') + first.slice(1).toLocaleLowerCase('pt-BR');
};

/** `timesShown`: quantas vezes já tinha aparecido antes desta. */
export const photoReminderText = (need: PhotoNeed, timesShown: number, firstName: string, reason?: string | null): { title: string; body: string } => {
    const isLast = timesShown >= WAIT_DAYS.length - 1;
    const lastNote = ' Este é o último lembrete: depois, é só tocar no seu avatar quando quiser.';

    if (need === 'rejected') {
        const tip = reason === 'multiple_faces'
            ? 'A foto precisa ter só você. Tire outra sem mais ninguém por perto.'
            : 'Não conseguimos ver bem o seu rosto na foto. Tente de frente, em um lugar claro e sem boné.';
        return { title: firstName ? `Quase lá, ${firstName}!` : 'Quase lá!', body: tip + (isLast ? lastNote : '') };
    }
    if (timesShown === 0) {
        return {
            title: `Oi${firstName ? `, ${firstName}` : ''}! Que tal colocar um rosto no seu nome?`,
            body: 'Com a sua foto, a equipe e os clientes sabem quem está chegando. Leva menos de 1 minuto.',
        };
    }
    if (!isLast) {
        return { title: 'Sua equipe já te conhece, só falta a foto', body: 'Leva menos de 1 minuto, e a câmera ajuda a enquadrar o rosto.' };
    }
    return { title: `${firstName ? `${firstName}, a` : 'A'}inda dá tempo de mostrar o rosto`, body: 'Uma selfie rápida já resolve.' + lastNote };
};
