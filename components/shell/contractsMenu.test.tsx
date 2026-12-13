import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sidebar } from './Sidebar';

jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => false, canSearch: () => false, canCreate: () => false, canEdit: () => false, canDelete: () => false }),
}));
jest.mock('../../services/dataService', () => ({ dataService: { getMyPurchaseFlow: jest.fn().mockResolvedValue('direct') } }));
jest.setTimeout(20000);

const renderSidebar = (isAdminSuper: boolean, onNavigate = jest.fn()) => {
    render(<Sidebar onNavigate={onNavigate} activeTab="dashboard" isCollapsed={false} onToggleCollapse={jest.fn()} isAdminSuper={isAdminSuper} />);
    return onNavigate;
};

describe('menu lateral: Contratos', () => {
    it('admin super vê "Contratos" e ele abre a lista de contratos', async () => {
        const onNavigate = renderSidebar(true);
        await userEvent.click(await screen.findByText('Contratos'));
        expect(onNavigate).toHaveBeenCalledWith('contracts');
    });

    it('quem não é admin super não vê "Contratos"', () => {
        renderSidebar(false);
        expect(screen.queryByText('Contratos')).not.toBeInTheDocument();
    });
});
