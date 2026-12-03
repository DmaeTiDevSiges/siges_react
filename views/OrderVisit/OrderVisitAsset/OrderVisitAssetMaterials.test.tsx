import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiVersionProvider } from '../../../contexts/UiVersionContext';
import { OrderVisitAssetMaterials } from './OrderVisitAssetMaterials';
import { dataService } from '../../../services/dataService';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getCurrentUser: jest.fn(),
        getProviderCompanyByOvAssetId: jest.fn(),
        getOrderVisitAssetMaterials: jest.fn(),
        getOrderVisitAssetById: jest.fn(),
        getOrderVisitById: jest.fn(),
        getContractAdFactors: jest.fn(),
        getAvailableMaterials: jest.fn(),
        addMaterialToAsset: jest.fn(),
        updateMaterialInAsset: jest.fn(),
    },
}));
jest.mock('../../../components/ordersVisits/ordersVisitsAssets/OrderVisitAssetCardDetail', () => ({ OrderVisitAssetCardDetail: () => null }));
let mockShowCosts = true;
jest.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => mockShowCosts }) }));
jest.mock('../../../contexts/AuthContext', () => ({ useOptionalAuth: () => null, useAuth: () => ({ currentUser: { id: '1' } }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

// A suíte completa roda sob carga: o padrão de 5 s estoura em telas com busca.
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const renderScreen = () => render(<UiVersionProvider><OrderVisitAssetMaterials ovAssetId="3" onBack={jest.fn()} /></UiVersionProvider>);
const tapAdd = async () => {
    await userEvent.type(await screen.findByRole('textbox', { name: /buscar material/i }), 'tubo');
    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar Tubo' }, { timeout: 3000 }));
};

describe('OrderVisitAssetMaterials - A/D', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockShowCosts = true;
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getProviderCompanyByOvAssetId.mockResolvedValue('2');
        svc.getOrderVisitAssetMaterials.mockResolvedValue([]);
        svc.getOrderVisitAssetById.mockResolvedValue({ id: '3', ovId: '9' });
        svc.getOrderVisitById.mockResolvedValue({ id: '9', contractId: '7', isFiled: false });
        svc.getContractAdFactors.mockResolvedValue({ services: 1, materials: 0.9, km: 1 });
        svc.getAvailableMaterials.mockResolvedValue([{ id: '8', description: 'Tubo', priceUnit: 10, unit: 'm' }]);
        svc.addMaterialToAsset.mockResolvedValue(undefined);
    });

    it('confirma na janela e inclui com o A/D', async () => {
        renderScreen();
        await tapAdd();
        await waitFor(() => expect(screen.getByLabelText('A / D (fator)')).toHaveValue('0,9'));
        expect(svc.addMaterialToAsset).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: /^incluir$/i }));
        await waitFor(() => expect(svc.addMaterialToAsset).toHaveBeenCalledWith('3', '8', 1, 10, '1', { discount: 0.9 }));
    });

    it('sem permissão de custos, inclui direto com o A/D do contrato', async () => {
        mockShowCosts = false;
        renderScreen();
        await tapAdd();
        await waitFor(() => expect(svc.addMaterialToAsset).toHaveBeenCalledWith('3', '8', 1, 10, '1', { discount: 0.9 }));
        expect(screen.queryByRole('button', { name: /^incluir$/i })).not.toBeInTheDocument();
    });

    it('visita arquivada: A/D somente leitura', async () => {
        svc.getOrderVisitById.mockResolvedValue({ id: '9', contractId: '7', isFiled: true });
        svc.getOrderVisitAssetMaterials.mockResolvedValue([{ id: '4', materialDescription: 'Cabo', amount: 1, valueUnit: 1, discount: 1 }]);
        renderScreen();
        await screen.findAllByText('Cabo');
        await waitFor(() => screen.getAllByLabelText('A / D (fator)').forEach(el => expect(el).toBeDisabled()));
    });
});
