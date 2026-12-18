import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../services/core/queryClient';
import { UiVersionProvider } from '../../../contexts/UiVersionContext';
import { OrderVisitServicesList } from './OrderVisitServicesList';
import { dataService } from '../../../services/dataService';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getOrderVisitServices: jest.fn(),
        getCurrentUser: jest.fn(),
        getContractServices: jest.fn(),
        getOrderVisitById: jest.fn(),
        getContractAdFactors: jest.fn(),
        addServiceToOrderVisit: jest.fn(),
        updateOrderVisitService: jest.fn(),
    },
}));
jest.mock('../../../contexts/AuthContext', () => ({ useOptionalAuth: () => null, useAuth: () => ({ currentUser: { id: '1' } }) }));
let mockCanCosts = true;
jest.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => mockCanCosts }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));

// A suíte completa roda sob carga: o padrão de 5 s estoura em telas com busca.
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;

const tapAdd = async () => {
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><OrderVisitServicesList visitId="9" contractId="7" /></UiVersionProvider></QueryClientProvider>);
    await userEvent.type(await screen.findByRole('textbox'), 'limp');
    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar Limpeza' }));
};

describe('OrderVisitServicesList - A/D no lançamento', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getOrderVisitServices.mockResolvedValue([]);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getContractServices.mockResolvedValue([{ id: '5', serviceId: '50', valueUnit: 100, serviceDescription: 'Limpeza' }]);
        svc.getOrderVisitById.mockResolvedValue({ id: 9, o_contract_id: 7 });
        svc.getContractAdFactors.mockResolvedValue({ services: 0.9, materials: 1, km: 1 });
        svc.addServiceToOrderVisit.mockResolvedValue(undefined);
    });

    it('inclui direto, sem janela, com o A/D do contrato', async () => {
        await tapAdd();
        await waitFor(() => expect(svc.addServiceToOrderVisit).toHaveBeenCalledWith('9', '5', '1', 1, { discount: 0.9 }));
        expect(screen.queryByRole('button', { name: /^incluir$/i })).not.toBeInTheDocument();
    });

    it('sem o padrão disponível inclui com o A/D do serviço do contrato', async () => {
        svc.getContractAdFactors.mockRejectedValue(new Error('offline'));
        await tapAdd();
        await waitFor(() => expect(svc.addServiceToOrderVisit).toHaveBeenCalledWith('9', '5', '1', 1, { discount: undefined }));
    });
});

describe('OrderVisitServicesList - aprovação financeira', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getOrderVisitServices.mockResolvedValue([{ id: '4', serviceId: '50', amount: 1, valueUnit: 10, discount: 1, serviceDescription: 'Limpeza' }]);
    });

    it('custos aprovados: somente leitura, com aviso', async () => {
        render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><OrderVisitServicesList visitId="9" contractId="7" costsApproved /></UiVersionProvider></QueryClientProvider>);
        expect(await screen.findByText(/aprovação financeira realizada/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover Limpeza' })).not.toBeInTheDocument();
        screen.getAllByRole('textbox').forEach(el => expect(el).toBeDisabled());
    });
});

describe('OrderVisitServicesList - sem permissão de custos', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockCanCosts = false;
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getOrderVisitServices.mockResolvedValue([{ id: '4', serviceId: '50', amount: 2, valueUnit: 10, discount: 0.9, valueTotal: 18, serviceDescription: 'Limpeza' }]);
    });
    afterAll(() => { mockCanCosts = true; });

    it('vê os valores, não altera valor nem A/D; quantidade, inclusão e exclusão seguem', async () => {
        render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><OrderVisitServicesList visitId="9" contractId="7" /></UiVersionProvider></QueryClientProvider>);
        expect(await screen.findByLabelText('Vlr. unit.')).toBeDisabled();
        expect(screen.getByLabelText('A / D (fator)')).toBeDisabled();
        expect(screen.getByLabelText('A / D (fator)')).toHaveValue('0,9000');
        expect(screen.getByLabelText('Quantidade')).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Remover Limpeza' })).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: /buscar|serviço/i })).toBeInTheDocument();
    });
});
