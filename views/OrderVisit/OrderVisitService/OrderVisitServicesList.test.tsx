import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../services/core/queryClient';
import { OrderVisitServicesList } from './OrderVisitServicesList';
import { dataService } from '../../../services/dataService';
import { toast } from 'sonner';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getOrderVisitServices: jest.fn(),
        getCurrentUser: jest.fn(),
        getContractServices: jest.fn(),
        getOrderVisitById: jest.fn(),
        getContractAdFactors: jest.fn(),
        addServiceToOrderVisit: jest.fn(),
        updateOrderVisitService: jest.fn(),
        removeServiceFromOrderVisit: jest.fn(),
    },
}));
jest.mock('../../../contexts/AuthContext', () => ({ useOptionalAuth: () => null, useAuth: () => ({ currentUser: { id: '1' } }) }));
let mockV2 = false;
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2, hideValues: false }) }));
let mockCanCosts = true;
jest.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => mockCanCosts }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));

// A suíte completa roda sob carga: o padrão de 5 s estoura em telas com busca.
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;

const tapAdd = async () => {
    render(<QueryClientProvider client={createQueryClient()}><OrderVisitServicesList visitId="9" contractId="7" /></QueryClientProvider>);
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

    it('serviço já na visita pode ser incluído de novo', async () => {
        svc.getOrderVisitServices.mockResolvedValue([{ id: '4', serviceId: '50', amount: 1, valueUnit: 100, discount: 1, serviceDescription: 'Limpeza' }]);
        render(<QueryClientProvider client={createQueryClient()}><OrderVisitServicesList visitId="9" contractId="7" /></QueryClientProvider>);
        await userEvent.type(await screen.findByRole('textbox', { name: 'Buscar serviço do contrato' }), 'limp');
        expect(await screen.findByText('Na visita')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Adicionar de novo Limpeza' }));
        await waitFor(() => expect(svc.addServiceToOrderVisit).toHaveBeenCalledTimes(1));
    });
});

describe('OrderVisitServicesList - aprovação financeira', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getOrderVisitServices.mockResolvedValue([{ id: '4', serviceId: '50', amount: 1, valueUnit: 10, discount: 1, serviceDescription: 'Limpeza' }]);
    });

    it('custos aprovados: somente leitura, com aviso', async () => {
        render(<QueryClientProvider client={createQueryClient()}><OrderVisitServicesList visitId="9" contractId="7" costsApproved /></QueryClientProvider>);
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
        render(<QueryClientProvider client={createQueryClient()}><OrderVisitServicesList visitId="9" contractId="7" /></QueryClientProvider>);
        expect(await screen.findByLabelText('Vlr. unit.')).toBeDisabled();
        expect(screen.getByLabelText('Ajuste')).toBeDisabled();
        expect(screen.getByLabelText('Ajuste')).toHaveValue('0,9000');
        expect(screen.getByLabelText('Quantidade')).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Remover Limpeza' })).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: /buscar|serviço/i })).toBeInTheDocument();
    });
});

describe('OrderVisitServicesList - lista do contrato (visual novo)', () => {
    const contractService = (id: string, serviceDescription: string) => ({ id, serviceId: `${id}0`, valueUnit: 100, serviceUnit: 'h', serviceDescription });
    const added = { id: '4', serviceId: '50', amount: 1, valueUnit: 100, discount: 1, valueTotal: 100, serviceDescription: 'Limpeza' };
    const renderList = () => render(<QueryClientProvider client={createQueryClient()}><OrderVisitServicesList visitId="9" contractId="7" /></QueryClientProvider>);

    beforeEach(() => {
        jest.clearAllMocks();
        mockV2 = true;
        svc.getOrderVisitServices.mockResolvedValue([]);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getContractServices.mockResolvedValue([contractService('5', 'Limpeza'), contractService('6', 'Pintura')]);
        svc.getOrderVisitById.mockResolvedValue({ id: 9, o_contract_id: 7 });
        svc.getContractAdFactors.mockResolvedValue({ services: 0.9, materials: 1, km: 1 });
        svc.addServiceToOrderVisit.mockResolvedValue(undefined);
        svc.removeServiceFromOrderVisit.mockResolvedValue(undefined);
    });
    afterAll(() => { mockV2 = false; });

    it('mostra os serviços sem digitar; poucos itens, sem filtro', async () => {
        renderList();
        expect(await screen.findByRole('button', { name: /^Adicionar Limpeza, .*100,00 por h$/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Adicionar Pintura/ })).toBeInTheDocument();
        expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('tocar na linha inclui, marca "Na visita" e permite desfazer', async () => {
        renderList();
        const row = await screen.findByRole('button', { name: /^Adicionar Limpeza/ });
        svc.getOrderVisitServices.mockResolvedValue([added]);
        await userEvent.click(row);
        expect(await screen.findByText('Na visita')).toBeInTheDocument();
        expect(svc.addServiceToOrderVisit).toHaveBeenCalledWith('9', '5', '1', 1, { discount: 0.9 });
        expect(screen.queryByRole('button', { name: /^Adicionar Limpeza/ })).toBeNull();

        const [message, options] = (toast.success as jest.Mock).mock.calls[0];
        expect(message).toBe('Serviço adicionado');
        expect(options.action.label).toBe('Desfazer');
        options.action.onClick();
        expect(await screen.findByRole('button', { name: /^Adicionar Limpeza/ })).toBeInTheDocument();
        expect(svc.removeServiceFromOrderVisit).toHaveBeenCalledWith('4');
    });

    it('repetir é permitido: mostra 2× e desfazer tira só o que acabou de entrar', async () => {
        svc.getOrderVisitServices.mockResolvedValue([added]);
        renderList();
        const row = await screen.findByRole('button', { name: /^Adicionar de novo Limpeza/ });
        svc.getOrderVisitServices.mockResolvedValue([added, { ...added, id: '8' }]);
        await userEvent.click(row);
        expect(await screen.findByText('Na visita 2×')).toBeInTheDocument();
        (toast.success as jest.Mock).mock.calls[0][1].action.onClick();
        await waitFor(() => expect(svc.removeServiceFromOrderVisit).toHaveBeenCalledWith('8'));
        expect(svc.removeServiceFromOrderVisit).toHaveBeenCalledTimes(1);
        expect(await screen.findByText('Na visita')).toBeInTheDocument();
    });

    it('aviso do ajuste só quando há desconto ou acréscimo', async () => {
        svc.getOrderVisitServices.mockResolvedValue([added, { ...added, id: '8', discount: 0.9 }]);
        renderList();
        expect(await screen.findByText('Desconto 10%')).toBeInTheDocument();
        expect(screen.queryByText('Sem ajuste')).toBeNull();
    });

    it('com muitos serviços, filtra sem acento', async () => {
        svc.getContractServices.mockResolvedValue(['Limpeza', 'Pintura', 'Solda', 'Elétrica', 'Poda', 'Frete'].map((d, i) => contractService(String(i + 1), d)));
        renderList();
        await userEvent.type(await screen.findByRole('textbox', { name: 'Filtrar serviços do contrato' }), 'eletr');
        expect(screen.getAllByRole('button', { name: /^Adicionar/ })).toHaveLength(1);
        expect(screen.getByRole('button', { name: /^Adicionar Elétrica/ })).toBeInTheDocument();
    });

    it('falha ao carregar: oferece tentar de novo', async () => {
        const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        svc.getContractServices.mockRejectedValueOnce(new Error('rede'));
        renderList();
        await userEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }));
        expect(await screen.findByRole('button', { name: /^Adicionar Limpeza/ })).toBeInTheDocument();
        quiet.mockRestore();
    });
});
