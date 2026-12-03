/**
 * Leitura de dado vivo com prazo: com cópia no aparelho, a tela não espera mais
 * que READ_DEADLINE_MS. A resposta atrasada só atualiza o aparelho — e é
 * descartada se houve gravação desde o início ou há envio pendente do registro.
 */
import { READ_DEADLINE_MS, withDeadline } from './deadline';
import { cachedRead, readCached, type ReadCacheDeps } from './readCache';

// Regra 3 (entrega 3) e regra 5 do desenho: seguem como hoje.
const KEEP_AS_TODAY = new Set([
    'getActivitiesByOrderType', 'getMaintenancePlans', 'getMaintenancePlanSections',
    'getMaintenancePlanSectionActivities', 'getAssetStatuses', 'getAssetPriorities',
    'getContractServices', 'getContractAdFactors', 'getUsers', 'getCompanyJobs', 'getUserCompanyJobs',
    'getSuspendedReasons', 'getOrderCauseReasons', 'getCauseReasons',
    'getTeams', 'getTeamsByCompany', 'getTeamsByDepartment',
    'getUserPermissions', 'getContractManagers', 'isUserContractManager',
    'getContractEvaluationRequirements', 'getVisitEvaluations', 'getOrderVisitApprovalJobs',
]);

export const usesDeadline = (method: string): boolean => !KEEP_AS_TODAY.has(method);

let writes = 0;

export const markDeviceWrite = (): void => {
    writes++;
};

let staleBefore = 0;

/**
 * Gravação feita no servidor sem atualizar a cópia: o que foi guardado antes
 * dela não serve de resposta por prazo (a tela mostraria o estado anterior).
 */
export const markCopiesStale = (): void => {
    staleBefore = Date.now();
};

export const liveRead = <T>(
    deps: ReadCacheDeps,
    method: string,
    args: unknown[],
    fetcher: () => Promise<T>,
    hasPending: () => boolean,
    deadlineMs: number = READ_DEADLINE_MS,
): Promise<T> => {
    if (!deps.isOnline()) return cachedRead(deps, method, args, fetcher);
    const writesAtStart = writes;
    let late = false;
    const guarded: ReadCacheDeps = { ...deps, shouldStore: () => !late || (writes === writesAtStart && !hasPending()) };
    return withDeadline<T>(
        () => cachedRead(guarded, method, args, fetcher),
        async () => {
            const hit = await readCached<T>(deps.store, method, args);
            return hit && hit.savedAt >= staleBefore ? hit.value : undefined;
        },
        deadlineMs,
        () => { late = true; },
    );
};
