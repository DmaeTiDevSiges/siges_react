const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));
const mockTags = {
    updateUnitAssetTagAvailability: jest.fn(),
    uploadAssetAvailableImageAfterInsert: jest.fn(),
    updateUnitAssetTagImageRefs: jest.fn(),
};
jest.mock('./assetTagsService', () => ({ assetTagsService: mockTags }));
const mockSend = jest.fn();
jest.mock('./assetAvailabilityNotificationService', () => ({ assetAvailabilityNotificationService: { sendAvailabilityMessage: (...a: unknown[]) => mockSend(...a) } }));
jest.mock('../media/r2PublicUrl', () => ({ r2PublicUrl: (p: string, f: string) => `https://r2/${p}/${f}` }));

import { unitAvailabilityService } from './unitAvailabilityService';
import type { AvailabilityReport } from '../../types';

const report: AvailabilityReport = {
    offlineUuid: 'u-1', reportedAt: '2026-11-28 10:00:00', unitAssetTagId: '8', unitId: 13, assetTagId: 3, assetTagSubId: 4,
    isAvailable: false, reasonId: '2', comments: 'queimado', reportedById: '5',
    reportedLatitude: 1, reportedLongitude: 2, unitLatitude: 3, unitLongitude: 4, unitReportedDistance: 10,
    providerCompanyId: 7, isWeb: false, notification: { message: 'msg', systemParentId: 9 },
};
const photo = {} as File;
const submit = (extra: Partial<AvailabilityReport> = {}, file: File | null = photo) =>
    unitAvailabilityService.submitUnitAvailability({ ...report, ...extra }, file);

let sequence = 0;
beforeEach(() => {
    jest.clearAllMocks();
    report.offlineUuid = `u-${++sequence}`;
    mockRpc.mockResolvedValue({ data: { id: 55, applied: true }, error: null });
    mockTags.uploadAssetAvailableImageAfterInsert.mockResolvedValue({ path: 'companies/1/units/13/assets_available', filename: '55.webp' });
    mockTags.updateUnitAssetTagImageRefs.mockResolvedValue(undefined);
    mockSend.mockResolvedValue({ sent: true });
});

describe('submitUnitAvailability', () => {
    it('grava pela função nova, sobe a foto, vincula e envia a mensagem', async () => {
        await expect(submit()).resolves.toEqual({ id: 55, applied: true });
        expect(mockRpc).toHaveBeenCalledWith('assets_available_offline', {
            p_offline_uuid: report.offlineUuid, p_is_offline: false,
            p_payload: expect.objectContaining({ p_unit_asset_tag_id: 8, p_is_available: false, p_reason_id: 2, p_reported_at: '2026-11-28 10:00:00', p_reported_by_id: 5, p_is_web: false }),
        });
        expect(mockRpc.mock.calls[0][1].p_payload).not.toHaveProperty('p_created_at');
        expect(mockTags.uploadAssetAvailableImageAfterInsert).toHaveBeenCalledWith(55, 13, photo);
        expect(mockTags.updateUnitAssetTagImageRefs).toHaveBeenCalledWith(8, 55, 'companies/1/units/13/assets_available', '55.webp');
        expect(mockSend).toHaveBeenCalledWith({ message: 'msg', systemParentId: 9, imageUrl: 'https://r2/companies/1/units/13/assets_available/55.webp' });
    });

    it('da fila marca como feito sem internet', async () => {
        await submit({ queued: true });
        expect(mockRpc.mock.calls[0][1].p_is_offline).toBe(true);
    });

    it('informe antigo: foto vai para o histórico, sem mensagem', async () => {
        mockRpc.mockResolvedValue({ data: { id: 55, applied: false }, error: null });
        await submit();
        expect(mockTags.updateUnitAssetTagImageRefs).toHaveBeenCalled();
        expect(mockSend).not.toHaveBeenCalled();
    });

    it('sem foto e sem notificação', async () => {
        await submit({ notification: null }, null);
        expect(mockTags.uploadAssetAvailableImageAfterInsert).not.toHaveBeenCalled();
        expect(mockSend).not.toHaveBeenCalled();
    });

    it('função ausente com internet: usa o caminho atual', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } });
        mockTags.updateUnitAssetTagAvailability.mockResolvedValue(77);
        await expect(submit({}, null)).resolves.toEqual({ id: 77, applied: true });
        expect(mockTags.updateUnitAssetTagAvailability).toHaveBeenCalledWith('8', expect.objectContaining({ isAvailable: false, unitId: 13 }));
    });

    it('função ausente na fila: erro claro, sem usar o caminho atual', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } });
        await expect(submit({ queued: true })).rejects.toThrow('O banco ainda não tem a função de disponibilidade sem internet (migration 20261207).');
        expect(mockTags.updateUnitAssetTagAvailability).not.toHaveBeenCalled();
    });

    it('bloqueio pelo setor pai: recusado na fila; mensagem amigável online', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'NODE_UNDER_CASCADE: setor sob cascata' } });
        await expect(submit({ queued: true })).rejects.toMatchObject({ code: 'SG409', message: expect.stringContaining('cascata') });
        await expect(submit()).rejects.toMatchObject({ code: 'NODE_UNDER_CASCADE' });
    });

    it('falha na foto ou no vínculo rejeita e não envia mensagem', async () => {
        mockTags.uploadAssetAvailableImageAfterInsert.mockRejectedValueOnce(new Error('r2'));
        await expect(submit()).rejects.toThrow('r2');
        mockTags.updateUnitAssetTagImageRefs.mockRejectedValueOnce(new Error('vinculo'));
        await expect(submit()).rejects.toThrow('vinculo');
        expect(mockSend).not.toHaveBeenCalled();
    });

    it('falha na mensagem não rejeita', async () => {
        mockSend.mockRejectedValue(new Error('n8n'));
        await expect(submit()).resolves.toMatchObject({ id: 55 });
    });

    it('reenvio do mesmo informe não repete a mensagem', async () => {
        await submit({ offlineUuid: 'repetido' }, null);
        await submit({ offlineUuid: 'repetido', queued: true }, null);
        expect(mockSend).toHaveBeenCalledTimes(1);
    });

    it('mensagem que falhou pode sair no reenvio', async () => {
        mockSend.mockRejectedValueOnce(new Error('n8n'));
        await submit({ offlineUuid: 'falhou' }, null);
        await submit({ offlineUuid: 'falhou', queued: true }, null);
        expect(mockSend).toHaveBeenCalledTimes(2);
    });

});
