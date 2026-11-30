import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { TeamShiftsCalendarEntry } from '../../../types';
import { dataService } from '../../../services/dataService';
import { useShiftHours } from '../../../hooks/useShiftHours';
import { TeamShiftsCalendarModal } from '../../dashboards/TeamShiftsCalendarModal';
import { DialogShell } from '../../ui/DialogShell';
import { Loading } from '../../ui/Loading';

interface ScheduleAvailabilityCalendarModalProps {
    companyId?: string;
    departmentId: string;
    /** Dia selecionado na Programação (YYYY-MM-DD). */
    date: string;
    onClose: () => void;
    onSaved: () => void;
}

/** Calendário "Disponibilidade das Equipes" do prestador, aberto pela Programação Diária. */
export const ScheduleAvailabilityCalendarModal: React.FC<ScheduleAvailabilityCalendarModalProps> = ({
    companyId, departmentId, date, onClose, onSaved,
}) => {
    const monthRef = `${date.slice(0, 7)}-01`;
    const { normalShiftHours, extraShiftHours, setHoursField } = useShiftHours();

    // Sem cache: o rascunho nasce destes dados e confirmar substitui o mês inteiro.
    const { data, error, isFetchedAfterMount } = useQuery({
        queryKey: ['daily-schedule-calendar', departmentId, monthRef],
        queryFn: async () => {
            const [year, month] = monthRef.split('-').map(Number);
            const [teams, entries, lock] = await Promise.all([
                dataService.getTeamShiftsStats(companyId, departmentId, year, month, 1),
                dataService.getTeamShiftsCalendar(monthRef, departmentId),
                dataService.getTeamShiftsMonthLock(monthRef, departmentId),
            ]);
            return { teams, entries, lock };
        },
        gcTime: 0,
        refetchOnMount: 'always',
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
    });

    useEffect(() => {
        if (!error) return;
        toast.error(error.message || 'Erro ao carregar o calendário de turnos');
        onClose();
        // onClose muda a cada renderização da tela; o aviso é um por erro.
    }, [error]);

    if (error) return null;
    if (!data || !isFetchedAfterMount) {
        return createPortal(
            <DialogShell
                label="Carregando a disponibilidade das equipes"
                onClose={onClose}
                onMouseDown={onClose}
                className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60"
            >
                <Loading size="md" />
            </DialogShell>,
            document.body
        );
    }

    const handleSave = async (entries: TeamShiftsCalendarEntry[]) => {
        await dataService.saveTeamShiftsCalendar(monthRef, departmentId, entries);
        toast.success('Contagem diária salva e totais mensais atualizados.');
        onSaved();
        onClose();
    };

    return (
        <TeamShiftsCalendarModal
            monthRef={monthRef}
            highlightDate={date}
            teams={data.teams}
            entries={data.entries}
            normalShiftHours={normalShiftHours}
            extraShiftHours={extraShiftHours}
            isMonthLocked={!!data.lock}
            canSaveCalendar
            canCloseMonth={false}
            onClose={onClose}
            onRequestCloseMonth={() => {}}
            onHoursChange={setHoursField}
            onCopyCompetence={referenceMonth => dataService.getTeamShiftsCalendar(referenceMonth, departmentId)}
            onSave={handleSave}
        />
    );
};
