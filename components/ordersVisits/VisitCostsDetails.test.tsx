import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VisitCostsDetails } from './VisitCostsDetails';

const mockServices = jest.fn();
const mockVehicles = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: {
        getOrderVisitServices: (...a: any[]) => mockServices(...a),
        getOrderVisitVehicles: (...a: any[]) => mockVehicles(...a),
    },
}));

const renderDetails = (kind: 'services' | 'vehicles') =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <VisitCostsDetails visitId="7" kind={kind} />
        </QueryClientProvider>
    );

beforeEach(() => {
    mockServices.mockReset();
    mockVehicles.mockReset();
});

describe('VisitCostsDetails', () => {
    it('lista os serviços da visita', async () => {
        mockServices.mockResolvedValue([
            { id: '1', ovId: '7', serviceCode: 'S01', serviceDescription: 'Troca de selo', serviceUnit: 'UN', amount: 2, valueUnit: 100, discount: 1, valueTotal: 200, versionMode: 'live' },
        ]);
        renderDetails('services');
        expect(await screen.findByText('S01 – Troca de selo')).toBeInTheDocument();
        expect(screen.getByText(/2 UN × R\$\s100,00/)).toBeInTheDocument();
        expect(screen.getByText(/R\$\s200,00/)).toBeInTheDocument();
        expect(mockServices).toHaveBeenCalledWith('7');
    });

    it('lista os transportes com a origem do valor', async () => {
        mockVehicles.mockResolvedValue([
            { id: '1', ovId: '7', vehicleId: '3', plates: 'ABC1D23', model: 'Strada', costType: 'odometer', amount: 42, valueTotal: 84, createdAt: '' },
            { id: '2', ovId: '7', vehicleId: '3', plates: 'ABC1D23', model: 'Strada', costType: 'rental', amount: 1, valueTotal: 3000, createdAt: '' },
        ]);
        renderDetails('vehicles');
        expect(await screen.findAllByText('ABC1D23 – Strada')).toHaveLength(2);
        expect(screen.getByText(/Km · 42 km/)).toBeInTheDocument();
        expect(screen.getByText(/Aluguel · 1/)).toBeInTheDocument();
        expect(screen.getByText(/R\$\s3\.000,00/)).toBeInTheDocument();
    });

    it('enquanto busca mostra carregando', () => {
        mockServices.mockReturnValue(new Promise(() => {}));
        renderDetails('services');
        expect(screen.getByText('Carregando…')).toBeInTheDocument();
    });

    it('sem lançamentos avisa', async () => {
        mockVehicles.mockResolvedValue([]);
        renderDetails('vehicles');
        expect(await screen.findByText('Nenhum lançamento.')).toBeInTheDocument();
    });
});
