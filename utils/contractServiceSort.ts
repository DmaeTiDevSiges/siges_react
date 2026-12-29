import type { ContractService } from '../types';

/** Ordena pelo código, comparando os números por valor: 1.1.2 antes de 1.1.10. Sem código, no fim. */
export const sortContractServicesByCode = (services: ContractService[]): ContractService[] =>
    [...services].sort((a, b) => {
        if (!a.serviceCode || !b.serviceCode) return Number(!a.serviceCode) - Number(!b.serviceCode);
        return a.serviceCode.localeCompare(b.serviceCode, 'pt-BR', { numeric: true });
    });
