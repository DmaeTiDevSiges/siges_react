import type { ReviewBoard, ReviewPerson } from '../services/users/usersReviewService';
import { applyMove, buildReviewColumns, missingText, leftOutText, resolveDrop, reviewProgress, shiftText } from './usersReview';

const person = (id: string, over: Partial<ReviewPerson> = {}): ReviewPerson => ({
    id, uuid: `u${id}`, name: `Pessoa ${id}`, avatarUrl: undefined, statusId: 2, isTeamLeader: false, isAdmin: false,
    isSelf: false, inVisit: false, teamId: '1', homeTeamId: null, homeTeamName: null, vehicleId: null, vehicleLabel: null,
    vehicleSharedWith: [], hasNoVehicle: false, hasNoMobile: false, mobile: '51999998888', workRegime: 'SEG_SEX', shiftReferenceDate: null,
    shiftStart: '08:00:00', shiftEnd: '18:00:00', missing: [], isConfirmed: false, confirmedAt: null, confirmedByName: null, version: `v${id}`, ...over,
});
const team = (id: string, code: string, isAvailable = true) => ({ id, code, name: `Equipe ${code}`, isAvailable });
const board = (people: ReviewPerson[], teams = [team('2', 'B'), team('1', 'A')]): ReviewBoard => ({ teams, people });
const ids = (b: ReviewBoard, filter: 'pending' | 'confirmed' | 'all' = 'all', search = '') =>
    buildReviewColumns(b, filter, search).map(c => [c.id, c.people.map(p => p.id)]);

describe('buildReviewColumns', () => {
    it('equipes por código, líder no topo, Inativos por último', () => {
        const people = [person('1', { name: 'Zeca' }), person('2', { name: 'Ana' }), person('3', { name: 'Rui', isTeamLeader: true }), person('4', { statusId: 3 })];
        expect(ids(board(people))).toEqual([['1', ['3', '2', '1']], ['2', []], ['inactive', ['4']]]);
    });
    it('"Em análise" só aparece com alguém, antes de Inativos', () => {
        expect(ids(board([person('1', { statusId: 1 })])).map(c => c[0])).toEqual(['1', '2', 'analysis', 'inactive']);
        expect(ids(board([])).map(c => c[0])).toEqual(['1', '2', 'inactive']);
    });
    it('equipe indisponível só aparece com gente e não recebe ninguém', () => {
        const off = [team('1', 'A'), team('8', 'X', false), team('9', 'Y', false)];
        const columns = buildReviewColumns(board([person('1', { teamId: '8' })], off), 'all', '');
        expect(columns.map(c => [c.id, c.acceptsDrop])).toEqual([['1', true], ['8', false], ['inactive', true]]);
    });
    it('ativo sem equipe conhecida não some do quadro', () => {
        const columns = buildReviewColumns(board([person('1', { teamId: null })]), 'pending', '');
        expect(columns.find(c => c.kind === 'no-team')).toMatchObject({ acceptsDrop: false, people: [{ id: '1' }] });
    });
    it('o filtro vale para as equipes; administrador só em Todos', () => {
        const people = [person('1', { isConfirmed: true }), person('2'), person('3', { statusId: 3 }), person('4', { isAdmin: true })];
        expect(ids(board(people), 'pending')).toEqual([['1', ['2']], ['2', []], ['inactive', ['3']]]);
        expect(ids(board(people), 'confirmed')).toEqual([['1', ['1']], ['2', []], ['inactive', ['3']]]);
        expect(ids(board(people), 'all')[0]).toEqual(['1', ['1', '2', '4']]);
    });
    it('a busca ignora acento e maiúsculas e mantém as colunas', () => {
        const people = [person('1', { name: 'José' }), person('2', { name: 'Ana' })];
        expect(ids(board(people), 'all', 'JOSE')).toEqual([['1', ['1']], ['2', []], ['inactive', []]]);
    });
});

it('reviewProgress conta só ativos que não são administradores', () => {
    expect(reviewProgress([person('1', { isConfirmed: true }), person('2'), person('3', { isAdmin: true }), person('4', { statusId: 3 }), person('5', { statusId: 1 })]))
        .toEqual({ confirmed: 1, total: 2 });
});

it('applyMove troca a equipe, zera o empréstimo e não altera o original', () => {
    const before = board([person('1', { homeTeamId: '2', homeTeamName: 'Equipe B' })]);
    const after = applyMove(before, '1', '2');
    expect(after.people[0]).toMatchObject({ teamId: '2', homeTeamId: null, homeTeamName: null });
    expect(before.people[0]).toMatchObject({ teamId: '1', homeTeamId: '2' });
});

it('missingText usa nomes comuns', () => {
    expect(missingText(['TEAM', 'REGIME', 'REFERENCE', 'SHIFT', 'MOBILE', 'VEHICLE']))
        .toBe('equipe, regime de trabalho, dia de referência do 12x36, expediente, celular verificado, veículo favorito');
});

describe('resolveDrop', () => {
    const people = [person('1'), person('2', { statusId: 3 }), person('3', { statusId: 1 })];
    const columns = buildReviewColumns(board(people, [team('1', 'A'), team('2', 'B'), team('8', 'X', false)]), 'all', '');
    const target = (id: string) => columns.find(c => c.id === id)!;
    it.each([
        ['mesma equipe', person('1'), '1', 'none'],
        ['outra equipe', person('1'), '2', 'move'],
        ['ativo para Inativos', person('1'), 'inactive', 'inactivate'],
        ['em análise para Inativos', people[2], 'inactive', 'inactivate'],
        ['inativo para equipe', people[1], '1', 'activate'],
        ['em análise para equipe', people[2], '2', 'activate'],
        ['inativo para Inativos', people[1], 'inactive', 'none'],
        ['ativo para Em análise', person('1'), 'analysis', 'blocked'],
        ['em visita', person('1', { inVisit: true }), '2', 'blocked'],
        ['a si mesmo para Inativos', person('1', { isSelf: true }), 'inactive', 'blocked'],
        ['a si mesmo para outra equipe', person('1', { isSelf: true }), '2', 'move'],
    ])('%s', (_name, who, to, expected) => expect(resolveDrop(who, target(to))).toBe(expected));
    it('equipe que não recebe', () =>
        expect(resolveDrop(person('1'), { id: '8', kind: 'team', people: [], acceptsDrop: false })).toBe('blocked'));
});

describe('shiftText', () => {
    it.each([
        [{}, 'Seg–Sex 08–18'],
        [{ workRegime: '12X36' as const, shiftStart: '07:30:00', shiftEnd: '19:30:00' }, '12x36 07:30–19:30'],
        [{ shiftStart: null }, 'Seg–Sex'],
        [{ workRegime: null, shiftStart: null, shiftEnd: null }, 'Regime: definir'],
    ])('%j → %s', (over, text) => expect(shiftText(person('1', over))).toBe(text));
});

it('leftOutText diz o que falta ou que a situação mudou', () => {
    expect(leftOutText(['MOBILE'])).toBe('falta celular verificado');
    expect(leftOutText([])).toBe('a situação mudou, confira no quadro');
});
