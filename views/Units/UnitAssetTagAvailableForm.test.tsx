import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData: Record<string, jest.Mock> = {
    getCurrentUser: jest.fn(), getAssetsUnavailableReasons: jest.fn(), getUnitAssetTagItemById: jest.fn(),
    getUnitById: jest.fn(), getUnitAssetTagCascadeInfo: jest.fn(), submitUnitAvailability: jest.fn(),
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a) } }));
jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false }) }));
jest.mock('@capacitor/camera', () => ({ Camera: {}, CameraResultType: {}, CameraSource: {} }));
jest.mock('@capacitor/haptics', () => ({ Haptics: {}, ImpactStyle: {} }));
jest.mock('../../components/ui/ImageEditorModal', () => ({ ImageEditorModal: () => null }));
jest.mock('../../components/ui/OptimizedImage', () => ({ OptimizedImage: () => null }));

import { UnitAssetTagAvailableForm } from './UnitAssetTagAvailableForm';

// O 1º teste carrega a tela inteira: com a suíte completa em paralelo passa de 5 s.
jest.setTimeout(20000);

const onClose = jest.fn();
const open = async () => {
    render(<UnitAssetTagAvailableForm unitId="13" assetTagId="8" onClose={onClose} />);
    await screen.findByRole('button', { name: 'Disponível' });
};
const save = () => fireEvent.click(screen.getByRole('button', { name: /salvar disponibilidade/i }));
const sent = () => mockData.submitUnitAvailability.mock.calls[0][0];

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCurrentUser.mockResolvedValue({ id: '5', nameShort: 'José', companyId: '1' });
    mockData.getAssetsUnavailableReasons.mockResolvedValue([{ id: 2, description: 'Queimado' }]);
    mockData.getUnitAssetTagItemById.mockResolvedValue({
        unit_id: 13, asset_tag_id: 3, asset_tag_sub_id: 4, isAvailable: true,
        unit_description: 'EBAP 10', asset_tag_tag_sub_description: 'AUTOMACAO > TELEMETRIA',
    });
    mockData.getUnitById.mockResolvedValue({ id: '13', systemParentId: '9' });
    mockData.getUnitAssetTagCascadeInfo.mockResolvedValue({ underCascade: false, cascadeRootName: null });
    mockData.submitUnitAvailability.mockResolvedValue({ id: 55, applied: true });
});

describe('UnitAssetTagAvailableForm — envio', () => {
    it('monta o informe no toque e envia uma vez; sem mudança e disponível não há mensagem', async () => {
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Disponível' }));
        save();
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mockData.submitUnitAvailability).toHaveBeenCalledTimes(1);
        expect(sent()).toMatchObject({ unitAssetTagId: '8', unitId: 13, assetTagId: 3, assetTagSubId: 4, isAvailable: true, reportedById: '5', isWeb: true, notification: null });
        expect(sent().offlineUuid).toMatch(/^[0-9a-f-]{36}$/);
        expect(sent().reportedAt).toMatch(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/);
        expect(mockData.submitUnitAvailability.mock.calls[0][1]).toBeNull();
        expect(mockToast.success).toHaveBeenCalledWith('Disponibilidade atualizada com sucesso!');
    });

    it('mudança de situação leva a mensagem para o grupo do sistema', async () => {
        mockData.getUnitAssetTagItemById.mockResolvedValue({ unit_id: 13, asset_tag_id: 3, isAvailable: false, unit_description: 'EBAP 10', asset_tag_tag_sub_description: 'AUTOMACAO > TELEMETRIA' });
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Disponível' }));
        save();
        await waitFor(() => expect(mockData.submitUnitAvailability).toHaveBeenCalled());
        expect(sent().notification.systemParentId).toBe('9');
        expect(sent().notification.message).toContain('*[NOVA ATUALIZAÇÃO]*\nDISPONÍVEL\nEBAP 10\nAUTOMACAO > TELEMETRIA');
        expect(sent().notification.message).toContain('José');
    });

    it('guardado no aparelho: fecha sem anunciar atualização', async () => {
        mockData.submitUnitAvailability.mockResolvedValue({ id: 0, applied: false, queued: true });
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Disponível' }));
        save();
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mockToast.success).not.toHaveBeenCalled();
    });

    it('leva o nome da unidade, setor e situação para a tela de pendências', async () => {
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Disponível' }));
        save();
        await waitFor(() => expect(mockData.submitUnitAvailability).toHaveBeenCalled());
        expect(sent().label).toBe('EBAP 10 · AUTOMACAO > TELEMETRIA · Disponível');
    });

    it('informe que ficou só no histórico não é anunciado como atualização', async () => {
        mockData.submitUnitAvailability.mockResolvedValue({ id: 55, applied: false });
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Disponível' }));
        save();
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mockToast.success).toHaveBeenCalledWith('Registrado no histórico: já existe um informe mais recente neste setor.');
    });
});
