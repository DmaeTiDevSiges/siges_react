import { getLeaderStatus } from './leaderStatus';

it.each([
    ['em visita (o banco marca como indisponível)', { isAvailable: false, ovIdInProgress: '55' }, 'busy'],
    ['em visita e disponível', { isAvailable: true, ovIdInProgress: 55 }, 'busy'],
    ['disponível', { isAvailable: true, ovIdInProgress: null }, 'available'],
    ['indisponível', { isAvailable: false, ovIdInProgress: '0' }, 'unavailable'],
    ['usuário não encontrado', undefined, 'unavailable'],
])('%s', (_name, user, expected) => {
    expect(getLeaderStatus(user)).toBe(expected);
});
