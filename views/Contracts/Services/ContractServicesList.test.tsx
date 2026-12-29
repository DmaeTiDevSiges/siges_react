import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData = {
    getContractAdFactors: jest.fn(async () => ({ services: 1, materials: 1, km: 1 })),
    getContractServices: jest.fn(),
    getServices: jest.fn(async () => []),
    updateContractService: jest.fn(async (..._args: unknown[]) => {}),
};
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));
jest.mock('../../../components/contracts/AddContractServiceModal', () => ({ AddContractServiceModal: () => null }));
jest.mock('../../../components/reports/ContractServicesPDFButton', () => ({ ContractServicesPDFButton: () => null }));

import { ContractServicesList } from './ContractServicesList';

const edit = async () => {
    render(<ContractServicesList contract={{ id: '12' }} />);
    fireEvent.click(await screen.findByText('Solda'));
    fireEvent.change(screen.getByDisplayValue('10,00'), { target: { value: '25,00' } });
};

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getContractServices.mockResolvedValue([{
        id: '7', contractId: '12', serviceId: '3', serviceCode: '1.1', serviceDescription: 'Solda', serviceUnit: 'H',
        valueUnit: 10, discount: 1, amount: 2, valueTotal: 20,
    }]);
});

it('fechar sem salvar mantém na lista o valor gravado', async () => {
    await edit();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('R$ 10,00')).toBeInTheDocument();
    expect(mockData.updateContractService).not.toHaveBeenCalled();
});

it('salvar grava valores e total e atualiza a lista', async () => {
    await edit();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mockData.updateContractService).toHaveBeenCalledWith('7', { valueUnit: 25, amount: 2, valueTotal: 50 });
    expect(screen.getByText('R$ 25,00')).toBeInTheDocument();
});
