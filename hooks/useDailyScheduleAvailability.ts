import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import { toAvailabilityByTeam, type AvailabilityByTeam } from '../services/orders/dailyScheduleAvailability';

const EMPTY: AvailabilityByTeam = {};

/**
 * Disponibilidade das equipes no dia. Separada da carga do quadro: com erro (sem rede,
 * sem permissão, sem a migration) devolve vazio, para não mostrar selo desatualizado.
 */
export const useDailyScheduleAvailability = (departmentId: string | undefined, date: string) => {
    const { data, isError, refetch } = useQuery({
        queryKey: ['daily-schedule-availability', departmentId, date],
        queryFn: () => dataService.getDailyScheduleAvailability(departmentId as string, date),
        enabled: !!departmentId,
        retry: false,
    });
    const availability = useMemo(() => (data && !isError ? toAvailabilityByTeam(data) : EMPTY), [data, isError]);
    return { availability, refetch: useCallback(() => { if (departmentId) void refetch(); }, [departmentId, refetch]) };
};
