import { Department, Team } from '../../types';

export interface TeamMoveTarget {
    departmentId: string;
    /** Ausente = equipe principal do departamento. */
    parentId?: string;
}

export interface TeamMoveUpdate {
    id: string;
    changes: { departmentId: string; parentId?: string | null; sortOrder?: number };
}

/**
 * Calcula as alterações para mover uma equipe (e suas subequipes, quando muda de departamento).
 * A primeira alteração é sempre a da equipe arrastada. Lista vazia = movimento inválido ou sem efeito.
 */
export const planTeamMove = (
    teams: Team[],
    departments: Department[],
    teamId: string,
    target: TeamMoveTarget
): TeamMoveUpdate[] => {
    const team = teams.find(t => t.id === teamId);
    if (!team) return [];

    const sameDepartment = team.departmentId === target.departmentId;
    if (sameDepartment && (team.parentId || undefined) === target.parentId) return [];

    if (!sameDepartment) {
        const source = departments.find(d => d.id === team.departmentId);
        const destination = departments.find(d => d.id === target.departmentId);
        if (!destination || source?.companyId !== destination.companyId) return [];
    }

    const descendants: Team[] = [];
    const visited = new Set<string>([teamId]);
    const queue = [teamId];
    while (queue.length > 0) {
        const parentId = queue.shift();
        teams.forEach(t => {
            if (t.parentId !== parentId || visited.has(t.id)) return;
            visited.add(t.id);
            descendants.push(t);
            queue.push(t.id);
        });
    }

    if (target.parentId) {
        if (visited.has(target.parentId)) return [];
        const parent = teams.find(t => t.id === target.parentId);
        if (!parent || parent.departmentId !== target.departmentId) return [];
    }

    const sortOrder = teams
        .filter(t =>
            t.id !== teamId &&
            t.departmentId === target.departmentId &&
            (t.parentId || undefined) === target.parentId
        )
        .reduce((max, t) => Math.max(max, t.sortOrder ?? -1), -1) + 1;

    return [
        {
            id: teamId,
            changes: { departmentId: target.departmentId, parentId: target.parentId ?? null, sortOrder }
        },
        ...(sameDepartment
            ? []
            : descendants.map(t => ({ id: t.id, changes: { departmentId: target.departmentId } })))
    ];
};
