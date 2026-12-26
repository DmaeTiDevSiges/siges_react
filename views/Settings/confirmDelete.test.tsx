import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const mockData: Record<string, jest.Mock> = {
    getAllRoutesAdmin: jest.fn(), deleteRoute: jest.fn(),
    getLoansChecklists: jest.fn(), getAssetTypes: jest.fn(), getLoansChecklistAssetTypes: jest.fn(), isLoansChecklistInUse: jest.fn(), deleteLoansChecklist: jest.fn(),
    getChecklistTypesByAssetType: jest.fn(), deleteChecklistType: jest.fn(),
    getCompanyProfiles: jest.fn(), getAllRoutesForCompanyAdmin: jest.fn(), getProfilePermissions: jest.fn(), getUsers: jest.fn(), deleteCompanyProfile: jest.fn(),
    listAppTips: jest.fn(), deleteAppTip: jest.fn(),
    getTechnicalManualFiles: jest.fn(), deleteTechnicalManualFile: jest.fn(),
    getVehicleCostTypes: jest.fn(), deleteVehicleCostType: jest.fn(),
    getTypeAttributeConfigs: jest.fn(), unlinkAttributeFromType: jest.fn(),
    getAssetsAvailableIntegrations: jest.fn(), deleteAssetsAvailableIntegration: jest.fn(),
    getAssetsAvailableIntegrationMappings: jest.fn(), deleteAssetsAvailableIntegrationMapping: jest.fn(),
    getAssetComponents: jest.fn(), removeComponentFromAsset: jest.fn(),
};
const mockGroups = { getGroups: jest.fn(), getOptionsByGroup: jest.fn(), deleteGroup: jest.fn(), deleteOption: jest.fn() };
const mockAi = { listKnowledge: jest.fn(), deleteKnowledge: jest.fn() };
const mockToast = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
// Métodos que não importam aqui respondem lista vazia.
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_target, name: string) => mockData[name] ?? (name.startsWith('getPublic') ? () => '' : async () => []) }),
}));
jest.mock('../../services/ai/aiService', () => ({ aiService: mockAi }));
jest.mock('../../services/assets/assetAttributeGroupsService', () => ({ assetAttributeGroupsService: mockGroups }));
jest.mock('../../services/ai/manualRagService', () => ({ manualRagService: { getFileChunkCount: async () => 0, deleteFileIndex: async () => undefined }, isGeminiConfigured: () => false }));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false, hideValues: false }) }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => true, canEdit: () => true, canCreate: () => true, canDelete: () => true, loading: false }),
}));
// Geradores de PDF são módulos que o Jest não lê.
jest.mock('@react-pdf/renderer', () => ({ StyleSheet: { create: (styles: unknown) => styles }, Font: { register: () => {}, registerHyphenationCallback: () => {} } }));
jest.mock('sonner', () => ({ toast: mockToast }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Asset, TechnicalManual, User } from '../../types';
import { AssetDetails } from '../Assets/AssetView';
import { AIKnowledgeAdmin } from './AI/AIKnowledgeAdmin';
import { AssetLoanChecklistTypesList } from './Assets/AssetLoanChecklists/AssetLoanChecklistTypesList';
import { AppTipsList } from './AppTips/AppTipsList';
import { AssetAttributesBrandsScreen } from './Assets/AssetTypeAttributes/AssetAttributesBrandsScreen';
import { AssetTypeAttributesScreen } from './Assets/AssetTypeAttributes/AssetTypeAttributesScreen';
import { TechnicalManualDetails } from './Assets/TechnicalManuals/TechnicalManualDetails';
import { ExternalApiIntegrations } from './ExternalApis/ExternalApiIntegrations';
import { VehicleCostTypesList } from './VehicleCostTypes/VehicleCostTypesList';
import { LoansChecklistsList } from './Assets/AssetLoanChecklists/LoansChecklistsList';
import { RouteManagementScreen } from './Security/RouteManagement';
import { ProfilesList } from '../Users/ProfilesList';
import { ProfilePermissionsScreen } from './Users/ProfilePermissionsScreen';

const nativeConfirm = jest.fn();
beforeEach(() => {
    jest.clearAllMocks();
    window.confirm = nativeConfirm;
    mockData.getAllRoutesAdmin.mockResolvedValue([{ id: '1', description: 'Painel', routeKey: 'painel', routePath: '/painel', orderIndex: 1, isAvailable: true }]);
    mockData.getLoansChecklists.mockResolvedValue([{ id: '2', description: 'Cabo de força', sortOrder: 1 }]);
    mockData.getAssetTypes.mockResolvedValue([{ id: '8', code: 'BOM', description: 'Bomba' }]);
    mockData.getLoansChecklistAssetTypes.mockResolvedValue([]);
    mockData.isLoansChecklistInUse.mockResolvedValue(false);
    mockData.getChecklistTypesByAssetType.mockResolvedValue([{ id: '3', itemDescription: 'Maleta', sortOrder: 1 }]);
    mockData.getCompanyProfiles.mockResolvedValue([{ id: '4', description: 'Operador' }]);
    mockData.getAllRoutesForCompanyAdmin.mockResolvedValue([]);
    mockData.getProfilePermissions.mockResolvedValue([]);
    mockData.getUsers.mockResolvedValue([]);
    mockData.getAssetComponents.mockResolvedValue([{ id: '6', assetId: '9', materialId: '1', amount: 1, isOriginal: true, materialDescription: 'Rolamento' }]);
    mockData.listAppTips.mockResolvedValue({ tips: [{ id: '10', title: 'Use o filtro', content: 'x', isActive: true, targetMode: 'all' }], total: 1 });
    mockData.getTechnicalManualFiles.mockResolvedValue([{ id: '11', tmId: '1', docFilePath: 'https://r2', docFileName: 'bomba.pdf', fileType: 'pdf' }]);
    mockData.getVehicleCostTypes.mockResolvedValue([{ id: '12', description: 'Pedágio', code: 'TOLL', isAvailable: true }]);
    mockData.getTypeAttributeConfigs.mockResolvedValue([{ id: '20', attributeId: '21', fieldKey: 'pot', label: 'Potência', dataType: 'number', isRequired: false, orderIndex: 1, colSpan: 6, isAvailable: true }]);
    mockData.getAssetsAvailableIntegrations.mockResolvedValue([{ id: 30, name: 'API Telemetria', providerCode: 'tele', isActive: true }]);
    mockData.getAssetsAvailableIntegrationMappings.mockResolvedValue([{ id: 31, externalId: 'EST-1', unitAssetTagId: 1, isActive: true }]);
    mockGroups.getGroups.mockResolvedValue([{ id: '13', group: 'Marcas' }]);
    mockGroups.getOptionsByGroup.mockResolvedValue([{ id: '14', group: 'ABS' }]);
    mockAi.listKnowledge.mockResolvedValue([{ id: '5', source_type: 'manual', content: 'Texto do manual', created_at: '2026-12-01' }]);
});

const click = async (name: string | RegExp) => { fireEvent.click(await screen.findByRole('button', { name })); };
const cases = [
    { name: 'rotas', ui: () => <RouteManagementScreen />, remove: mockData.deleteRoute, id: '1', item: 'Painel', dialog: 'Excluir rota', confirm: 'Excluir', open: () => click('Excluir') },
    { name: 'itens de checklist', ui: () => <LoansChecklistsList onSelect={() => {}} onAdd={() => {}} />, remove: mockData.deleteLoansChecklist, id: '2', item: 'Cabo de força', dialog: 'Excluir item de checklist', confirm: 'Excluir', open: () => click('Excluir checklist') },
    { name: 'checklist por tipo de ativo', ui: () => <AssetLoanChecklistTypesList onSelect={() => {}} onAdd={() => {}} />, remove: mockData.deleteChecklistType, id: '3', item: 'Maleta', dialog: 'Remover item do tipo de ativo', confirm: 'Remover', open: () => click('Excluir tipo de checklist') },
    {
        name: 'perfis', ui: () => <ProfilePermissionsScreen currentUser={{ id: '1', companyId: '7' } as User} />, remove: mockData.deleteCompanyProfile, id: '4', item: 'Operador', dialog: 'Excluir perfil', confirm: 'Excluir',
        open: async () => {
            fireEvent.click(await screen.findByLabelText('Perfil'));
            fireEvent.click(await screen.findByText('Operador', { selector: 'span' }));
            await click(/Excluir Perfil/);
        },
    },
    { name: 'perfis da empresa', ui: () => <ProfilesList companyId="7" />, remove: mockData.deleteCompanyProfile, id: '4', item: 'Operador', dialog: 'Excluir perfil', confirm: 'Excluir', open: () => click('Excluir') },
    { name: 'conhecimento da IA', ui: () => <AIKnowledgeAdmin onBack={() => {}} />, remove: mockAi.deleteKnowledge, id: '5', item: 'Texto do manual', dialog: 'Excluir conhecimento', confirm: 'Excluir', open: () => click('Excluir conhecimento') },
    { name: 'dicas do app', ui: () => <AppTipsList />, remove: mockData.deleteAppTip, id: '10', item: 'Use o filtro', dialog: 'Excluir dica', confirm: 'Excluir', open: () => click('Excluir dica') },
    { name: 'arquivos do manual técnico', ui: () => <TechnicalManualDetails manual={{ id: '1', description: 'Manual' } as TechnicalManual} onEdit={() => {}} onDelete={() => {}} />, remove: mockData.deleteTechnicalManualFile, id: '11', item: 'bomba.pdf', dialog: 'Excluir arquivo', confirm: 'Excluir', open: () => click('Excluir arquivo') },
    { name: 'tipos de custo veicular', ui: () => <VehicleCostTypesList />, remove: mockData.deleteVehicleCostType, id: '12', item: /"Pedágio"/, dialog: 'Excluir Tipo de Custo', confirm: 'EXCLUIR', open: () => click('Excluir') },
    { name: 'grupos de atributos', ui: () => <AssetAttributesBrandsScreen />, remove: mockGroups.deleteGroup, id: '13', item: 'Marcas', dialog: 'Remover Grupo', confirm: 'EXCLUIR', open: () => click('Excluir grupo') },
    {
        name: 'opções de atributos', ui: () => <AssetAttributesBrandsScreen />, remove: mockGroups.deleteOption, id: '14', item: 'ABS', dialog: 'Remover Opção', confirm: 'EXCLUIR',
        open: async () => {
            fireEvent.click(await screen.findByText('Marcas'));
            await click('Excluir opção');
        },
    },
    {
        name: 'atributos do tipo de ativo', ui: () => <AssetTypeAttributesScreen />, remove: mockData.unlinkAttributeFromType, id: ['8', '21'], item: 'Potência', dialog: 'Remover Atributo', confirm: 'Remover',
        open: async () => {
            fireEvent.click(await screen.findByText('Bomba'));
            await click('Remover atributo');
        },
    },
    {
        name: 'mapeamentos de API', ui: () => <ExternalApiIntegrations />, remove: mockData.deleteAssetsAvailableIntegrationMapping, id: 31, item: 'EST-1', dialog: 'Excluir mapeamento', confirm: 'EXCLUIR',
        open: async () => {
            await click('Mapeamentos e logs');
            await click('Excluir');
        },
    },
    {
        name: 'APIs externas', ui: () => <ExternalApiIntegrations />, remove: mockData.deleteAssetsAvailableIntegration, id: 30, item: 'API Telemetria', dialog: 'Excluir API', confirm: 'EXCLUIR',
        open: async () => {
            fireEvent.click(await screen.findByText('API Telemetria'));
            await click(/Excluir$/);
        },
    },
    {
        name: 'componentes do ativo', ui: () => <AssetDetails asset={{ id: '9', code: 'B1', description: 'Bomba 1' } as Asset} onBack={() => {}} onEdit={() => {}} />, remove: mockData.removeComponentFromAsset, id: '6', item: 'Rolamento', dialog: 'Remover componente', confirm: 'Remover',
        open: async () => {
            fireEvent.click(await screen.findByRole('tab', { name: /Componentes/ }));
            await click('Remover componente');
        },
    },
];

describe.each(cases)('$name', ({ ui, remove, id, item, dialog, confirm, open }) => {
    const openDialog = async () => {
        render(<QueryClientProvider client={new QueryClient()}>{ui()}</QueryClientProvider>);
        await open();
        return within(screen.getByRole('dialog', { name: dialog }));
    };

    it('mostra o item e só exclui depois de confirmar', async () => {
        remove.mockResolvedValue(undefined);
        const modal = await openDialog();
        expect(modal.getByText(item)).toBeInTheDocument();
        expect(nativeConfirm).not.toHaveBeenCalled();
        expect(remove).not.toHaveBeenCalled();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        await waitFor(() => expect(mockToast.success).toHaveBeenCalledTimes(1));
        expect(remove).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledWith(...[id].flat());
    });

    it('cancelar não exclui', async () => {
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: /^cancelar$/i }));
        expect(screen.queryByRole('dialog', { name: dialog })).toBeNull();
        expect(remove).not.toHaveBeenCalled();
    });

    it('falha avisa o erro e mantém a janela aberta', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        remove.mockRejectedValue(new Error('x'));
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledTimes(1));
        expect(mockToast.success).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog', { name: dialog })).toBeInTheDocument();
    });
});
