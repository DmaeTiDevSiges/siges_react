import { dataService } from '../dataService';
import type { JobDirectory } from '../../types';

export const EMPTY_JOB_DIRECTORY: JobDirectory = { jobs: [], userJobs: {} };

/**
 * Cargos + cargo atual de cada usuário. Nunca rejeita: sem os cargos (offline sem cópia,
 * migration não aplicada) as telas e os PDFs saem sem o código.
 */
export const loadJobDirectory = async (): Promise<JobDirectory> => {
    try {
        const [jobs, userJobs] = await Promise.all([dataService.getCompanyJobs(), dataService.getUserCompanyJobs()]);
        return { jobs: jobs || [], userJobs: userJobs || {} };
    } catch (error) {
        console.warn('Cargos indisponíveis:', error);
        return EMPTY_JOB_DIRECTORY;
    }
};
