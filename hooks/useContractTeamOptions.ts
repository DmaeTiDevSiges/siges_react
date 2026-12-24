import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import type { TreeFilterOption } from '../components/ui/TreeFilterModal';
import { buildContractTeamOptions, contractTeamScope } from '../utils/contractTeamOptions';

export interface ContractTeamOptions {
    options: TreeFilterOption[];
    /** Buscando as equipes dos contratos que acabaram de mudar. */
    loading: boolean;
    /** `options` vêm dos contratos (agrupadas); falso = lista plana de `fallback`. */
    grouped: boolean;
}

/**
 * Opções do filtro de equipes agrupadas pelas empresas prestadoras dos contratos
 * selecionados; nenhum selecionado = todos os contratos da lista. Equipe da
 * contratante (ex.: empresa do usuário) só aparece se ela for a prestadora.
 * Só usa `fallback` se os contratos não informam a prestadora ou a busca falha.
 */
export function useContractTeamOptions(
    contracts: { id: string | number }[] | undefined,
    selectedContractIds: unknown,
    fallback: TreeFilterOption[]
): ContractTeamOptions {
    const selectedKey = (Array.isArray(selectedContractIds)
        ? selectedContractIds
        : selectedContractIds != null && selectedContractIds !== '' ? [selectedContractIds] : []
    ).map(String).sort().join(',');

    const scope = useMemo(() => {
        const list = contracts || [];
        const ids = selectedKey ? selectedKey.split(',') : list.map(c => String(c.id));
        return contractTeamScope(list, ids);
    }, [contracts, selectedKey]);
    const departmentIds = useMemo(() => [...scope.departmentIds].sort(), [scope]);
    const companyIds = useMemo(() => [...scope.companyIdsWithoutDepartment].sort(), [scope]);
    const hasScope = scope.companies.length > 0;

    const { data: teams, isError } = useQuery({
        queryKey: ['teams', 'by-contract-providers', departmentIds, companyIds],
        queryFn: async () => (await Promise.all([
            ...departmentIds.map(id => dataService.getTeams(undefined, id)),
            ...companyIds.map(id => dataService.getTeams(id))
        ])).flat(),
        enabled: hasScope,
        staleTime: 5 * 60 * 1000
    });

    return useMemo(() => {
        if (!hasScope || isError) return { options: fallback, loading: false, grouped: false };
        if (!teams) return { options: [], loading: true, grouped: false };
        return { options: buildContractTeamOptions(scope, teams), loading: false, grouped: true };
    }, [hasScope, teams, isError, scope, fallback]);
}
