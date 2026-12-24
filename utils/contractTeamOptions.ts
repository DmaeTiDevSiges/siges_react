import type { TreeFilterOption } from '../components/ui/TreeFilterModal';

/** Prefixo dos nós de empresa no filtro de equipes; nunca vira filtro de verdade. */
export const TEAM_COMPANY_GROUP_PREFIX = 'company:';

interface ContractLike {
    id: string | number;
    providerCompanyId?: string | number;
    providerCompanyName?: string;
    providerDepartmentId?: string | number;
}

interface TeamLike {
    id: string | number;
    name?: string;
    description?: string;
    parentId?: string | number;
    departmentId?: string | number;
    companyId?: string | number;
}

export interface ContractTeamScope {
    /** Departamentos das prestadoras dos contratos selecionados, sem repetição. */
    departmentIds: string[];
    /** Prestadoras cujo contrato não informa departamento: busca as equipes da empresa toda. */
    companyIdsWithoutDepartment: string[];
    /** Empresa de cada departamento. */
    companyByDepartment: Map<string, string>;
    /** Prestadoras na ordem em que aparecem nos contratos. */
    companies: { id: string; name: string }[];
}

const str = (v: unknown) => (v === undefined || v === null || v === '' ? '' : String(v));

/** Prestadoras (e seus departamentos) dos contratos selecionados. */
export function contractTeamScope(contracts: ContractLike[], selectedContractIds: (string | number)[]): ContractTeamScope {
    const selected = new Set(selectedContractIds.map(String));
    const departmentIds: string[] = [];
    const companyByDepartment = new Map<string, string>();
    const companies = new Map<string, string>();
    const companiesWithDepartment = new Set<string>();

    contracts
        .filter(c => selected.has(String(c.id)))
        .forEach(c => {
            const companyId = str(c.providerCompanyId);
            if (!companyId) return;
            const departmentId = str(c.providerDepartmentId);
            if (departmentId) {
                companiesWithDepartment.add(companyId);
                if (!companyByDepartment.has(departmentId)) {
                    companyByDepartment.set(departmentId, companyId);
                    departmentIds.push(departmentId);
                }
            }
            const name = c.providerCompanyName;
            const known = companies.get(companyId);
            if (known === undefined || (known === 'N/A' && name && name !== 'N/A')) companies.set(companyId, name || '');
        });

    return {
        departmentIds,
        companyIdsWithoutDepartment: [...companies.keys()].filter(id => !companiesWithDepartment.has(id)),
        companyByDepartment,
        companies: [...companies].map(([id, name]) => ({ id, name: name && name !== 'N/A' ? name : `Empresa ${id}` }))
    };
}

/**
 * Árvore de equipes agrupada por empresa: cada empresa vira um nó-raiz
 * (`company:<id>`, marcado como grupo) e as equipes-raiz dela ficam embaixo,
 * mantendo a hierarquia de `parentId` entre as equipes. Equipe de empresa
 * fora do escopo é ignorada.
 */
export function buildContractTeamOptions(scope: ContractTeamScope, teams: TeamLike[]): TreeFilterOption[] {
    const scopeCompanies = new Set(scope.companies.map(c => c.id));
    const seen = new Set<string>();
    const unique = teams.filter(t => {
        const id = String(t.id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });
    const teamIds = new Set(unique.map(t => String(t.id)));
    const teamsByCompany = new Map<string, TreeFilterOption[]>();

    unique.forEach(team => {
        const companyId = str(team.companyId) || scope.companyByDepartment.get(str(team.departmentId)) || '';
        if (!companyId || !scopeCompanies.has(companyId)) return;
        const parentId = str(team.parentId);
        const list = teamsByCompany.get(companyId) || [];
        list.push({
            value: String(team.id),
            label: team.name || team.description || String(team.id),
            parentId: parentId && teamIds.has(parentId) ? parentId : `${TEAM_COMPANY_GROUP_PREFIX}${companyId}`
        });
        teamsByCompany.set(companyId, list);
    });

    const options: TreeFilterOption[] = [];
    scope.companies.forEach(company => {
        const list = teamsByCompany.get(company.id);
        if (!list || list.length === 0) return;
        options.push({ value: `${TEAM_COMPANY_GROUP_PREFIX}${company.id}`, label: company.name, isGroup: true });
        options.push(...list);
    });
    return options;
}
