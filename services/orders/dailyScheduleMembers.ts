import type { DailyScheduleTeam } from './dailyScheduleService';

/** Quadro local após o empréstimo de um membro (cada líder da equipe de destino passa a listá-lo). */
export const moveTeamMember = (teams: DailyScheduleTeam[], userId: string, toTeamId: string): DailyScheduleTeam[] => {
    const member = teams.flatMap(t => t.members || []).find(m => m.id === userId);
    if (!member) return teams;
    return teams.map(team => {
        const others = (team.members || []).filter(m => m.id !== userId);
        return {
            ...team,
            members: team.teamId === toTeamId
                ? [...others, member].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
                : others,
        };
    });
};
