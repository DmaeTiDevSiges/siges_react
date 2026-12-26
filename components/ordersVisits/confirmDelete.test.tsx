import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const mockData: Record<string, jest.Mock> = {
    getMaintenancePlans: jest.fn(), getMaintenancePlanSections: jest.fn(), getMaintenancePlanSectionActivities: jest.fn(), getMaintenanceChecklistItems: jest.fn(),
    removeChecklistImage: jest.fn(), deleteMaintenanceChecklistItem: jest.fn(),
    deleteOrderVisitSignature: jest.fn(), deleteAssetLoanChecklistImage: jest.fn(),
};
const mockTools = { deleteTool: jest.fn() };
const mockToast = { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() };
// Métodos que não importam aqui respondem lista vazia.
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_target, name: string) => mockData[name] ?? (/Url$/.test(name) ? () => 'https://r2/a.webp' : async () => []) }),
}));
jest.mock('../../services/tools/toolsService', () => ({ toolsService: new Proxy({}, { get: (_target, name: string) => (mockTools as Record<string, jest.Mock>)[name] ?? (async () => null) }) }));
jest.mock('../../services/media/r2Service', () => ({ r2Service: {} }));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1' } }) }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false, hideValues: false }) }));
jest.mock('../ui/ImageEditorModal', () => ({ ImageEditorModal: () => null }));
jest.mock('../ui/SignaturePad', () => ({ SignaturePad: () => null }));
jest.mock('sonner', () => ({ toast: mockToast }));

import type { AssetLoanChecklistImage, OrderVisit, Tool, User } from '../../types';
import { AssetLoanChecklistImageViewer } from '../assetLoans/AssetLoanChecklistImageViewer';
import { ToolForm } from '../tools/ToolForm';
import { MaintenanceChecklistView } from './ordersVisitsAssets/MaintenanceChecklistView';
import { SignatureSection } from './SignatureSection';

const response = (extra = {}) => ({ id: '1', activityId: '5', orderVisitAssetId: '9', maintenancePlanId: '3', status: 'OK', imgFilesNames: ['a.webp'], ...extra });
beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    window.matchMedia = jest.fn(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() })) as never;
    mockData.getMaintenancePlans.mockResolvedValue([{ id: '3', description: 'Plano' }]);
    mockData.getMaintenancePlanSections.mockResolvedValue([{ id: '4', description: 'Seção' }]);
    mockData.getMaintenancePlanSectionActivities.mockResolvedValue([{ id: '6', maintenancePlanSectionId: '4', activityId: '5', activityDescription: 'Trocar filtro' }]);
    mockData.getMaintenanceChecklistItems.mockResolvedValue([response()]);
});

const checklist = () => <MaintenanceChecklistView ovAssetId="9" userId="1" initialPlanId="3" />;
const cases = [
    { name: 'foto do checklist', ui: checklist, button: 'Remover foto', remove: mockData.removeChecklistImage, args: ['9', '3', '5', 'a.webp', '1'], dialog: 'Remover foto', confirm: 'Remover', keepsOpen: false },
    { name: 'marcações do item com foto', ui: checklist, button: 'Limpar marcações', remove: mockData.deleteMaintenanceChecklistItem, args: ['9', '3', '5'], dialog: 'Limpar marcações', confirm: 'Limpar', keepsOpen: false },
    { name: 'assinatura da visita', ui: () => <SignatureSection visit={{ id: '70', ovTeamLeadId: '1', ovSignatureLeaderName: 'a', ovSignatureLeaderPath: 'p', ovSignatureLeaderAt: '2026-12-01T08:00:00' } as OrderVisit} currentUser={{ id: '1' } as User} onRefresh={() => {}} />, button: 'Excluir assinatura', remove: mockData.deleteOrderVisitSignature, args: ['70', 'leader'], dialog: 'Excluir assinatura', confirm: 'Excluir', keepsOpen: true },
    { name: 'imagem do empréstimo', ui: () => <AssetLoanChecklistImageViewer loanId="1" checklistId="2" images={[{ id: '8', imageUrl: 'https://r2/a.webp' } as AssetLoanChecklistImage]} onImagesChange={() => {}} />, button: 'Remover imagem', remove: mockData.deleteAssetLoanChecklistImage, args: ['8'], dialog: 'Excluir imagem', confirm: 'Excluir', keepsOpen: true },
    { name: 'ferramenta', ui: () => <ToolForm tool={{ id: 7, brand: 'Bosch', model: 'GSB', serial_number: 'S1' } as unknown as Tool} onSave={() => {}} onCancel={() => {}} />, button: /Excluir Ferramenta/, remove: mockTools.deleteTool, args: [7, 1], dialog: 'Excluir ferramenta', confirm: 'Excluir', keepsOpen: true },
];

describe.each(cases)('$name', ({ ui, button, remove, args, dialog, confirm, keepsOpen }) => {
    const openDialog = async () => {
        render(ui());
        fireEvent.click(await screen.findByRole('button', { name: button }));
        return within(screen.getByRole('dialog', { name: dialog }));
    };

    it('só exclui depois de confirmar', async () => {
        remove.mockResolvedValue(response({ imgFilesNames: [] }));
        const modal = await openDialog();
        expect(remove).not.toHaveBeenCalled();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(remove).toHaveBeenCalledWith(...args));
        await waitFor(() => expect(mockToast.success).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: dialog })).toBeNull());
    });

    it('cancelar não exclui', async () => {
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: 'Cancelar' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: dialog })).toBeNull());
        expect(remove).not.toHaveBeenCalled();
    });

    it('na falha avisa uma vez só', async () => {
        remove.mockRejectedValue(new Error('sem rede'));
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledTimes(1));
        if (keepsOpen) expect(screen.getByRole('dialog', { name: dialog })).toBeInTheDocument();
    });
});

it('limpar marcações sem foto nem observação não pergunta', async () => {
    mockData.getMaintenanceChecklistItems.mockResolvedValue([response({ imgFilesNames: [] })]);
    render(checklist());
    fireEvent.click(await screen.findByRole('button', { name: 'Limpar marcações' }));
    await waitFor(() => expect(mockData.deleteMaintenanceChecklistItem).toHaveBeenCalledWith('9', '3', '5'));
    expect(screen.queryByRole('dialog')).toBeNull();
});
