import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiVersionProvider } from '../../../contexts/UiVersionContext';
import { OrderVisitAssetMaterials } from './OrderVisitAssetMaterials';
import { toast } from 'sonner';
import { dataService } from '../../../services/dataService';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getCurrentUser: jest.fn(),
        getProviderCompanyByOvAssetId: jest.fn(),
        getOrderVisitAssetMaterials: jest.fn(),
        getOrderVisitAssetById: jest.fn(),
        getOrderVisitById: jest.fn(),
        getContractAdFactors: jest.fn(),
        getOrderVisitVehicles: jest.fn(),
        getOrderVisitServices: jest.fn(),
        getAvailableMaterials: jest.fn(),
        addMaterialToAsset: jest.fn(),
        updateMaterialInAsset: jest.fn(),
    },
}));
jest.mock('../../../components/ordersVisits/ordersVisitsAssets/OrderVisitAssetCardDetail', () => ({ OrderVisitAssetCardDetail: () => null }));
let mockShowCosts = true;
jest.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => mockShowCosts }) }));
jest.mock('../../../contexts/AuthContext', () => ({ useOptionalAuth: () => null, useAuth: () => ({ currentUser: { id: '1' } }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));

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
        svc.getOrderVisitById.mockResolvedValue({ id: 9, o_contract_id: 7, ov_is_filed: false });
        svc.getContractAdFactors.mockResolvedValue({ services: 1, materials: 0.9, km: 1 });
        svc.getAvailableMaterials.mockResolvedValue([{ id: '8', description: 'Tubo', priceUnit: 10, unit: 'm' }]);
        svc.addMaterialToAsset.mockResolvedValue(undefined);
    });

    it.each([true, false])('inclui direto, sem janela, com o A/D do contrato (vê custos: %s)', async (showCosts) => {
        mockShowCosts = showCosts;
        renderScreen();
        await tapAdd();
        await waitFor(() => expect(svc.addMaterialToAsset).toHaveBeenCalledWith('3', '8', 1, 10, '1', { discount: 0.9 }));
        expect(screen.queryByRole('button', { name: /^incluir$/i })).not.toBeInTheDocument();
    });

    it('sem o padrão disponível inclui e avisa para conferir o A/D', async () => {
        svc.getContractAdFactors.mockRejectedValue(new Error('offline'));
        renderScreen();
        await tapAdd();
        await waitFor(() => expect(svc.addMaterialToAsset).toHaveBeenCalledWith('3', '8', 1, 10, '1', { discount: undefined }));
        expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/confira o a\/d/i));
    });

    it('visita arquivada: A/D somente leitura', async () => {
        svc.getOrderVisitById.mockResolvedValue({ id: 9, o_contract_id: 7, ov_is_filed: true });
        svc.getOrderVisitAssetMaterials.mockResolvedValue([{ id: '4', materialDescription: 'Cabo', amount: 1, valueUnit: 1, discount: 1 }]);
        renderScreen();
        await screen.findAllByText('Cabo');
        await waitFor(() => screen.getAllByLabelText('A / D (fator)').forEach(el => expect(el).toBeDisabled()));
    });

    it('custos aprovados no financeiro: tela somente leitura', async () => {
        svc.getOrderVisitById.mockResolvedValue({ id: 9, o_contract_id: 7, ov_costs_status: 'approved' });
        svc.getOrderVisitAssetMaterials.mockResolvedValue([{ id: '4', materialDescription: 'Cabo', amount: 1, valueUnit: 1, discount: 1 }]);
        renderScreen();
        await screen.findAllByText('Cabo');
        expect(await screen.findByText(/aprovação financeira realizada/i)).toBeInTheDocument();
        expect(screen.queryByRole('textbox', { name: /buscar material/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover Cabo' })).not.toBeInTheDocument();
        screen.getAllByRole('textbox').forEach(el => expect(el).toBeDisabled());
        expect(screen.queryByRole('button', { name: /aumentar quantidade/i })).not.toBeInTheDocument();
    });

    it('visita arquivada: não inclui nem exclui', async () => {
        svc.getOrderVisitById.mockResolvedValue({ id: 9, o_contract_id: 7, ov_is_filed: true });
        svc.getOrderVisitAssetMaterials.mockResolvedValue([{ id: '4', materialDescription: 'Cabo', amount: 1, valueUnit: 1, discount: 1 }]);
        renderScreen();
        await screen.findAllByText('Cabo');
        expect(await screen.findByText(/visita arquivada/i)).toBeInTheDocument();
        expect(screen.queryByRole('textbox', { name: /buscar material/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover Cabo' })).not.toBeInTheDocument();
    });

    it('sem permissão de custos: vê valores, não altera valor nem A/D', async () => {
        mockShowCosts = false;
        svc.getOrderVisitAssetMaterials.mockResolvedValue([{ id: '4', materialDescription: 'Cabo', amount: 1, valueUnit: 7, discount: 1, valueTotal: 7 }]);
        renderScreen();
        await screen.findAllByText('Cabo');
        screen.getAllByLabelText('Vlr. unit.').forEach(el => expect(el).toBeDisabled());
        screen.getAllByLabelText('A / D (fator)').forEach(el => expect(el).toBeDisabled());
        screen.getAllByLabelText('Quantidade').forEach(el => expect(el).toBeEnabled());
        expect(screen.getAllByRole('button', { name: 'Remover Cabo' }).length).toBeGreaterThan(0);
    });

    const comMaterial = { id: '4', materialDescription: 'Cabo', amount: 1, valueUnit: 7, discount: 1, valueTotal: 7, comments: 'NF 1' };
    const LABEL = 'Observações (NF, fornecedor)';

    it('edita as observações e grava ao sair do campo, mesmo sem permissão de custos', async () => {
        mockShowCosts = false;
        svc.getOrderVisitAssetMaterials.mockResolvedValue([comMaterial]);
        svc.updateMaterialInAsset.mockResolvedValue(undefined);
        renderScreen();
        const [campo] = await screen.findAllByLabelText(LABEL);
        expect(campo).toHaveValue('NF 1');
        await userEvent.clear(campo);
        await userEvent.type(campo, 'NF 22 - ACME');
        await userEvent.tab();
        await waitFor(() => expect(svc.updateMaterialInAsset).toHaveBeenCalledWith('4', { comments: 'NF 22 - ACME' }));
        expect(svc.updateMaterialInAsset).toHaveBeenCalledTimes(1);
        screen.getAllByLabelText(LABEL).forEach(el => expect(el).toHaveValue('NF 22 - ACME'));
    });

    it('sair da tela sem tirar o foco também grava', async () => {
        svc.getOrderVisitAssetMaterials.mockResolvedValue([comMaterial]);
        svc.updateMaterialInAsset.mockResolvedValue(undefined);
        const { unmount } = renderScreen();
        const [campo] = await screen.findAllByLabelText(LABEL);
        await userEvent.type(campo, ' x');
        unmount();
        expect(svc.updateMaterialInAsset).toHaveBeenCalledWith('4', { comments: 'NF 1 x' });
    });

    it('custos aprovados: observações somente leitura', async () => {
        svc.getOrderVisitById.mockResolvedValue({ id: 9, o_contract_id: 7, ov_costs_status: 'approved' });
        svc.getOrderVisitAssetMaterials.mockResolvedValue([comMaterial]);
        renderScreen();
        await screen.findByText(/aprovação financeira realizada/i);
        screen.getAllByLabelText(LABEL).forEach(el => expect(el).toBeDisabled());
    });
});

describe('OrderVisitAssetMaterials - rodapé da visita', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockShowCosts = true;
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getProviderCompanyByOvAssetId.mockResolvedValue('2');
        svc.getOrderVisitAssetMaterials.mockResolvedValue([{ id: '4', materialDescription: 'Cabo', amount: 1, valueUnit: 7, discount: 1, valueTotal: 7 }]);
        svc.getOrderVisitAssetById.mockResolvedValue({ id: '3', ovId: '9' });
        svc.getOrderVisitById.mockResolvedValue({ id: 9, ov_assets_amount: 6 });
        svc.getOrderVisitVehicles.mockResolvedValue([{ id: '1' }]);
        svc.getOrderVisitServices.mockResolvedValue([]);
    });

    it('mostra a navegação da visita, o total no topo e leva à aba escolhida', async () => {
        const onTab = jest.fn();
        const onBack = jest.fn();
        render(<UiVersionProvider><OrderVisitAssetMaterials ovAssetId="3" onBack={onBack} onVisitTab={onTab} /></UiVersionProvider>);
        await screen.findAllByText('Cabo');
        expect(screen.getByRole('heading', { name: 'Materiais neste ativo (1)' })).toBeInTheDocument();
        await userEvent.click(await screen.findByRole('button', { name: /serviços/i }));
        expect(onTab).toHaveBeenCalledWith('services');
        await userEvent.click(screen.getByRole('button', { name: /voltar/i }));
        expect(onBack).toHaveBeenCalled();
    });
});
