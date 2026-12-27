import type { ReviewBoard, ReviewMissing, ReviewPerson, ReviewTeam } from '../services/users/usersReviewService';

/** Regras de exibição da revisão da equipe. O que pode ou não é decidido no banco (20261292). */

export type ReviewFilter = 'pending' | 'confirmed' | 'all';
export type ReviewDrop = 'none' | 'move' | 'inactivate' | 'activate' | 'blocked';

export interface ReviewColumn {
    /** cfg_teams.id, ou 'no-team', 'analysis' e 'inactive'. */
    id: string;
    kind: 'team' | 'no-team' | 'analysis' | 'inactive';
    team?: ReviewTeam;
    people: ReviewPerson[];
    acceptsDrop: boolean;
}

export const MISSING_LABEL: Record<ReviewMissing, string> = {
    TEAM: 'equipe',
    REGIME: 'regime de trabalho',
    REFERENCE: 'dia de referência do 12x36',
    SHIFT: 'expediente',
    MOBILE: 'celular verificado',
    VEHICLE: 'veículo favorito',
};

export const missingText = (missing: ReviewMissing[]): string => missing.map(m => MISSING_LABEL[m]).join(', ');

/** "08:00:00" vira "08"; "07:30:00" vira "07:30". */
const shortTime = (time: string) => time.slice(0, 5).replace(/:00$/, '');

/** Regime e expediente do cartão: "Seg–Sex 08–18". */
export const shiftText = ({ workRegime, shiftStart, shiftEnd }: Pick<ReviewPerson, 'workRegime' | 'shiftStart' | 'shiftEnd'>): string => {
    const regime = workRegime === '12X36' ? '12x36' : workRegime === 'SEG_SEX' ? 'Seg–Sex' : 'Regime: definir';
    return shiftStart && shiftEnd ? `${regime} ${shortTime(shiftStart)}–${shortTime(shiftEnd)}` : regime;
};

/** Por que a pessoa não foi confirmada. Sem pendência = outra tela mudou a situação dela. */
export const leftOutText = (missing: ReviewMissing[]): string =>
    missing.length ? `falta ${missingText(missing)}` : 'a situação mudou, confira no quadro';

const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Busca pelo nome, sem acento nem maiúscula. */
export const matchesName = (person: ReviewPerson, search: string): boolean => plain(person.name).includes(plain(search.trim()));

const byLeaderThenName = (a: ReviewPerson, b: ReviewPerson) =>
    Number(b.isTeamLeader) - Number(a.isTeamLeader) || a.name.localeCompare(b.name, 'pt-BR');

export const buildReviewColumns = (board: ReviewBoard, filter: ReviewFilter, search: string): ReviewColumn[] => {
    const found = board.people.filter(p => matchesName(p, search)).sort(byLeaderThenName);
    const active = found.filter(p => p.statusId === 2
        && (filter === 'all' || (!p.isAdmin && p.isConfirmed === (filter === 'confirmed'))));
    const hasPeople = new Set(board.people.filter(p => p.statusId === 2).map(p => p.teamId));
    const known = new Set(board.teams.map(t => t.id));

    const columns: ReviewColumn[] = [...board.teams]
        .filter(t => t.isAvailable || hasPeople.has(t.id))
        .sort((a, b) => a.code.localeCompare(b.code, 'pt-BR', { numeric: true }))
        .map(team => ({ id: team.id, kind: 'team', team, people: active.filter(p => p.teamId === team.id), acceptsDrop: team.isAvailable }));

    const noTeam = active.filter(p => !p.teamId || !known.has(p.teamId));
    if (noTeam.length) columns.unshift({ id: 'no-team', kind: 'no-team', people: noTeam, acceptsDrop: false });

    const analysis = found.filter(p => p.statusId === 1);
    if (analysis.length) columns.push({ id: 'analysis', kind: 'analysis', people: analysis, acceptsDrop: false });
    columns.push({ id: 'inactive', kind: 'inactive', people: found.filter(p => p.statusId === 3), acceptsDrop: true });
    return columns;
};

/** Administradores não precisam de confirmação e ficam fora da conta. */
export const reviewProgress = (people: ReviewPerson[]): { confirmed: number; total: number } => {
    const counted = people.filter(p => p.statusId === 2 && !p.isAdmin);
    return { confirmed: counted.filter(p => p.isConfirmed).length, total: counted.length };
};

/** Muda a coluna enquanto o banco grava; sem versão, a pessoa não aceita outra mudança. */
export const applyMove = (board: ReviewBoard, userId: string, teamId: string): ReviewBoard => ({
    ...board,
    people: board.people.map(p => p.id === userId ? { ...p, teamId, homeTeamId: null, homeTeamName: null, version: '' } : p),
});

/** Tirar a pessoa da equipe atual deixa a equipe sem líder? */
export const leavesTeamWithoutLeader = (board: ReviewBoard, person: ReviewPerson): boolean =>
    person.statusId === 2 && person.isTeamLeader && !!person.teamId
    && !board.people.some(p => p.id !== person.id && p.statusId === 2 && p.isTeamLeader && p.teamId === person.teamId);

/** Quem "Confirmar equipe" envia: todos os pendentes da equipe, mesmo escondidos pela busca. */
export const pendingOfTeam = (board: ReviewBoard, teamId: string): ReviewPerson[] =>
    board.people.filter(p => p.statusId === 2 && !p.isAdmin && !p.isConfirmed && p.teamId === teamId);

/** O que acontece ao soltar a pessoa na coluna. */
export const resolveDrop = (person: ReviewPerson, target: ReviewColumn): ReviewDrop => {
    if (target.kind === 'inactive') {
        if (person.statusId === 3) return 'none';
        return person.isSelf || person.inVisit ? 'blocked' : 'inactivate';
    }
    if (target.kind !== 'team') return 'blocked';
    if (person.statusId === 2 && person.teamId === target.id) return 'none';
    if (!target.acceptsDrop || person.inVisit) return 'blocked';
    return person.statusId === 2 ? 'move' : 'activate';
};
