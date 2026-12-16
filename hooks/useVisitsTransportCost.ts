import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import { withTransportCost } from '../utils/vehicleCostPerKm';

/**
 * Visitas com transporte e total pelo R$ Custo/Km do mês, na mesma ordem — SÓ para exibir no cartão.
 * Ao abrir a visita, passe a original: a aprovação financeira grava os valores que recebe.
 * Enquanto carrega ou em falha (ex.: offline), devolve os valores gravados.
 */
export const useVisitsTransportCost = <T extends { id: string | number; vehiclesValue?: number; totalValue?: number }>(
    visits: T[]
): T[] => {
    // O valor gravado entra na chave: se o transporte mudar, o custo é buscado de novo
    const key = visits.map(v => `${v.id}:${v.vehiclesValue ?? ''}:${v.totalValue ?? ''}`).sort().join(',');
    const { data: costs } = useQuery({
        queryKey: ['visits-transport-cost', key],
        queryFn: () => dataService.getVisitsTransportCosts(visits.map(v => String(v.id))),
        enabled: visits.length > 0,
        placeholderData: keepPreviousData,
    });
    return useMemo(
        () => (costs ? visits.map(v => (v.totalValue == null ? v : withTransportCost(v, costs[String(v.id)]))) : visits),
        [visits, costs]
    );
};
