import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';
import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { SuppliersList } from '../../views/Settings/Materials/Invoices/SuppliersList';
import { dataService } from '../../services/dataService';

jest.mock('../../services/dataService', () => ({ dataService: { getMyPurchaseFlow: jest.fn(), getSuppliers: jest.fn().mockResolvedValue([]) } }));
let mockAllowed = true;
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (k: string) => k !== 'materials_invoices' || mockAllowed, canSearch: () => true, canCreate: () => true, canEdit: () => true, canDelete: () => true }),
}));
jest.mock('./useBottomNavHeight', () => ({ useBottomNavHeight: () => undefined }));
jest.setTimeout(20000);

const flow = dataService.getMyPurchaseFlow as jest.Mock;
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);
const sidebar = (onNavigate = jest.fn()) => {
    wrap(<Sidebar onManagementSelect={jest.fn()} onNavigate={onNavigate} activeTab="dashboard" isCollapsed={false} onToggleCollapse={jest.fn()} />);
    return onNavigate;
};

beforeEach(() => { jest.clearAllMocks(); mockAllowed = true; flow.mockResolvedValue('direct'); });

describe('menu Fornecedores', () => {
    it('menu lateral não tem o item', async () => {
        sidebar();
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(screen.queryByText('Fornecedores')).not.toBeInTheDocument();
    });

    it('menu inferior do celular também tem o item', async () => {
        const setActiveTab = jest.fn();
        wrap(<BottomNav onManagementSelect={jest.fn()} activeTab="dashboard" setActiveTab={setActiveTab} />);
        // A busca por papel é lenta no jsdom: o prazo padrão (1 s) não basta em máquina carregada.
        await userEvent.click(await screen.findByRole('button', { name: /fornecedores/i }, { timeout: 8000 }));
        expect(setActiveTab).toHaveBeenCalledWith('material-suppliers');
    });

    it('compra com autorização não mostra', async () => {
        flow.mockResolvedValue('approval');
        wrap(<BottomNav onManagementSelect={jest.fn()} activeTab="dashboard" setActiveTab={jest.fn()} />);
        await waitFor(() => expect(flow).toHaveBeenCalled());
        expect(screen.queryByText('Fornecedores')).not.toBeInTheDocument();
    });

    it('sem permissão não mostra, nem abre a tela pelo endereço', async () => {
        mockAllowed = false;
        wrap(<BottomNav onManagementSelect={jest.fn()} activeTab="dashboard" setActiveTab={jest.fn()} />);
        expect(screen.queryByText('Fornecedores')).not.toBeInTheDocument();
        wrap(<SuppliersList onBack={jest.fn()} />);
        expect(screen.getByText(/sem permissão/i)).toBeInTheDocument();
        expect(dataService.getSuppliers).not.toHaveBeenCalled();
    });
});
