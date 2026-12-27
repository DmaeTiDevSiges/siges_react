import { firstNameOf, isReminderDue, photoFieldsFromRow, photoReminderText, photoNeed, registerShown, type PhotoReminderState } from './profilePhotoReminder';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 27, 12);

describe('photoNeed', () => {
    it.each([
        [{ hasPhoto: false, imgFaceVerified: null }, 'missing'],
        [{ hasPhoto: true, imgFaceVerified: false }, 'rejected'],
        [{ hasPhoto: true, imgFaceVerified: null }, null], // ainda não revisada: não cobra
        [{ hasPhoto: true, imgFaceVerified: true }, null],
        [{}, null], // perfil guardado antes desta versão: não se sabe
        [null, null],
    ])('%j → %s', (user, expected) => expect(photoNeed(user)).toBe(expected));
});

describe('photoFieldsFromRow', () => {
    it.each([
        [{ img_file_name: null }, 'missing'],
        [{ img_file_name: 'noImageUser.png' }, 'missing'],
        [{ img_file_name: 'a.jpg', img_face_verified: false, img_face_reason: 'no_face' }, 'rejected'],
        [{ img_file_name: 'a.jpg' }, null],
    ])('%j → %s', (row, expected) => expect(photoNeed(photoFieldsFromRow(row))).toBe(expected));
});

describe('isReminderDue — 1ª vez, 7 dias, 30 dias e para', () => {
    it('segue os intervalos e nunca passa de três', () => {
        let state: PhotoReminderState | null = null;
        expect(isReminderDue('missing', state, T0)).toBe(true);
        state = registerShown('missing', state, T0);
        expect(isReminderDue('missing', state, T0 + 7 * DAY - 1)).toBe(false);
        expect(isReminderDue('missing', state, T0 + 7 * DAY)).toBe(true);
        state = registerShown('missing', state, T0 + 7 * DAY);
        expect(isReminderDue('missing', state, T0 + 37 * DAY - 1)).toBe(false);
        expect(isReminderDue('missing', state, T0 + 37 * DAY)).toBe(true);
        state = registerShown('missing', state, T0 + 37 * DAY);
        expect(state.count).toBe(3);
        expect(isReminderDue('missing', state, T0 + 4000 * DAY)).toBe(false);
    });

    it('foto recusada depois é outro assunto: recomeça', () => {
        const done: PhotoReminderState = { need: 'missing', count: 3, lastAt: T0 };
        expect(isReminderDue('rejected', done, T0 + 1)).toBe(true);
        expect(registerShown('rejected', done, T0 + 1)).toEqual({ need: 'rejected', count: 1, lastAt: T0 + 1 });
    });
});

describe('textos', () => {
    it('chama pelo primeiro nome, mesmo cadastrado em maiúsculas', () => {
        expect(firstNameOf({ nameFull: 'ÂNGELA MARIA SOUZA' })).toBe('Ângela');
        expect(firstNameOf({ nameFull: '  ana souza' })).toBe('Ana');
        expect(firstNameOf({})).toBe('');
    });

    it('muda a cada vez; a última avisa que é a última', () => {
        const texts = [0, 1, 2].map(n => photoReminderText('missing', n, 'Ana'));
        expect(texts[0].title).toBe('Oi, Ana! Que tal colocar um rosto no seu nome?');
        expect(new Set(texts.map(t => t.title)).size).toBe(3);
        expect(texts[2].body).toMatch(/último lembrete/);
    });

    it('sem nome, não sobra vírgula', () => {
        expect(photoReminderText('missing', 0, '').title).toBe('Oi! Que tal colocar um rosto no seu nome?');
    });

    it('recusada diz o que corrigir, conforme o motivo', () => {
        expect(photoReminderText('rejected', 0, 'Ana', 'no_face').body).toMatch(/de frente, em um lugar claro/);
        expect(photoReminderText('rejected', 0, 'Ana', 'multiple_faces').body).toMatch(/só você/);
    });

    it('nunca usa palavras de cobrança', () => {
        for (const need of ['missing', 'rejected'] as const) for (const n of [0, 1, 2]) {
            const { title, body } = photoReminderText(need, n, 'Ana');
            expect(`${title} ${body}`).not.toMatch(/obrigat|pend[êe]n|recusad/i);
        }
    });
});
