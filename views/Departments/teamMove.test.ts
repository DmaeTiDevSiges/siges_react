import { planTeamMove } from './teamMove';
import { Department, Team } from '../../types';

const departments = [
    { id: 'd1', companyId: 'c1' },
    { id: 'd2', companyId: 'c1' },
    { id: 'd3', companyId: 'c2' }
] as Department[];

const teams = [
    { id: '1', departmentId: 'd1', sortOrder: 0 },
    { id: '2', departmentId: 'd1', parentId: '1', sortOrder: 0 },
    { id: '3', departmentId: 'd1', parentId: '2', sortOrder: 0 },
    { id: '4', departmentId: 'd2', sortOrder: 5 }
] as Team[];

const plan = (id: string, target: { departmentId: string; parentId?: string }) =>
    planTeamMove(teams, departments, id, target);

describe('planTeamMove', () => {
    it('move a equipe para a raiz de outro departamento levando as subequipes', () => {
        expect(plan('1', { departmentId: 'd2' })).toEqual([
            { id: '1', changes: { departmentId: 'd2', parentId: null, sortOrder: 6 } },
            { id: '2', changes: { departmentId: 'd2' } },
            { id: '3', changes: { departmentId: 'd2' } }
        ]);
    });

    it('move a equipe para dentro de uma equipe de outro departamento', () => {
        expect(plan('3', { departmentId: 'd2', parentId: '4' })).toEqual([
            { id: '3', changes: { departmentId: 'd2', parentId: '4', sortOrder: 0 } }
        ]);
    });

    it('torna principal uma subequipe do mesmo departamento', () => {
        expect(plan('2', { departmentId: 'd1' })).toEqual([
            { id: '2', changes: { departmentId: 'd1', parentId: null, sortOrder: 1 } }
        ]);
    });

    it('ignora movimento sem mudança', () => {
        expect(plan('1', { departmentId: 'd1' })).toEqual([]);
        expect(plan('2', { departmentId: 'd1', parentId: '1' })).toEqual([]);
    });

    it('recusa mover para si mesma ou para uma descendente', () => {
        expect(plan('1', { departmentId: 'd1', parentId: '1' })).toEqual([]);
        expect(plan('1', { departmentId: 'd1', parentId: '3' })).toEqual([]);
    });

    it('recusa departamento de outra empresa', () => {
        expect(plan('1', { departmentId: 'd3' })).toEqual([]);
    });
});
