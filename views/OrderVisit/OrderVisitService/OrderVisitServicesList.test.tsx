import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

// A suíte completa roda sob carga: o padrão de 5 s estoura em telas com busca.
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;

const openLaunch = async () => {
    render(<UiVersionProvider><OrderVisitServicesList visitId="9" contractId="7" /></UiVersionProvider>);
    await userEvent.type(await screen.findByRole('textbox'), 'limp');
    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar Limpeza' }));
};

describe('OrderVisitServicesList - A/D no lançamento', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getOrderVisitServices.mockResolvedValue([]);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.getContractServices.mockResolvedValue([{ id: '5', serviceId: '50', valueUnit: 100, serviceDescription: 'Limpeza' }]);
        svc.getOrderVisitById.mockResolvedValue({ id: '9', contractId: '7' });
        svc.getContractAdFactors.mockResolvedValue({ services: 0.9, materials: 1, km: 1 });
        svc.addServiceToOrderVisit.mockResolvedValue(undefined);
    });

    it('abre a janela e só inclui ao confirmar, com o A/D sugerido', async () => {
        await openLaunch();
        await waitFor(() => expect(screen.getByLabelText('A / D (fator)')).toHaveValue('0,9'));
        expect(svc.addServiceToOrderVisit).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: /^incluir$/i }));
        await waitFor(() => expect(svc.addServiceToOrderVisit).toHaveBeenCalledWith('9', '5', '1', 1, { discount: 0.9 }));
        await waitFor(() => expect(screen.queryByRole('button', { name: /^incluir$/i })).not.toBeInTheDocument());
    });

    it('cancelar não inclui', async () => {
        await openLaunch();
        await userEvent.click(await screen.findByRole('button', { name: /cancelar|fechar/i }));
        expect(svc.addServiceToOrderVisit).not.toHaveBeenCalled();
    });
});
