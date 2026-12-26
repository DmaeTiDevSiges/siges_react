import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { MaterialsDashboard } from './MaterialsDashboard';
import { dataService } from '../../../services/dataService';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getMyPurchaseFlow: jest.fn().mockResolvedValue('approval'),
        getMaterialsStockSummary: jest.fn().mockResolvedValue({ materials_without_stock: 0, materials_below_min: 1 }),
        getMaterialsBelowMinStock: jest.fn().mockResolvedValue([{ material_id: 8, material_code: 'R1', material_description: 'Cabo flexível', material_unit: 'M', warehouse_description: 'Almox B', quantity: 1, min_stock: 5, cost_avg: 10, deficit: 4, deficit_value: 40 }]),
        getMaterialPurchasesAll: jest.fn().mockResolvedValue([]),
        getActivePurchasesMaterialIds: jest.fn().mockResolvedValue({}),
        getMaterialById: jest.fn(),
    },
}));
jest.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true }) }));
jest.mock('../../../components/reports/MaterialsPurchasesPDFButton', () => ({ MaterialsPurchasesPDFButton: () => null }));
jest.mock('./Invoices/SuppliersList', () => ({ SuppliersList: () => null }));
jest.mock('./Invoices/MaterialInvoicesList', () => ({ MaterialInvoicesList: () => null }));
jest.mock('./Invoices/MaterialStockPendingList', () => ({ MaterialStockPendingList: () => null }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

jest.setTimeout(20000);

const getMaterialById = dataService.getMaterialById as jest.Mock;
const openFromAlert = async () => {
    const onSelectMaterial = jest.fn();
    render(<MaterialsDashboard onSelectMaterial={onSelectMaterial} />);
    await userEvent.click(await screen.findByRole('button', { name: /Alertas/ }));
    await userEvent.click(await screen.findByText('Cabo flexível'));
    return onSelectMaterial;
};

describe('MaterialsDashboard — material aberto pelos Alertas', () => {
    beforeEach(() => jest.clearAllMocks());

    it('abre o cadastro completo, com preço e unidade', async () => {
        const material = { id: '8', code: 'R1', description: 'Cabo flexível', unit: 'M', priceUnit: 10 };
        getMaterialById.mockResolvedValue(material);
        const onSelectMaterial = await openFromAlert();
        await waitFor(() => expect(onSelectMaterial).toHaveBeenCalledWith(material));
        expect(getMaterialById).toHaveBeenCalledWith('8');
    });

    it('sem conseguir carregar, avisa e não abre o material incompleto', async () => {
        getMaterialById.mockResolvedValue(null);
        const onSelectMaterial = await openFromAlert();
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível abrir o material.'));
        expect(onSelectMaterial).not.toHaveBeenCalled();
    });
});
