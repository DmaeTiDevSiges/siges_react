import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockLocations = jest.fn();
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('../../services/dataService', () => ({
    dataService: { getPublicImageUrl: () => '', getOrdersPositionsLocations: (...args: unknown[]) => mockLocations(...args) },
}));
jest.mock('../../services/media/screenshotService', () => ({ captureCardImage: jest.fn() }));
jest.mock('./OrderActionManager', () => ({ OrderActionManager: () => null }));

import { OrderCardDetail } from './OrderRequestCardDetail';

const order = { id: '7', orderMask: '2582.1.2026', statusId: 5, unitId: '1', unitDescription: 'EBAP 16', unitLatitude: -30, unitLongitude: -51 } as any;
const mapUrl = (query: string) => `https://www.google.com/maps/search/?api=1&query=${query}`;

describe('marcador do cartão da OS', () => {
    let open: jest.SpyInstance;
    beforeEach(() => {
        mockLocations.mockReset().mockResolvedValue([]);
        open = jest.spyOn(window, 'open').mockReturnValue(null);
    });
    afterEach(() => open.mockRestore());

    const clickMarker = (over: object = {}) => {
        const onClick = jest.fn();
        render(<OrderCardDetail order={{ ...order, ...over }} onClick={onClick} />);
        fireEvent.click(screen.getByTitle('Ver no mapa'));
        return onClick;
    };

    it('abre o mapa na localização do setor/posição da OS, sem abrir o cartão', async () => {
        mockLocations.mockResolvedValue([{ orderId: '7', unitId: '1', latitude: -29.9, longitude: -51.1 }]);
        const onClick = clickMarker();
        await waitFor(() => expect(open).toHaveBeenCalledWith(mapUrl('-29.9,-51.1'), '_blank'));
        expect(mockLocations).toHaveBeenCalledWith(['7']);
        expect(open).toHaveBeenCalledTimes(1);
        expect(onClick).not.toHaveBeenCalled();
    });

    it.each([
        ['setor sem localização', () => Promise.resolve([])],
        ['setor de outra unidade', () => Promise.resolve([{ orderId: '7', unitId: '2', latitude: 1, longitude: 1 }])],
        ['falha na consulta', () => Promise.reject(new Error('sem rede'))],
    ])('%s: abre na localização da unidade', async (_nome, result) => {
        mockLocations.mockImplementation(result);
        clickMarker();
        await waitFor(() => expect(open).toHaveBeenCalledWith(mapUrl('-30,-51'), '_blank'));
    });

    it('sem localização no setor nem na unidade: procura pelo nome da unidade', async () => {
        clickMarker({ unitLatitude: null, unitLongitude: null });
        await waitFor(() => expect(open).toHaveBeenCalledWith(mapUrl('EBAP%2016'), '_blank'));
    });
});
