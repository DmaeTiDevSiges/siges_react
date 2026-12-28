import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const now = new Date().toISOString();
const at = (id: string, nameShort: string, latitude?: number, longitude?: number, extra = {}) =>
    ({ id, nameShort, latitude, longitude, trackerHeartbeatAt: now, ...extra });
const people = [
    at('1', 'Darlan', -29.95, -51.09, { ovIdInProgress: 9 }),
    at('2', 'Alvaro', -29.95, -51.09, { ovIdInProgress: 8 }),
    at('3', 'Orli', -30.05, -51.2, { isAvailable: true }),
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

    it('mostra também quem está livre e não deixa um líder em cima do outro', async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <UsersTracker company={{ id: '1', name: 'Empresa' } as any} />
            </QueryClientProvider>
        );
        await waitFor(() => expect(markers()).toHaveLength(3));
        expect(markerOf('Orli')).toBeTruthy();
        // Livre = verde, mesmo sem a situação em getUsersByCompany.
        expect(markerOf('Orli')!.innerHTML).toMatch(/#22C55E/i);

        const spot = (name: string) => [markerOf(name)!.style.marginLeft, markerOf(name)!.style.marginTop].join();
        expect(spot('Darlan')).not.toBe(spot('Alvaro'));
        // Sem posição não há o que marcar, mas continua no painel.
        expect(markerOf('Sem GPS')).toBeUndefined();
        expect(screen.getByTitle('Sem GPS — Disponível')).toBeInTheDocument();
    });
});
