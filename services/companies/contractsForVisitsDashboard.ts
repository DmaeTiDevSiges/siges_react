import type { Contract } from '../../types';

interface ContractLoaders {
    all: () => Promise<Contract[]>;
    managed: (userId: string) => Promise<Contract[]>;
}

/**
 * Contratos selecionáveis no dashboard de visitas: admin super vê todos; os demais, só
 * os que gerenciam ou visualizam. Ordem alfabética por descrição.
 */
export const loadContractsForVisitsDashboard = async (
    userId: string,
    isAdminSuper: boolean,
    loaders: ContractLoaders,
): Promise<Contract[]> => {
    const contracts = isAdminSuper ? await loaders.all() : await loaders.managed(userId);
    return [...contracts].sort((a, b) => (a.description || '').localeCompare(b.description || '', 'pt-BR', { sensitivity: 'base' }));
};
