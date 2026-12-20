import type { Contract } from '../types';

/** Opção das listas de filtro; com `avatar`, a logo da empresa aparece no cabeçalho do grupo. */
export interface FilterOption {
    value: string;
    label: string;
    avatar?: { src?: string; name: string };
    /** Cabeçalho sob o qual a opção aparece; opções do mesmo grupo devem vir em sequência. */
    group?: string;
}

type ContractLike = Pick<Contract, 'description' | 'code' | 'logoUrl' | 'providerCompanyName'> & { id: string | number };

const NO_COMPANY = 'Sem empresa';

/** Contrato → opção de filtro, com a logo da empresa contratada (sem logo = iniciais da empresa). */
export const contractFilterOption = (contract: ContractLike): FilterOption => {
    const label = contract.description || contract.code || 'S/N';
    const company = contract.providerCompanyName && contract.providerCompanyName !== 'N/A' ? contract.providerCompanyName.trim() : '';
    // O serviço devolve uma imagem genérica de via.placeholder.com para empresa sem logo.
    const src = contract.logoUrl && !contract.logoUrl.includes('via.placeholder.com') ? contract.logoUrl : undefined;
    return {
        value: String(contract.id),
        label,
        avatar: { src, name: company || label },
        group: company || NO_COMPANY,
    };
};

const compare = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true });

/** Contratos agrupados por empresa, em ordem alfabética (empresa e depois contrato); sem empresa por último. */
export const contractFilterOptions = (contracts: ContractLike[]): FilterOption[] =>
    contracts.map(contractFilterOption).sort((a, b) => {
        const groupA = a.group ?? NO_COMPANY;
        const groupB = b.group ?? NO_COMPANY;
        return Number(groupA === NO_COMPANY) - Number(groupB === NO_COMPANY)
            || compare(groupA, groupB)
            || compare(a.label, b.label);
    });
