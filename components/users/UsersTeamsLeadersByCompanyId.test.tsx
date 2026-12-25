import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

const mockLeader = (id: string, nameShort: string, isAvailable: boolean, ovIdInProgress: string | null) => ({ id, nameShort, isAvailable, ovIdInProgress });
jest.mock('../../services/dataService', () => ({
    dataService: {
        getCompanyById: () => Promise.resolve({ id: '1', name: 'Empresa' }),
        getLeadersByCompany: () => Promise.resolve([mockLeader('1', 'Ana', false, '55'), mockLeader('2', 'Bia', true, null), mockLeader('3', 'Caio', false, null)]),
        subscribeToUsersThrottled: () => ({ unsubscribe: () => {} }),
        subscribeToOrdersVisits: () => ({ unsubscribe: () => {} }),
        clearMetadataCache: () => {},
    },
}));

import { UsersTeamsLeadersByCompanyId } from './UsersTeamsLeadersByCompanyId';

it('líder em visita aparece como em visita e o toque seleciona a visita', async () => {
    const onBusyLeaderClick = jest.fn();
    const onUserClick = jest.fn();
    render(<UsersTeamsLeadersByCompanyId companyId="1" onBusyLeaderClick={onBusyLeaderClick} onUserClick={onUserClick} />);
    fireEvent.click(await screen.findByTitle('Ana — Em visita'));
    expect(onBusyLeaderClick).toHaveBeenCalledWith('1', '55');
    expect(onUserClick).not.toHaveBeenCalled();
    expect(screen.getByTitle('Bia — Disponível')).toBeInTheDocument();
    expect(screen.getByTitle('Caio — Indisponível')).toBeInTheDocument();
});
