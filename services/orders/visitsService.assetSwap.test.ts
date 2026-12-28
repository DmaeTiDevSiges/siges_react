/** Troca do ativo do relatório (função do banco) e pasta das fotos depois dela. */
const mockRpc = jest.fn();
const mockUpdates: any[] = [];
let mockOva: any;
jest.mock('../core/supabase', () => ({
    supabase: {
        rpc: (...a: unknown[]) => mockRpc(...a),
        from: (table: string) => {
            const q: any = {
                select: () => q, eq: () => q,
                update: (payload: any) => { mockUpdates.push(payload); return q; },
                single: async () => ({ data: table === 'orders_visits_assets' ? mockOva : { o_provider_company_id: 3 }, error: null }),
                then: (ok: any) => Promise.resolve({ error: null }).then(ok),
            };
            return q;
        },
    },
}));
const mockUpload = jest.fn();
jest.mock('../media/r2Service', () => ({ r2Service: { uploadImageWithVariants: (...a: unknown[]) => mockUpload(...a) } }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

beforeEach(() => {
    mockRpc.mockReset();
    mockUpdates.length = 0;
    mockUpload.mockReset().mockResolvedValue({ filename: 'nova.webp' });
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('troca do ativo do relatório', () => {
    it('a prévia não confirma; a troca confirma', async () => {
        mockRpc.mockResolvedValue({ data: { old_asset: 'A', new_asset: 'B', materials: 2, moved: true, old_reverted: true }, error: null });
        expect(await visitsService.previewOrderVisitAssetSwap('5', '9')).toEqual({
            oldAsset: 'A', newAsset: 'B', materials: 2, moved: true, oldReverted: true, newMoved: false, newKept: false, planRemoved: false, coverRemoved: false,
        });
        expect(mockRpc).toHaveBeenLastCalledWith('fn_order_visit_asset_swap', { p_ova_id: 5, p_new_asset_id: 9, p_confirm: false });
        await visitsService.changeOrderVisitAsset('5', '9');
        expect(mockRpc).toHaveBeenLastCalledWith('fn_order_visit_asset_swap', { p_ova_id: 5, p_new_asset_id: 9, p_confirm: true });
    });

    it('mostra o motivo do bloqueio e esconde erro técnico', async () => {
        mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'O ativo escolhido já está nesta visita.' } });
        await expect(visitsService.changeOrderVisitAsset('5', '9')).rejects.toThrow('O ativo escolhido já está nesta visita.');
        mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
        await expect(visitsService.changeOrderVisitAsset('5', '9')).rejects.toThrow('Erro ao trocar ativo');
    });
});

describe('foto nova depois da troca', () => {
    const upload = () => visitsService.uploadOrderVisitAssetPhoto('5', {} as File, 'before', null, { fileName: 'nova.webp' });

    it('vai para a pasta das fotos que já estão na lista', async () => {
        mockOva = { ov_id: 7, asset_id: 20, before_img_files_names: ['a.webp'], before_img_file_path: 'companies/3/assets/10' };
        await upload();
        expect(mockUpload.mock.calls[0][1]).toBe('companies/3/assets/10/nova.webp');
        expect(mockUpdates[0]).toMatchObject({ before_img_files_names: ['a.webp', 'nova.webp'], before_img_file_path: 'companies/3/assets/10' });
    });

    it('lista vazia usa a pasta do ativo atual', async () => {
        mockOva = { ov_id: 7, asset_id: 20, before_img_files_names: [], before_img_file_path: null };
        await upload();
        expect(mockUpload.mock.calls[0][1]).toBe('companies/3/assets/20/nova.webp');
    });
});
