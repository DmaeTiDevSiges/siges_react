import { mergeNewerPositions } from './trackerPositions';

const user: any = { id: '1', nameShort: 'Ana', latitude: -30, longitude: -51, trackerHeartbeatAt: '2026-12-25T10:00:00' };
const position = (at?: string) => ({ id: '1', latitude: -30.1, longitude: -51.1, trackerHeartbeatAt: at, trackerAccuracy: 15 });

describe('mergeNewerPositions', () => {
    it('aplica a posição mais nova e mantém o resto do usuário', () => {
        expect(mergeNewerPositions([user], [position('2026-12-25T10:00:15.5')])).toEqual([
            { ...user, latitude: -30.1, longitude: -51.1, trackerHeartbeatAt: '2026-12-25T10:00:15.5', trackerAccuracy: 15 },
        ]);
    });

    it('posição antiga, igual, sem horário ou de outro usuário devolve a mesma lista', () => {
        const users = [user];
        for (const p of [position('2026-12-25T09:59:00'), position(user.trackerHeartbeatAt), position(), { ...position('2026-12-25T11:00:00'), id: '2' }]) {
            expect(mergeNewerPositions(users, [p])).toBe(users);
        }
    });

    it('quem ainda não tinha posição passa a ter', () => {
        expect(mergeNewerPositions([{ id: '1' } as any], [position('2026-12-25T10:00:00')])[0].latitude).toBe(-30.1);
    });
});
