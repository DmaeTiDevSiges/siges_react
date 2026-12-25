import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { LeadersLine } from './LeadersLine';
import type { User } from '../../types';

const leader = (id: string, nameShort: string, ovIdInProgress?: string) => ({ id, nameShort, isAvailable: !ovIdInProgress, ovIdInProgress }) as unknown as User;
const group = { companyId: '9', companyName: 'Empresa de Bombas', leaders: [leader('1', 'Mattos'), leader('2', 'Souza', '55')] };
const setup = (props = {}) => {
    const handlers = { onFilterTeams: jest.fn(), onOpenVisit: jest.fn(), onTrack: jest.fn() };
    render(<LeadersLine groups={[group]} selectedTeamCount={() => 2} loadingLeaderId={null} {...handlers} {...props} />);
    return handlers;
};

it('só o líder em visita abre a visita; o disponível não é botão', () => {
    const { onOpenVisit } = setup();
    expect(screen.queryByRole('button', { name: /Mattos/ })).toBeNull();
    expect(screen.getByTitle('Mattos — disponível')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Souza, em visita: abrir a visita' }));
    expect(onOpenVisit).toHaveBeenCalledWith(group.leaders[1]);
});

it('logo filtra as equipes e o mapa rastreia a empresa', () => {
    const { onFilterTeams, onTrack } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar equipes — Empresa de Bombas (2 no filtro)' }));
    expect(onFilterTeams).toHaveBeenCalledWith('9');
    fireEvent.click(screen.getByRole('button', { name: 'Ver no mapa — Empresa de Bombas' }));
    expect(onTrack).toHaveBeenCalledWith(group);
});

it('sem permissão de rastrear, não há botão de mapa', () => {
    setup({ onTrack: undefined });
    expect(screen.queryByRole('button', { name: /mapa/ })).toBeNull();
});
