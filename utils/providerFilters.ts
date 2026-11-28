import type { OrderFilters } from '../types';

/**
 * Prestador de serviço: EQ.RESPONSAVEL existe só na aba Visitas. A escolha fica
 * gravada, mas a aba de OS — onde o filtro não aparece — não pode aplicá-la.
 */
export const withoutVisitTeamFilter = (filters: OrderFilters): OrderFilters => ({
    ...filters,
    responsibleTeamId: [],
});
