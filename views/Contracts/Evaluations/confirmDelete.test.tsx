import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const mockData = {
    getEvaluationRequirements: jest.fn(), deleteEvaluationRequirement: jest.fn(),
    getContractEvaluationRequirements: jest.fn(), removeEvaluationFromContract: jest.fn(),
    getContractServices: jest.fn(), deleteContractService: jest.fn(), getContractAdFactors: jest.fn(), getServices: jest.fn(),
};
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false, hideValues: false }) }));
jest.mock('../../../components/contracts/AddContractServiceModal', () => ({ AddContractServiceModal: () => null }));
jest.mock('../../../components/reports/ContractServicesPDFButton', () => ({ ContractServicesPDFButton: () => null }));
jest.mock('sonner', () => ({ toast: mockToast }));

import { ContractServicesList } from '../Services/ContractServicesList';
import { EvaluationRequirementsScreen } from '../../Settings/Evaluations/EvaluationRequirementsScreen';
import { ContractEvaluationsTab } from './ContractEvaluationsTab';
import { EvaluationRequirementsList } from './EvaluationRequirementsList';

const nativeConfirm = jest.fn();
beforeEach(() => {
    jest.clearAllMocks();
    window.confirm = nativeConfirm;
    mockData.getEvaluationRequirements.mockResolvedValue([{ id: '1', description: 'Usa EPI', code: 'E1', isAvailable: true }]);
    mockData.getContractEvaluationRequirements.mockResolvedValue([{ id: '5', evaluationId: '1', evaluationDescription: 'Usa EPI', weight: -1, isAvailable: true }]);
    mockData.getContractServices.mockResolvedValue([{ id: '7', serviceId: '3', serviceDescription: 'Solda', serviceCode: 'S1', valueUnit: 10, discount: 1, amount: 1, valueTotal: 10, isAvailable: true }]);
    mockData.getContractAdFactors.mockResolvedValue({ services: 1 });
    mockData.getServices.mockResolvedValue([]);
    mockData.deleteEvaluationRequirement.mockResolvedValue(true);
    mockData.removeEvaluationFromContract.mockResolvedValue(true);
    mockData.deleteContractService.mockResolvedValue(undefined);
});

const cases = [
    { name: 'lista de requisitos', ui: () => <EvaluationRequirementsList />, remove: mockData.deleteEvaluationRequirement, id: '1', opens: null, button: 'Excluir requisito', dialog: 'Excluir requisito', confirm: 'Excluir' },
    { name: 'tela de requisitos', ui: () => <EvaluationRequirementsScreen onBack={() => {}} />, remove: mockData.deleteEvaluationRequirement, id: '1', opens: null, button: 'Excluir requisito', dialog: 'Excluir requisito', confirm: 'Excluir' },
    { name: 'avaliações do contrato', ui: () => <ContractEvaluationsTab contractId="9" />, remove: mockData.removeEvaluationFromContract, id: '5', opens: 'Usa EPI', button: 'Excluir requisito', dialog: 'Remover requisito do contrato', confirm: 'Remover' },
    { name: 'serviços do contrato', ui: () => <ContractServicesList contract={{ id: '9' }} />, remove: mockData.deleteContractService, id: '7', opens: 'Solda', button: 'Excluir serviço', dialog: 'Remover serviço do contrato', confirm: 'Remover' },
];

describe.each(cases)('$name', ({ ui, remove, id, opens, button, dialog, confirm }) => {
    const openDialog = async () => {
        render(ui());
        if (opens) fireEvent.click(await screen.findByText(opens));
        fireEvent.click(await screen.findByRole('button', { name: button }));
        return within(screen.getByRole('dialog', { name: dialog }));
    };

    it('só exclui depois de confirmar na janela do app', async () => {
        const modal = await openDialog();
        expect(nativeConfirm).not.toHaveBeenCalled();
        expect(remove).not.toHaveBeenCalled();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(remove).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledWith(id);
    });

    it('cancelar não exclui', async () => {
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: 'Cancelar' }));
        expect(screen.queryByRole('dialog', { name: dialog })).toBeNull();
        expect(remove).not.toHaveBeenCalled();
    });

    it('falha avisa o erro e mantém a janela aberta', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        if (remove === mockData.deleteContractService) remove.mockRejectedValue(new Error('x'));
        else remove.mockResolvedValue(false);
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledTimes(1));
        expect(mockToast.success).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog', { name: dialog })).toBeInTheDocument();
    });
});
