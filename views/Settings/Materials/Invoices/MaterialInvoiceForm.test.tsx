import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialInvoiceForm } from './MaterialInvoiceForm';
import { MaterialsDashboard } from '../MaterialsDashboard';
import { dataService } from '../../../../services/dataService';
import { toast } from 'sonner';
import type { MaterialInvoice } from '../../../../types';

jest.mock('../../../../services/dataService', () => ({
    dataService: {
        getSuppliers: jest.fn(), getWarehouses: jest.fn(), getAvailableMaterials: jest.fn(),
        saveMaterialInvoice: jest.fn(), finalizeMaterialInvoice: jest.fn(),
        getMyPurchaseFlow: jest.fn(), getMaterialsStockSummary: jest.fn(), getMaterialsBelowMinStock: jest.fn(),
        getMaterialPurchasesAll: jest.fn(), getActivePurchasesMaterialIds: jest.fn(),
    },
}));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));
jest.mock('../../../../components/reports/MaterialsPurchasesPDFButton', () => ({ MaterialsPurchasesPDFButton: () => null }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const draft = (over: Partial<MaterialInvoice> = {}): MaterialInvoice => ({
    id: '', providerCompanyId: '7', supplierId: '3', supplierName: 'Sul', number: '123', series: '1', issuedAt: '2026-12-01',
    warehouseId: '2', warehouseName: 'Central', isOpening: false, status: 'draft',
    items: [
        { materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 50 },
        { materialId: '9', materialDescription: 'Correia', quantity: 4, unitPrice: 30 },
    ],
    ...over,
});
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);
const form = (initial?: MaterialInvoice, invoiceId?: string) => wrap(<MaterialInvoiceForm initial={initial} invoiceId={invoiceId} onSaved={jest.fn()} onCancel={jest.fn()} />);

beforeEach(() => {
    jest.clearAllMocks();
    svc.getSuppliers.mockResolvedValue([{ id: '3', name: 'Sul', isAvailable: true }]);
    svc.getWarehouses.mockResolvedValue([{ id: '2', code: 'C', description: 'Central' }]);
    svc.saveMaterialInvoice.mockResolvedValue('41');
    svc.finalizeMaterialInvoice.mockResolvedValue(undefined);
    svc.getMaterialsStockSummary.mockResolvedValue({ materials_without_stock: 0, materials_below_min: 0 });
    svc.getMaterialsBelowMinStock.mockResolvedValue([]);
    svc.getMaterialPurchasesAll.mockResolvedValue([]);
    svc.getActivePurchasesMaterialIds.mockResolvedValue({});
});

describe('MaterialInvoiceForm', () => {
    it('totaliza 2 itens, quantidade 14 e R$ 620,00', async () => {
        form(draft());
        expect(await screen.findByTestId('invoice-totals')).toHaveTextContent(/2 itens.*14.*620,00/);
    });

    it('salvar rascunho não finaliza', async () => {
        form(draft());
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        await waitFor(() => expect(svc.saveMaterialInvoice).toHaveBeenCalledWith(null, expect.objectContaining({ supplierId: '3', number: '123', warehouseId: '2' })));
        expect(svc.finalizeMaterialInvoice).not.toHaveBeenCalled();
    });

    it('finalizar pede confirmação, salva e depois finaliza', async () => {
        form(draft());
        await userEvent.click(screen.getByRole('button', { name: /finalizar e dar entrada/i }));
        expect(svc.saveMaterialInvoice).not.toHaveBeenCalled();
        await userEvent.click(await screen.findByRole('button', { name: /^dar entrada$/i }));
        await waitFor(() => expect(svc.finalizeMaterialInvoice).toHaveBeenCalledWith('41'));
    });

    it('exige fornecedor, número, data, almoxarifado e um item', async () => {
        form(draft({ supplierId: '', number: '', issuedAt: '', warehouseId: '', items: [] }));
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        expect(toast.error).toHaveBeenCalled();
        expect(svc.saveMaterialInvoice).not.toHaveBeenCalled();
    });

    it('aceita quantidade 2,5', async () => {
        form(draft());
        const qty = screen.getByLabelText('Quantidade de Rolamento');
        await userEvent.clear(qty);
        await userEvent.type(qty, '2,5');
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        await waitFor(() => expect(svc.saveMaterialInvoice.mock.calls[0][1].items[0].quantity).toBe(2.5));
    });

    it('item consumido tem preço e remoção desabilitados', async () => {
        form(draft({ id: '41', status: 'finalized', items: [{ id: '1', materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 50, balance: 7 }] }), '41');
        expect(screen.getByLabelText('Valor unitário de Rolamento')).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Remover Rolamento' })).toBeDisabled();
        expect(screen.queryByRole('button', { name: /finalizar/i })).not.toBeInTheDocument();
    });
});

describe('MaterialsDashboard — processo de compra', () => {
    it('com autorização não mostra notas', async () => {
        svc.getMyPurchaseFlow.mockResolvedValue('approval');
        wrap(<MaterialsDashboard onBack={jest.fn()} />);
        expect(await screen.findByText('Pendentes')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /notas de entrada/i })).not.toBeInTheDocument();
    });

    it('compra direta não mostra solicitações', async () => {
        svc.getMyPurchaseFlow.mockResolvedValue('direct');
        wrap(<MaterialsDashboard onBack={jest.fn()} />);
        expect(await screen.findByRole('button', { name: /notas de entrada/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /fornecedores/i })).toBeInTheDocument();
        expect(screen.queryByText('Pendentes')).not.toBeInTheDocument();
    });
});
