import { moveTeamMember } from './dailyScheduleMembers';

const column = (teamId: string, leaderId: string, members: Array<[string, string]>) => ({
    id: `${teamId}:${leaderId}`, teamId, code: teamId, name: teamId, leaderId, leaderName: leaderId,
    members: members.map(([id, name]) => ({ id, name })),
});

describe('moveTeamMember', () => {
    const teams = [column('1', 'a', [['9', 'Pedro']]), column('2', 'b', [['8', 'Ana'], ['7', 'Zeca']]), column('2', 'c', [])];

    it('tira da equipe de origem e inclui em todas as colunas do destino, por nome', () => {
        const next = moveTeamMember(teams, '9', '2');
        expect(next[0].members).toEqual([]);
        expect(next[1].members?.map(m => m.name)).toEqual(['Ana', 'Pedro', 'Zeca']);
        expect(next[2].members?.map(m => m.name)).toEqual(['Pedro']);
    });

    it('membro desconhecido não muda nada', () => {
        expect(moveTeamMember(teams, '999', '2')).toBe(teams);
    });
});
