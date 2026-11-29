import { fireEvent, render, screen } from '@testing-library/react';
import { ScheduleMemberTeamModal } from './ScheduleMemberTeamModal';

jest.mock('./ScheduleOrderCard', () => ({}));
jest.mock('../../../services/orders/dailyScheduleService', () => ({}));

const column = (teamId: string, leaderId: string, leaderName: string) => ({
    id: `${teamId}:${leaderId}`, teamId, code: `EQ-${teamId}`, name: `Equipe ${teamId}`, leaderId, leaderName,
});
const teams = [column('1', 'a', 'Claudio'), column('2', 'b', 'Erico'), column('2', 'c', 'Felipe'), column('3', '', 'Sem líder atual')];
const target = { member: { id: '9', name: 'Pedro' }, fromTeamId: '1' };

describe('ScheduleMemberTeamModal', () => {
    it('lista cada outra equipe com líder uma única vez', () => {
        render(<ScheduleMemberTeamModal target={target} teams={teams} onClose={jest.fn()} onSelect={jest.fn()} />);
        expect(screen.getByRole('dialog', { name: 'Mover Pedro' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Erico, Felipe/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Claudio/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Sem líder/ })).not.toBeInTheDocument();
    });

    it('devolve a coluna da equipe escolhida', () => {
        const onSelect = jest.fn();
        render(<ScheduleMemberTeamModal target={target} teams={teams} onClose={jest.fn()} onSelect={onSelect} />);
        fireEvent.click(screen.getByRole('button', { name: /Erico/ }));
        expect(onSelect).toHaveBeenCalledWith(teams[1]);
    });
});
