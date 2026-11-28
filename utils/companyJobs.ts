import type { CompanyJob, JobDirectory } from '../types';

/** Regras de qual cargo mostrar (docs/superpowers/specs/2026-11-28-cargos-empresa-design.md). */

export const jobById = (dir: JobDirectory, jobId?: string | null): CompanyJob | undefined =>
    jobId ? dir.jobs.find(job => job.id === String(jobId)) : undefined;

/** Cargo ATUAL do usuário. */
export const jobOfUser = (dir: JobDirectory, userId?: string | number | null): CompanyJob | undefined =>
    userId === undefined || userId === null ? undefined : jobById(dir, dir.userJobs[String(userId)]);

/**
 * Membro da equipe de uma visita: vale o cargo registrado na época. `null` = registro
 * sem cargo (fica em branco). Sem o campo = incluído sem internet, ainda não enviado:
 * mostra o atual.
 */
export const jobOfMember = (
    dir: JobDirectory,
    member: { userId: string | number; companyJobId?: string | null },
): CompanyJob | undefined =>
    member.companyJobId === undefined ? jobOfUser(dir, member.userId) : jobById(dir, member.companyJobId);

export const nameWithCode = (name: string, code?: string): string => (code ? `${name} (${code})` : name);

/** O cargo só é enviado quando um admin mexeu no campo: salvar o perfil não pode apagá-lo. */
export const jobIdToSave = (selection: string | undefined, isAdmin: boolean): string | undefined =>
    isAdmin ? selection : undefined;
