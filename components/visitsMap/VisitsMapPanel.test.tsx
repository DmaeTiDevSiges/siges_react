import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { VisitsMapPanel } from './VisitsMapPanel';

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const jones: any = { id: '1', nameShort: 'Jones', ovIdInProgress: '9', latitude: -30.07, longitude: -51, trackerHeartbeatAt: minutesAgo(2), trackerAccuracy: 20 };
const open: any = { id: '9', ovTeamLeadId: '1', teamLeaderName: 'Jones', unitDescription: 'EBAP 11B', ovStartedAt: minutesAgo(80), requestedServices: 'Painel', assetTagDescription: 'BOMBEAMENTO', assetTagSubDescription: 'GMB 01' };
const closed: any = { id: '8', ovTeamLeadId: '1', teamLeaderName: 'Jones', unitDescription: 'EBAP 06', ovStartedAt: '2026-12-25T09:06:00', ovEndedAt: '2026-12-25T09:31:00', requestedServices: 'BOMBEAMENTO > GMB 01: Painel', assetTagSubDescription: 'GMB 01' };

const setup = (props = {}) => {
    const handlers = { onVisitClick: jest.fn(), onLeaderClick: jest.fn(), onFilterChange: jest.fn(), onToggleCollapsed: jest.fn() };
    render(<VisitsMapPanel company={{ id: '1', name: 'Empresa' } as any} leaders={[jones]} users={[jones]} visits={[open, closed]}
        counts={{ all: 2, open: 1, closed: 1 }} filter="all" targets={{ 9: { lat: -30, lng: -51 } }} routeDistances={{ 9: 7500 }}
        visitColors={{}} leaderColors={{}} shownLeaderIds={new Set(['1'])} collapsed={false} isDesktop {...handlers} {...props} />);
    return handlers;
};

describe('VisitsMapPanel', () => {
    it('mostra líder, posição, distância da rota e tempo da visita aberta', () => {
        setup();
        expect(screen.getByText('EBAP 11B')).toBeInTheDocument();
        expect(screen.getByText('BOMBEAMENTO / GMB 01')).toBeInTheDocument();
        expect(screen.getByText('A 7,5 km do local')).toBeInTheDocument();
        expect(screen.getByText('há 1 h 20 min')).toBeInTheDocument();
    });

    it('encerrada: início, fim e duração, sem alerta; só a posição quando falta o setor', () => {
        setup({ visits: [closed] });
        expect(screen.getByText('09:06 → 09:31 (25 min)')).toBeInTheDocument();
        expect(screen.queryByText(/do local/)).toBeNull();
        expect(screen.getByText('EBAP 06')).toBeInTheDocument();
        expect(screen.getByText('GMB 01')).toBeInTheDocument();
    });

    it('posição antiga não vira alerta de distância', () => {
        setup({ users: [{ ...jones, trackerHeartbeatAt: minutesAgo(180) }] });
        expect(screen.getByText('Última posição há 3 h')).toBeInTheDocument();
        expect(screen.queryByText(/do local/)).toBeNull();
    });

    it('aciona visita, líder e filtro; recolhido esconde as visitas', () => {
        const h = setup();
        fireEvent.click(screen.getByText('EBAP 11B'));
        expect(h.onVisitClick).toHaveBeenCalledWith('9');
        fireEvent.click(screen.getByTitle('Jones — Em visita'));
        expect(h.onLeaderClick).toHaveBeenCalledWith(jones);
        fireEvent.click(screen.getByRole('button', { name: /Abertas/ }));
        expect(h.onFilterChange).toHaveBeenCalledWith('open');
    });

    it('recolhido mantém os líderes e esconde as visitas', () => {
        setup({ collapsed: true });
        expect(screen.queryByText(/EBAP 11B/)).toBeNull();
        expect(screen.getByTitle('Jones — Em visita')).toBeInTheDocument();
    });
});
