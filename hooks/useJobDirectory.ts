import { useContext } from 'react';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { queryClient } from '../services/core/queryClient';
import { EMPTY_JOB_DIRECTORY, loadJobDirectory } from '../services/companies/jobDirectory';
import type { JobDirectory } from '../types';

const KEEP_MS = 5 * 60 * 1000;

/**
 * Cargos e cargo atual de cada usuário. Usado em componentes pequenos (cabeçalho, listas):
 * fora de um QueryClientProvider (testes isolados) cai no cliente do app.
 */
export const useJobDirectory = (): JobDirectory => {
    const provided = useContext(QueryClientContext);
    const { data } = useQuery(
        {
            queryKey: ['company-jobs', 'directory'],
            queryFn: loadJobDirectory,
            staleTime: KEEP_MS,
            gcTime: KEEP_MS,
        },
        provided ?? queryClient,
    );
    return data ?? EMPTY_JOB_DIRECTORY;
};
