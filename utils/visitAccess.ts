import type { Order, OrderVisit, User } from '../types';

/** Autorizada, Agendada, Execução e Suspensa: situações da OS em que se pode iniciar visita. */
const STARTABLE_ORDER_STATUSES = [3, 4, 5, 6];

/** Só o líder da OS, disponível, e nunca em OS não autorizada, cancelada ou concluída. */
export const canStartVisit = (
    order: Partial<Pick<Order, 'teamLeaderId' | 'statusId'>>,
    user?: Partial<Pick<User, 'id' | 'isAvailable'>> | null,
): boolean =>
    !!user?.id
    && String(user.id) === String(order.teamLeaderId ?? '')
    && user.isAvailable === true
    && STARTABLE_ORDER_STATUSES.includes(Number(order.statusId));

/** Líder da OS indisponível e fora de visita: basta ficar disponível para poder iniciar. */
export const needsAvailabilityToStart = (
    order: Parameters<typeof canStartVisit>[0],
    user?: Partial<Pick<User, 'id' | 'isAvailable' | 'isOvInProgress'>> | null,
): boolean =>
    !!user && !user.isAvailable && !user.isOvInProgress && canStartVisit(order, { ...user, isAvailable: true });

/** Visita em andamento: encerra o líder dela ou o administrador geral. */
export const canCloseVisit = (
    visit: Partial<Pick<OrderVisit, 'ovStatusId' | 'ovTeamLeadId'>>,
    user?: Partial<Pick<User, 'id' | 'isAdminSuper'>> | null,
): boolean =>
    Number(visit.ovStatusId) === 1
    && !!user
    && (user.isAdminSuper === true || (!!user.id && String(user.id) === String(visit.ovTeamLeadId ?? '')));
