const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({
    supabase: { rpc: (...a: unknown[]) => mockRpc(...a), from: jest.fn() },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService, AssetTransitionError } from './visitsService';

const rawSession = { id: 41, user_id: 7, user_name: 'Fulano', mode: 'review', started_at: '2026-11-20T10:00:00' };
const session = { id: '41', userId: '7', userName: 'Fulano', mode: 'review', startedAt: '2026-11-20T10:00:00' };

beforeEach(() => mockRpc.mockReset());

describe('visitsService.beginOrderVisitAssetEdit', () => {
    it('chama a RPC com op begin e mapeia sessão nova como started', async () => {
        mockRpc.mockResolvedValue({ data: { success: true, message: 'Revisão aberta.', session: rawSession }, error: null });
        const res = await visitsService.beginOrderVisitAssetEdit('900', 'review');
        expect(mockRpc).toHaveBeenCalledWith('flow_order_visit_asset_edit_v1', { payload: { op: 'begin', ova_id: 900, mode: 'review' } });
        expect(res).toEqual({ status: 'started', session });
    });

    it('code resume vira status resume', async () => {
        mockRpc.mockResolvedValue({ data: { success: true, code: 'resume', session: rawSession }, error: null });
        await expect(visitsService.beginOrderVisitAssetEdit('900', 'approval')).resolves.toEqual({ status: 'resume', session });
    });

    it('code busy (success false) vira status busy com a sessão do outro usuário', async () => {
        mockRpc.mockResolvedValue({ data: { success: false, code: 'busy', message: 'Em revisão por Fulano.', session: rawSession }, error: null });
        await expect(visitsService.beginOrderVisitAssetEdit('900', 'review')).resolves.toEqual({ status: 'busy', session });
    });

    it('recusa (forbidden) lança AssetTransitionError com o code', async () => {
        mockRpc.mockResolvedValue({ data: { success: false, code: 'forbidden', message: 'Sem permissão.' }, error: null });
        await expect(visitsService.beginOrderVisitAssetEdit('900', 'review'))
            .rejects.toMatchObject({ name: 'AssetTransitionError', code: 'forbidden', message: 'Sem permissão.' });
    });

    it('relança o erro do supabase como veio', async () => {
        const err = new Error('rede');
        mockRpc.mockResolvedValue({ data: null, error: err });
        await expect(visitsService.beginOrderVisitAssetEdit('900', 'review')).rejects.toBe(err);
    });
});

describe('visitsService.cancelOrderVisitAssetEdit', () => {
    it('chama a RPC com op cancel e devolve orphanPhotos', async () => {
        mockRpc.mockResolvedValue({
            data: { success: true, orphan_photos: [{ folder: 'companies/1/assets/55', names: ['nova.jpg'] }] },
            error: null,
        });
        const res = await visitsService.cancelOrderVisitAssetEdit('900', '41');
        expect(mockRpc).toHaveBeenCalledWith('flow_order_visit_asset_edit_v1', { payload: { op: 'cancel', ova_id: 900, session_id: 41 } });
        expect(res).toEqual({ orphanPhotos: [{ folder: 'companies/1/assets/55', names: ['nova.jpg'] }] });
    });

    it('sem orphan_photos devolve lista vazia', async () => {
        mockRpc.mockResolvedValue({ data: { success: true }, error: null });
        await expect(visitsService.cancelOrderVisitAssetEdit('900', '41')).resolves.toEqual({ orphanPhotos: [] });
    });

    it("code 'stale' lança AssetTransitionError com code stale e a mensagem do servidor", async () => {
        const msg = 'O relatório mudou de etapa enquanto a revisão estava aberta; as alterações da revisão foram mantidas e a revisão foi encerrada.';
        mockRpc.mockResolvedValue({ data: { success: false, code: 'stale', message: msg }, error: null });
        const p = visitsService.cancelOrderVisitAssetEdit('900', '41');
        await expect(p).rejects.toBeInstanceOf(AssetTransitionError);
        await expect(p).rejects.toMatchObject({ code: 'stale', message: msg });
    });
});

describe('visitsService.transitionOrderVisitAsset com sessão', () => {
    it('envia session_id quando informado', async () => {
        mockRpc.mockResolvedValue({ data: { success: true, processing_id: 3 }, error: null });
        await visitsService.transitionOrderVisitAsset({ ovaId: '900', action: 'review', expectedFrom: 2, sessionId: '41', clientUuid: 'u' });
        expect(mockRpc.mock.calls[0][1].payload).toEqual(expect.objectContaining({ session_id: 41, action: 'review' }));
    });

    it('sem sessionId não envia session_id', async () => {
        mockRpc.mockResolvedValue({ data: { success: true, processing_id: 2 }, error: null });
        await visitsService.transitionOrderVisitAsset({ ovaId: '900', action: 'report', expectedFrom: 1, clientUuid: 'u' });
        expect(mockRpc.mock.calls[0][1].payload).not.toHaveProperty('session_id');
    });
});
