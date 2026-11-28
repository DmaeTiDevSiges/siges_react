import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockSubLocations = jest.fn();
const mockToast = { error: jest.fn() };
jest.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockToast.error(...a), success: jest.fn(), info: jest.fn() } }));
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name: string) => (...a: unknown[]) => {
            if (name === 'getAssetTagSubLocations') return mockSubLocations(...a);
            if (name === 'getPublicImageUrl') return '';
            if (name === 'getAssetTagsByUnit') return Promise.resolve([{ id: '8', description: 'BOMBEAMENTO > GMB 01' }]);
            if (name === 'getMaterialById') return Promise.resolve(null);
            if (name === 'getAssetAttributeValues') return Promise.resolve({});
            return Promise.resolve([]);
        },
    }),
}));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: () => true, canEdit: () => true, canView: () => true }) }));

import { AssetForm } from './AssetForm';

const asset = { id: '1', code: 'MTR-01', description: 'Motor', clientId: '2', unitId: '13', unitAssetTagId: '8' };
const open = () => render(<AssetForm initialAsset={asset as never} onSave={jest.fn()} onCancel={jest.fn()} />);

beforeEach(() => { mockSubLocations.mockReset(); mockToast.error.mockReset(); });

describe('AssetForm — localização', () => {
    it('lista as localizações cadastradas ao editar um ativo com Setor / Posição', async () => {
        mockSubLocations.mockResolvedValue([
            { id: '1', code: 'REC', description: 'Recalque', isAvailable: true },
            { id: '2', code: 'SUC', description: 'Sucção', isAvailable: true },
        ]);
        open();
        await waitFor(() => expect(mockSubLocations).toHaveBeenCalledWith('all'));
        fireEvent.click(screen.getByRole('combobox', { name: /^Localização$/ }));
        expect(await screen.findByRole('option', { name: /REC - Recalque/ })).toBeTruthy();
        expect(screen.getByRole('option', { name: /SUC - Sucção/ })).toBeTruthy();
    });

    it('falha ao carregar avisa na tela, com o motivo', async () => {
        mockSubLocations.mockRejectedValue(new Error('permission denied for table x'));
        open();
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Erro ao carregar localizações: permission denied for table x'));
    });
});
