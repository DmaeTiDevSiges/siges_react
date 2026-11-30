import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../services/dataService';
import {
    toAvailabilityByTeam, type AvailabilityByTeam, type ShiftType, type TeamDayAvailabilityRow,
} from '../services/orders/dailyScheduleAvailability';

const EMPTY: AvailabilityByTeam = {};

const withShift = (row: TeamDayAvailabilityRow, shift: ShiftType, active: boolean): TeamDayAvailabilityRow => ({
    ...row,
    shifts: (['TN', 'TE'] as const).filter(s => (s === shift ? active : row.shifts.includes(s))),
    monthFilled: row.monthFilled || active,
});

/**
 * Disponibilidade das equipes no dia. Separada da carga do quadro: com erro (sem rede,
 * sem permissão, sem a migration) devolve vazio, para não mostrar selo desatualizado.
 */
export const useDailyScheduleAvailability = (departmentId: string | undefined, date: string) => {
    const queryClient = useQueryClient();
    const queryKey = useMemo(() => ['daily-schedule-availability', departmentId, date], [departmentId, date]);
    const { data, isError, refetch } = useQuery({
        queryKey,
        queryFn: () => dataService.getDailyScheduleAvailability(departmentId as string, date),
        enabled: !!departmentId,
        retry: false,
    });
    const availability = useMemo(() => (data && !isError ? toAvailabilityByTeam(data) : EMPTY), [data, isError]);

    /** Turnos gravando agora: um segundo clique no mesmo botão é ignorado. */
    const saving = useRef(new Set<string>());
    const [savingCount, setSavingCount] = useState(0);

    /** Liga/desliga um turno da equipe no dia (grava no calendário de turnos). */
    const toggleShift = useCallback(async (teamId: string, shift: ShiftType, active: boolean): Promise<boolean> => {
        const id = `${teamId}:${date}:${shift}`;
        if (saving.current.has(id)) return false;
        saving.current.add(id);
        setSavingCount(saving.current.size);
        const apply = (value: boolean) => queryClient.setQueryData<TeamDayAvailabilityRow[]>(queryKey,
            rows => rows?.map(row => (row.teamId === teamId ? withShift(row, shift, value) : row)));
        try {
            // Uma recarga em andamento sobrescreveria a mudança otimista.
            await queryClient.cancelQueries({ queryKey });
            apply(active);
            await dataService.setDailyScheduleShift(teamId, date, shift, active);
            return true;
        } catch (err: any) {
            apply(!active);
            toast.error(`Turno não alterado: ${err?.message || 'Erro inesperado'}`);
            return false;
        } finally {
            saving.current.delete(id);
            setSavingCount(saving.current.size);
            void queryClient.invalidateQueries({ queryKey });
        }
    }, [date, queryClient, queryKey]);

    return {
        availability,
        toggleShift,
        isSavingShift: savingCount > 0,
        refetch: useCallback(() => { if (departmentId) void refetch(); }, [departmentId, refetch]),
    };
};
