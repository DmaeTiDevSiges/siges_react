import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialDetails } from '../MaterialDetails';
import { MaterialStockPendingList } from './MaterialStockPendingList';
import { VisitMaterialOrigins } from '../../../../components/ordersVisits/ordersVisitsCosts/VisitMaterialOrigins';
import { dataService } from '../../../../services/dataService';

jest.mock('../../../../services/dataService', () => ({
    dataService: {
        getMyPurchaseFlow: jest.fn(), getMaterialLots: jest.fn(), getMaterialStatement: jest.fn(),
        getWarehouseMaterials: jest.fn(), getMaterialsStatuses: jest.fn(), getWarehouses: jest.fn(),
        updateWarehouseMaterial: jest.fn(), createWarehouseMaterial: jest.fn(), getStockPendings: jest.fn(),
        getOrderVisitAssetsMaterialsByVisit: jest.fn(), getLaunchOrigins: jest.fn(),
    },
}));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);
const material = { id: '8', code: 'R1', description: 'Rolamento', unit: 'un', priceUnit: 60, isAvailable: true } as any;
const details = () => wrap(<MaterialDetails material={material} onEdit={jest.fn()} onDelete={jest.fn()} />);

beforeEach(() => {
    jest.clearAllMocks();
    svc.getMyPurchaseFlow.mockResolvedValue('direct');
    svc.getMaterialsStatuses.mockResolvedValue([]);
    svc.getWarehouseMaterials.mockResolvedValue([{ warehouse_id: '2', warehouse_code: 'C', warehouse_description: 'Central', quantity: 11, min_stock: 1, cost_avg: 55 }]);
    svc.getMaterialLots.mockResolvedValue([
        { id: '1', materialId: '8', quantity: 10, balance: 1, unitPrice: 50, invoiceNumber: '100', supplierName: 'Sul', warehouseName: 'Central' },
        { id: '2', materialId: '8', quantity: 10, balance: 10, unitPrice: 60, invoiceNumber: '200', supplierName: 'Norte', warehouseName: 'Central' },
    ]);
    svc.getMaterialStatement.mockResolvedValue([
        { date: '2026-12-03', kind: 'use', quantity: 9, unitPrice: 50, invoiceNumber: '100', visitId: '77', assetDescription: 'Bomba 1' },
        { date: '2026-12-01', kind: 'entry', quantity: 10, unitPrice: 50, invoiceNumber: '100' },
    ]);
    svc.updateWarehouseMaterial.mockResolvedValue(undefined);
});

describe('estoque por nota no material', () => {
    it('lista saldo por nota na ordem de consumo', async () => {
        details();
        const lots = await screen.findAllByTestId('material-lot');
        expect(lots[0]).toHaveTextContent(/NF 100.*Sul.*saldo 1/);
        expect(lots[1]).toHaveTextContent(/NF 200.*Norte.*saldo 10/);
    });

    it('extrato mostra entrada e uso com visita e ativo', async () => {
        details();
        const lines = await screen.findAllByTestId('material-statement');
        expect(lines[0]).toHaveTextContent(/Uso.*Visita 77.*Bomba 1/);
        expect(lines[1]).toHaveTextContent(/Entrada.*NF 100/);
    });

    it('incluir almoxarifado em material controlado não aceita saldo digitado', async () => {
        svc.getWarehouses.mockResolvedValue([{ id: '3', code: 'F', description: 'Filial' }]);
        svc.createWarehouseMaterial.mockResolvedValue(undefined);
        details();
        await screen.findAllByTestId('material-lot');
        await userEvent.click(screen.getByRole('button', { name: /almoxarifado$/i }));
        expect(await screen.findByLabelText('Quantidade Inicial')).toBeDisabled();
        await userEvent.click(screen.getByRole('combobox'));
        await userEvent.click(await screen.findByRole('option', { name: /Filial/ }));
        await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(svc.createWarehouseMaterial).toHaveBeenCalledWith({ warehouseId: '3', materialId: '8', quantity: 0, minStock: 0 }));
    });

    it('saldo de material controlado não é editável; estoque mínimo continua', async () => {
        details();
        await screen.findAllByTestId('material-lot');
        await userEvent.click(screen.getByTitle('Editar estoque'));
        expect(screen.getByLabelText('Quantidade')).toBeDisabled();
        const min = screen.getByLabelText('Estoque Mínimo');
        await userEvent.clear(min);
        await userEvent.type(min, '2.5');
        await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(svc.updateWarehouseMaterial).toHaveBeenCalledWith('2', '8', { minStock: 2.5 }));
    });
});

describe('pendências e origem nos custos', () => {
    it('lista o que aguarda nota', async () => {
        svc.getStockPendings.mockResolvedValue([{ ovamId: '4', materialId: '8', materialDescription: 'Rolamento', quantity: 3, visitId: '77', createdAt: '' }]);
        wrap(<MaterialStockPendingList onBack={jest.fn()} />);
        expect(await screen.findByText('Rolamento')).toBeInTheDocument();
        expect(screen.getByText(/Visita 77.*3/)).toBeInTheDocument();
    });

    it('mostra a NF de origem do material nos custos da visita', async () => {
        svc.getOrderVisitAssetsMaterialsByVisit.mockResolvedValue([{ id: '4', materialDescription: 'Rolamento' }]);
        svc.getLaunchOrigins.mockResolvedValue([{ ovamId: '4', invoiceNumber: '100', supplierName: 'Sul', quantity: 2, unitPrice: 50 }]);
        wrap(<VisitMaterialOrigins visitId="77" />);
        expect(await screen.findByText(/NF 100 · Sul · 2 × R\$\s50,00/)).toBeInTheDocument();
    });
});
