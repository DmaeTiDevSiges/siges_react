import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const now = new Date().toISOString();
const at = (id: string, nameShort: string, latitude?: number, longitude?: number, extra = {}) =>
    ({ id, nameShort, latitude, longitude, trackerHeartbeatAt: now, ...extra });
const people = [
    at('1', 'Darlan', -29.95, -51.09, { ovIdInProgress: 9 }),
    at('2', 'Alvaro', -29.95, -51.09, { ovIdInProgress: 8 }),
    at('3', 'Orli', -30.05, -51.2, { isAvailable: true }),
    at('5', 'Rodrigo', -30.1, -51.1, { ovIdInProgress: 7 }), // em visita de outro líder
    at('4', 'Sem GPS', undefined, undefined, { isAvailable: true }),
];
const visit = (id: string, ovTeamLeadId: string) =>
    ({ id, ovTeamLeadId, unitId: '5', unitDescription: 'EBAP 17', ovStartedAt: now });

jest.mock('../../services/dataService', () => ({
    dataService: {
        getUsersByCompany: jest.fn(async () => people.map(({ ovIdInProgress, isAvailable, ...u }: any) => u)),
        getLeadersByCompany: jest.fn(async () => people),
        getTodayVisitsByCompany: jest.fn(async () => [visit('9', '1'), visit('8', '2')]),
        getOrdersVisitsTeamsBulk: jest.fn(async () => ({})),
        getUnitsByIds: jest.fn(async () => ({ data: [], error: null })),
        getUnitsPositionsLocations: jest.fn(async () => []),
        getPublicImageUrl: jest.fn(() => ''),
        getTrackerPositions: jest.fn(async () => []),
        subscribeToUsers: jest.fn(() => ({ unsubscribe: jest.fn() })),
        subscribeToOrdersVisits: jest.fn(() => ({ unsubscribe: jest.fn() })),
    },
}));

import { UsersTracker } from './UsersTracker';

const markers = () => [...document.querySelectorAll<HTMLElement>('.leaflet-marker-icon')];
const markerOf = (name: string) => markers().find(m => m.textContent?.includes(name));

describe('UsersTracker: líderes no mapa', () => {
    beforeAll(() => {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1300 });
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 650 });
    });
    afterAll(() => {
        delete (HTMLElement.prototype as any).clientWidth;
        delete (HTMLElement.prototype as any).clientHeight;
    });

    it('todos começam marcados; desmarcar tira do mapa e marcar traz de volta', async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <UsersTracker company={{ id: '1', name: 'Empresa' } as any} />
            </QueryClientProvider>
        );
        await waitFor(() => expect(markers()).toHaveLength(4));
        const button = (name: string) => screen.getByTitle(new RegExp(`^${name} — `));
        people.forEach(p => expect(button(p.nameShort)).toHaveAttribute('aria-pressed', 'true'));

        for (const name of ['Darlan', 'Orli']) { // em visita e livre
            fireEvent.click(button(name));
            await waitFor(() => expect(markerOf(name)).toBeUndefined());
            expect(button(name)).toHaveAttribute('aria-pressed', 'false');
            expect(markers()).toHaveLength(3);

            fireEvent.click(button(name));
            await waitFor(() => expect(markerOf(name)).toBeTruthy());
            expect(markers()).toHaveLength(4);
        }

        // Clicar na visita de um líder desmarcado traz o líder de volta.
        fireEvent.click(button('Darlan'));
        await waitFor(() => expect(markerOf('Darlan')).toBeUndefined());
        fireEvent.click(screen.getAllByText('EBAP 17').find(e => e.closest('li')?.textContent?.includes('Darlan'))!);
        await waitFor(() => expect(markerOf('Darlan')).toBeTruthy());
        expect(button('Darlan')).toHaveAttribute('aria-pressed', 'true');
    });

    it('mostra também quem está livre e não deixa um líder em cima do outro', async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <UsersTracker company={{ id: '1', name: 'Empresa' } as any} />
            </QueryClientProvider>
        );
        await waitFor(() => expect(markers()).toHaveLength(4));
        expect(markerOf('Orli')).toBeTruthy();
        // Livre = verde, mesmo sem a situação em getUsersByCompany.
        expect(markerOf('Orli')!.innerHTML).toMatch(/#22C55E/i);

        // A borda do avatar é a mesma na lista e no mapa.
        for (const name of ['Darlan', 'Alvaro', 'Orli', 'Rodrigo']) {
            const ring = screen.getByTitle(new RegExp(`^${name} — `)).querySelector('span')!.style.background;
            const border = markerOf(name)!.innerHTML.match(/border:\s*3px solid ([^;]+);/)![1];
            const probe = document.createElement('i');
            probe.style.background = border;
            expect(ring).toBeTruthy();
            expect(probe.style.background).toBe(ring);
        }

        const spot = (name: string) => [markerOf(name)!.style.marginLeft, markerOf(name)!.style.marginTop].join();
        expect(spot('Darlan')).not.toBe(spot('Alvaro'));
        // Sem posição não há o que marcar, mas continua no painel.
        expect(markerOf('Sem GPS')).toBeUndefined();
        expect(screen.getByTitle('Sem GPS — Disponível')).toBeInTheDocument();
    });
});
