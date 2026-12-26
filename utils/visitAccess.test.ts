import { canCloseVisit, canStartVisit } from './visitAccess';

describe('canStartVisit', () => {
    const user = { id: '7', isAvailable: true };
    const order = (statusId: number) => ({ teamLeaderId: '7', statusId });

    it.each([3, 4, 5, 6])('líder disponível inicia em OS na situação %s', (statusId) => {
        expect(canStartVisit(order(statusId), user)).toBe(true);
    });
    it.each([1, 2, 7, 8])('não inicia em OS na situação %s', (statusId) => {
        expect(canStartVisit(order(statusId), user)).toBe(false);
    });
    it('só o líder da OS, e disponível', () => {
        expect(canStartVisit(order(3), { id: '9', isAvailable: true })).toBe(false);
        expect(canStartVisit(order(3), { id: '7', isAvailable: false })).toBe(false);
        expect(canStartVisit(order(3), null)).toBe(false);
        expect(canStartVisit({ statusId: 3 }, { isAvailable: true })).toBe(false);
    });
});

describe('canCloseVisit', () => {
    const open = { ovStatusId: 1, ovTeamLeadId: '7' };

    it('líder da visita e administrador geral encerram', () => {
        expect(canCloseVisit(open, { id: '7' })).toBe(true);
        expect(canCloseVisit(open, { id: '9', isAdminSuper: true })).toBe(true);
    });
    it('outra pessoa não encerra', () => {
        expect(canCloseVisit(open, { id: '9', isAdminSuper: false })).toBe(false);
        expect(canCloseVisit(open, null)).toBe(false);
        expect(canCloseVisit({ ovStatusId: 1 }, {})).toBe(false);
    });
    it('visita já encerrada não encerra de novo', () => {
        expect(canCloseVisit({ ...open, ovStatusId: 2 }, { id: '7' })).toBe(false);
    });
});
