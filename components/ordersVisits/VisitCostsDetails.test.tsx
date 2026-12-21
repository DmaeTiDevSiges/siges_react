import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VisitCostsDetails } from './VisitCostsDetails';

const mockServices = jest.fn();
const mockVehicles = jest.fn();
const mockMaterials = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: {
        getOrderVisitServices: (...a: any[]) => mockServices(...a),
        getOrderVisitVehicles: (...a: any[]) => mockVehicles(...a),
        getOrderVisitAssetsMaterialsByVisit: (...a: any[]) => mockMaterials(...a),
    },
}));

const renderDetails = (kind: 'services' | 'vehicles' | 'materials', onItemClick?: (ovaId?: string) => void) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <VisitCostsDetails visitId="7" kind={kind} onItemClick={onItemClick} />
        </QueryClientProvider>
    );

beforeEach(() => {
    mockServices.mockReset();
    mockVehicles.mockReset();
    mockMaterials.mockReset();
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

    it('clicar no item abre a visita para editar', async () => {
        mockServices.mockResolvedValue([
            { id: '1', ovId: '7', serviceCode: 'S01', serviceDescription: 'Troca de selo', amount: 1, valueUnit: 10, discount: 1, valueTotal: 10, versionMode: 'live' },
        ]);
        const onItemClick = jest.fn();
        renderDetails('services', onItemClick);
        const item = await screen.findByRole('button', { name: /S01 – Troca de selo/ });
        expect(item).toHaveAttribute('title', 'Abrir na visita para editar');
        item.click();
        expect(onItemClick).toHaveBeenCalledTimes(1);
    });

    it('sem onItemClick os itens não são clicáveis', async () => {
        mockServices.mockResolvedValue([
            { id: '1', ovId: '7', serviceCode: 'S01', serviceDescription: 'Troca de selo', amount: 1, valueUnit: 10, discount: 1, valueTotal: 10, versionMode: 'live' },
        ]);
        renderDetails('services');
        await screen.findByText('S01 – Troca de selo');
        expect(screen.queryByRole('button')).toBeNull();
    });

    it('lista os materiais e o clique informa o ativo do material', async () => {
        mockMaterials.mockResolvedValue([
            { id: '1', ovaId: '44', materialCode: 'M10', materialDescription: 'Cabo 2,5mm', materialUnit: 'm', amount: 30, valueUnit: 2.5, discount: 1, valueTotal: 75 },
        ]);
        const onItemClick = jest.fn();
        renderDetails('materials', onItemClick);
        const item = await screen.findByRole('button', { name: /M10 – Cabo 2,5mm/ });
        expect(screen.getByText(/30 m × R\$\s2,50/)).toBeInTheDocument();
        expect(item).toHaveAttribute('title', 'Abrir o relatório do ativo');
        item.click();
        expect(onItemClick).toHaveBeenCalledWith('44');
        expect(mockMaterials).toHaveBeenCalledWith('7');
    });
});

