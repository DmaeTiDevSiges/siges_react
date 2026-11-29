import { fireEvent, render, screen, within } from '@testing-library/react';
import { ScheduleTeamColumn } from './ScheduleTeamColumn';

jest.mock('../../../hooks/useJobDirectory', () => ({
    useJobDirectory: () => ({
        jobs: [
            { id: '10', companyId: '1', code: 'ENC', description: 'Encarregado', isAvailable: true },
            { id: '20', companyId: '1', code: 'ELT', description: 'Eletricista', isAvailable: true },
        ],
        userJobs: { '1': '10', '2': '20' },
    }),
}));
// O cartão da OS puxa serviços que não interessam aqui.
jest.mock('./ScheduleOrderCard', () => ({ SortableTeamOrderCard: () => null }));

const team = {
    id: '5:1', teamId: '5', code: 'EQ-01', name: 'Equipe 1', leaderId: '1', leaderName: 'Claudio',
    members: [{ id: '2', name: 'Pedro' }, { id: '3', name: 'Ana' }],
};

const renderColumn = (value: React.ComponentProps<typeof ScheduleTeamColumn>['team']) =>
    render(<ScheduleTeamColumn team={value} orders={[]} readOnly onOpenActions={jest.fn()} onOpenOrder={jest.fn()} />);

describe('ScheduleTeamColumn — equipe', () => {
    it('mostra o cargo do líder', () => {
        renderColumn(team);
        expect(screen.getByText('ENC')).toBeInTheDocument();
    });

    it('lista os demais membros com apelido e código do cargo', () => {
        renderColumn(team);
        const items = within(screen.getByRole('list', { name: 'Membros da equipe' })).getAllByRole('listitem');
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveTextContent('Pedro');
        expect(items[0]).toHaveTextContent('ELT');
        expect(items[1]).toHaveTextContent('Ana');
    });

    it('sem outros membros não cria a lista', () => {
        renderColumn({ ...team, members: [] });
        expect(screen.queryByRole('list', { name: 'Membros da equipe' })).not.toBeInTheDocument();
    });

    it('permite arrastar membros, menos co-líderes', () => {
        render(
            <ScheduleTeamColumn
                team={{ ...team, members: [{ id: '2', name: 'Pedro' }, { id: '3', name: 'Ana', isLeader: true }] }}
                orders={[]} readOnly canMoveMembers onOpenActions={jest.fn()} onOpenOrder={jest.fn()}
            />,
        );
        expect(screen.getByRole('button', { name: /Pedro/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Ana/ })).not.toBeInTheDocument();
    });

    it('clicar no membro pede a escolha da nova equipe', () => {
        const onSelectMember = jest.fn();
        render(
            <ScheduleTeamColumn
                team={team} orders={[]} readOnly canMoveMembers onSelectMember={onSelectMember}
                onOpenActions={jest.fn()} onOpenOrder={jest.fn()}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: /Pedro/ }));
        expect(onSelectMember).toHaveBeenCalledWith(team.members[0], '5');
    });

    it('sem permissão de mover, os membros não são arrastáveis', () => {
        renderColumn(team);
        expect(screen.queryByRole('button', { name: /Pedro/ })).not.toBeInTheDocument();
    });

    const renderAvailability = (availability: React.ComponentProps<typeof ScheduleTeamColumn>['availability']) =>
        render(<ScheduleTeamColumn team={team} availability={availability} orders={[]} readOnly onOpenActions={jest.fn()} onOpenOrder={jest.fn()} />);

    it('mostra o selo dos turnos', () => {
        renderAvailability({ status: 'available', shifts: ['TN', 'TE'] });
        expect(screen.getByText('TN')).toBeInTheDocument();
        expect(screen.getByText('TE')).toBeInTheDocument();
    });

    it('indisponível: selo e card esmaecido', () => {
        renderAvailability({ status: 'unavailable' });
        expect(screen.getByText('Indisponível')).toBeInTheDocument();
        expect(screen.getByRole('region', { name: /equipe EQ-01/ })).toHaveClass('opacity-60');
    });

    it('sem informação: nenhum selo', () => {
        renderAvailability({ status: 'unknown' });
        expect(screen.queryByText('Indisponível')).not.toBeInTheDocument();
        expect(screen.queryByText('TN')).not.toBeInTheDocument();
    });
});
