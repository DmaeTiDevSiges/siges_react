import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2 }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null }) }));
jest.mock('../../services/dataService', () => ({ dataService: { getPublicImageUrl: () => 'foto.jpg' } }));
jest.mock('../orderRequests/OrderActionManager', () => ({ OrderActionManager: () => null }));

import { OrderRequestCardListItem } from '../orderRequests/OrderRequestCardListItem';
import { ServiceRequestCardListItem } from '../serviceRequests/ServiceRequestCardListItem';

const order = {
    id: '7', orderMask: '2546.0.2026', typeCode: 'MEC', typeSubCode: 'COR', objectCode: 'SRV', priorityCode: 'MD',
    statusId: 5, statusDescription: 'EXECUÇÃO', statusAt: '2026-11-03T09:28:00', requestedServices: 'Trocar bomba',
} as any;
const topSituations = () => screen.queryByRole('list', { name: 'Situação' });

beforeEach(() => { mockV2 = true; });

it('OS: número, tipo e prioridade no topo; situação e data só no rodapé', () => {
    render(<OrderRequestCardListItem order={order} />);
    expect(screen.getByText('2546.0.2026')).toBeInTheDocument();
    expect(screen.getByText('MEC/COR/SRV')).toBeInTheDocument();
    expect(screen.getByText('Prioridade MD')).toBeInTheDocument();
    expect(topSituations()).toBeNull();
    expect(screen.getByText('EXECUÇÃO')).toBeInTheDocument();
    expect(screen.getByText('03/11/2026 09:28 h')).toBeInTheDocument();
});

it('SS: situação só no rodapé, e seguir não abre o cartão', () => {
    const onClick = jest.fn();
    const onToggleFollow = jest.fn();
    render(<ServiceRequestCardListItem order={{ ...order, statusId: 1, statusDescription: 'PENDENTE' }} onClick={onClick} onToggleFollow={onToggleFollow} />);
    expect(screen.getByText('SS MEC')).toBeInTheDocument();
    expect(topSituations()).toBeNull();
    expect(screen.getByText('PENDENTE')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(onToggleFollow).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
});

it('SS sem a opção de seguir: sem estrela', () => {
    render(<ServiceRequestCardListItem order={order} />);
    expect(screen.queryByRole('button', { name: 'Seguir' })).toBeNull();
});

it('estilo Atual: OS e SS continuam com o topo antigo', () => {
    mockV2 = false;
    render(<><OrderRequestCardListItem order={order} /><ServiceRequestCardListItem order={order} /></>);
    expect(screen.getAllByText('EXECUÇÃO')).toHaveLength(2);
    expect(screen.queryByText('Prioridade MD')).toBeNull();
});
