import type { CompanyJob, JobDirectory } from '../types';

/** Regras de qual cargo mostrar (docs/superpowers/specs/2026-11-28-cargos-empresa-design.md). */

/** Tamanho máximo da descrição (o mesmo do CHECK da migration 20261208). */
export const JOB_DESCRIPTION_MAX = 80;

export const jobById = (dir: JobDirectory, jobId?: string | null): CompanyJob | undefined =>
    jobId ? dir.jobs.find(job => job.id === String(jobId)) : undefined;

/** Cargo ATUAL do usuário. */
export const jobOfUser = (dir: JobDirectory, userId?: string | number | null): CompanyJob | undefined =>
    userId === undefined || userId === null ? undefined : jobById(dir, dir.userJobs[String(userId)]);

/**
 * Membro da equipe de uma visita: vale o cargo registrado na época (sem registro, fica
 * em branco — inclusive em cópias do aparelho anteriores aos cargos). Só o membro
 * incluído sem internet e ainda não enviado (id "tmp:…") mostra o atual.
 */
export const jobOfMember = (
    dir: JobDirectory,
    member: { id?: string | number; userId: string | number; companyJobId?: string | null },
): CompanyJob | undefined =>
    member.companyJobId === undefined && String(member.id ?? '').startsWith('tmp:')
        ? jobOfUser(dir, member.userId)
        : jobById(dir, member.companyJobId);

export const nameWithCode = (name: string, code?: string): string => (code ? `${name} (${code})` : name);

/** O cargo só é enviado quando um admin mexeu no campo: salvar o perfil não pode apagá-lo. */
export const jobIdToSave = (selection: string | undefined, isAdmin: boolean): string | undefined =>
    isAdmin ? selection : undefined;

/** Código do cargo atual de cada líder (teamLeaderId → código), para as listas de OS/SS. */
export const leaderJobCodes = (orders: { teamLeaderId?: string }[], dir: JobDirectory): Record<string, string> => {
    const result: Record<string, string> = {};
    for (const { teamLeaderId } of orders) {
        const code = jobOfUser(dir, teamLeaderId)?.code;
        if (teamLeaderId && code) result[teamLeaderId] = code;
    }
    return result;
};
