/**
 * Filtros compartilhados pelas telas de Gestão (OS's, SS's, Visitas e calendário):
 * todas leem e gravam `advancedOrdersFilters` / `appliedOrdersFilters` no localStorage.
 */

const COMPANY_SCOPE_KEY = 'osdash_cacheCompanyScope';

/** Identidade do conteúdo dos filtros: ignora campos vazios e a ordem das chaves. */
export const filtersKey = (filters: object): string =>
    JSON.stringify(
        Object.entries(filters)
            .filter(([, value]) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0))
            .sort(([a], [b]) => (a < b ? -1 : 1))
    );

export const readAppliedFilters = (): object => {
    try {
        return JSON.parse(localStorage.getItem('appliedOrdersFilters') || '{}') || {};
    } catch {
        return {};
    }
};

/**
 * Descarta listas e filtros guardados por outra empresa; `true` = é preciso recarregar.
 * Sem marca (primeira entrada após o login, que limpa tudo) as listas são descartadas, mas os
 * filtros ficam: foram escolhidos nesta sessão, em outra tela.
 */
export const dropOtherCompanyCache = (scope: string): boolean => {
    const saved = localStorage.getItem(COMPANY_SCOPE_KEY);
    if (saved === scope) return false;
    [
        'cachedRecentRequests_v4', 'cachedCurrentPage_v2', 'cachedHasMore_v2', 'cachedTotalOrders_v2',
        'osdash_cachedCompletedOS_v2', 'osdash_cachedCompletedOSCounts',
        'osdash_cachedUnscheduledSS_v2', 'osdash_cachedOpenOS_v2', 'osdash_cachedStats',
        'osdash_cachedOsAssetTagId',
        ...(saved === null ? [] : ['advancedOrdersFilters', 'appliedOrdersFilters', 'hasAppliedOrdersFilters']),
    ].forEach(key => localStorage.removeItem(key));
    return true;
};

export const markCompanyScope = (scope: string): void => {
    try { localStorage.setItem(COMPANY_SCOPE_KEY, scope); } catch { /* sem storage */ }
};
