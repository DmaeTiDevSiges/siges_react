import { fireEvent, render, screen } from '@testing-library/react';
import { ScheduleUnavailableModal } from './ScheduleUnavailableModal';
import { ScheduleAuthorizeModal } from './ScheduleAuthorizeModal';
import { ScheduleOrderActionsModal } from './ScheduleOrderActionsModal';

jest.mock('../../../services/dataService', () => ({ dataService: { getPlans: jest.fn().mockResolvedValue([]) } }));
jest.mock('../../../services/orders/dailyScheduleService', () => ({
    DAILY_SCHEDULE_STATUS: { EVALUATION: 2, AUTHORIZED: 3 }, ownScheduleColumnId: () => undefined,
}));
jest.mock('./ScheduleOrderCard', () => ({
    canChangeTeam: () => true, canReturnFromTeam: () => false, scheduleTeamRule: () => 'any',
}));

const team = { id: '2:b', teamId: '2', code: 'EQ-2', name: 'Equipe 2', leaderId: 'b', leaderName: 'Beto' };
const order = { id: '1', orderMask: '10.1', statusId: 3 } as any;
const noop = () => {};

describe('avisos de equipe indisponível', () => {
    it('descreve a OS e a equipe e oferece só TN e TE', () => {
        render(<ScheduleUnavailableModal target={{ orderMask: '10.1', team }} onConfirm={noop} onCancel={noop} />);
        expect(document.body).toHaveTextContent('10.1');
        expect(document.body).toHaveTextContent('EQ-2');
        expect(document.body).toHaveTextContent('sem turno lançado neste dia');
        expect(screen.queryByRole('button', { name: /Cancelar|Programar mesmo assim/i })).not.toBeInTheDocument();
    });

    it.each(['TN', 'TE'])('%s confirma informando o turno', shift => {
        const onConfirm = jest.fn();
        render(<ScheduleUnavailableModal target={{ orderMask: '10.1', team }} onConfirm={onConfirm} onCancel={noop} />);
        fireEvent.click(screen.getByRole('button', { name: shift }));
        expect(onConfirm).toHaveBeenCalledWith(shift);
    });

    it('o X desiste sem confirmar', () => {
        const onConfirm = jest.fn();
        const onCancel = jest.fn();
        render(<ScheduleUnavailableModal target={{ orderMask: '10.1', team }} onConfirm={onConfirm} onCancel={onCancel} />);
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(onCancel).toHaveBeenCalled();
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('autorização alerta só quando a equipe está indisponível', () => {
        const props = { order, team, isSaving: false, onCancel: noop, onConfirm: noop };
        const { rerender } = render(<ScheduleAuthorizeModal {...props} />);
        expect(screen.queryByText('A equipe está indisponível neste dia.')).not.toBeInTheDocument();
        rerender(<ScheduleAuthorizeModal {...props} unavailable />);
        expect(screen.getByText('A equipe está indisponível neste dia.')).toBeInTheDocument();
    });

    it('autorização de equipe indisponível exige TN ou TE', () => {
        const onConfirm = jest.fn();
        render(<ScheduleAuthorizeModal order={order} team={team} isSaving={false} unavailable onCancel={noop} onConfirm={onConfirm} />);
        expect(screen.queryByRole('button', { name: 'Autorizar' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'TN' }));
        expect(onConfirm).toHaveBeenCalledWith(undefined, 'TN');
    });

    it('autorização de equipe disponível mantém o botão Autorizar', () => {
        const onConfirm = jest.fn();
        render(<ScheduleAuthorizeModal order={order} team={team} isSaving={false} onCancel={noop} onConfirm={onConfirm} />);
        expect(screen.queryByRole('button', { name: 'TN' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Autorizar' }));
        expect(onConfirm).toHaveBeenCalledWith(undefined);
    });

    it('autorizando: TN e TE desabilitados', () => {
        render(<ScheduleAuthorizeModal order={order} team={team} isSaving unavailable onCancel={noop} onConfirm={noop} />);
        expect(screen.getByRole('button', { name: 'TN' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'TE' })).toBeDisabled();
    });

    it('menu identifica a equipe indisponível sem desabilitar', () => {
        render(
            <ScheduleOrderActionsModal
                target={{ order, container: 'priority', index: 0, total: 1 }} teams={[team]}
                unavailableTeamIds={new Set(['2'])} onClose={noop} onMoveUp={noop} onMoveDown={noop}
                onMoveToTeam={noop} onPrioritize={noop} onUnprioritize={noop} onReturnToStrip={noop}
            />,
        );
        expect(screen.getByRole('button', { name: /Equipe: EQ-2 · Indisponível/ })).toBeEnabled();
    });
});
