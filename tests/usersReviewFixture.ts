import type { ReviewBoard, ReviewPerson, ReviewTeam } from '../services/users/usersReviewService';

/** Dados de exemplo da revisão da equipe, usados nos testes de tela. */
export const reviewTeam = (id: string, over: Partial<ReviewTeam> = {}): ReviewTeam =>
    ({ id, code: `EQ-${id}`, name: `Equipe ${id}`, isAvailable: true, ...over });

export const reviewPerson = (id: string, name: string, over: Partial<ReviewPerson> = {}): ReviewPerson => ({
    id, uuid: `uuid-${id}`, name, statusId: 2, isTeamLeader: false, isAdmin: false, isSelf: false, inVisit: false,
    teamId: '1', homeTeamId: null, homeTeamName: null, vehicleId: null, vehicleLabel: null, vehicleSharedWith: [],
    hasNoVehicle: false, hasNoMobile: false, mobile: '51999998888', workRegime: 'SEG_SEX', shiftReferenceDate: null,
    shiftStart: '08:00:00', shiftEnd: '18:00:00', missing: [], isConfirmed: false, confirmedAt: null, confirmedByName: null, version: `v${id}`,
    ...over,
});

export const reviewBoard = (people: ReviewPerson[], teams = [reviewTeam('1'), reviewTeam('2')]): ReviewBoard => ({ teams, people });
