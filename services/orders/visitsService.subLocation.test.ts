const mockWrites: { table: string; op: string; payload: any }[] = [];
let mockOva: any = {};
let mockAsset: any = {};
let mockViewRows: any[] = [];
let mockCopy: { target: any; source: any } = { target: null, source: null };

jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            let columns = '';
            let id: unknown;
            const result = () => {
                if (table === 'orders_visits_assets' && mockCopy.source && columns.includes('processing_id')) return { data: id === 1 ? mockCopy.target : mockCopy.source, error: null };
                if (table === 'orders_visits_assets' && columns.startsWith('id, before_img')) return { data: [], error: null };
                if (table === 'orders_visits_assets') return { data: columns.includes('is_moved') ? mockOva : { ov_id: 70, asset_id: 1 }, error: null };
                if (table === 'v_assets' || table === 'assets') return { data: mockAsset, error: null };
                if (table === 'v_orders_visits') return { data: { o_id: 40, op_id: 99, ov_ended_at: '2026-11-20T17:00:00' }, error: null };
                if (table === 'v_orders_visits_assets') return { data: mockViewRows, error: null };
                return { data: [], error: null };
            };
            const write = (op: string) => (payload: any) => { mockWrites.push({ table, op, payload }); return q; };
            const q: any = {
                select: (c = '') => { columns = c; return q; }, eq: (c: string, v: unknown) => { if (c === 'id') id = v; return q; }, in: () => q, order: () => q, range: () => q, single: () => q,
                insert: write('insert'), update: write('update'),
                then: (ok: any, fail: any) => Promise.resolve(result()).then(ok, fail),
            };
            return q;
        },
    },
}));
const mockInsert = jest.fn();
const mockSectorRecorder = jest.fn();
jest.mock('./lastRecorderReading', () => ({ getSectorRecorder: (...a: unknown[]) => mockSectorRecorder(...a) }));
jest.mock('../core/offlineUuidInsert', () => ({ insertWithOfflineUuid: (...a: unknown[]) => mockInsert(...a) }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

const written = (table: string) => mockWrites.find(w => w.table === table)?.payload;
const moved = {
    is_moved: true, asset_id: 1, ov_id: 70, before_unit_asset_tag_id: 10, after_unit_asset_tag_id: 10,
    before_tag_sub_location_id: 1, after_tag_sub_location_id: null,
};

beforeEach(() => {
    mockWrites.length = 0; mockInsert.mockReset(); mockOva = {}; mockAsset = {}; mockViewRows = []; mockCopy = { target: null, source: null };
    jest.restoreAllMocks();
    mockSectorRecorder.mockReset().mockResolvedValue({ unit: null, last: undefined });
    jest.spyOn(visitsService, 'getOrderVisitIdByAssetId').mockResolvedValue(null);
    jest.spyOn(visitsService, 'updateVisitAssetsAmount').mockResolvedValue(undefined);
});

describe('visitsService — localização', () => {
    it('aprovar movimentação SUC → nenhuma limpa a localização do ativo', async () => {
        mockOva = moved;
        await visitsService.updateOrderVisitAssetProcessingStatus('5', 5, '2');
        expect(written('assets')).toMatchObject({ tag_sub_location_id: null });
    });

    it('sem movimentação não altera o ativo', async () => {
        mockOva = { ...moved, is_moved: false };
        await visitsService.updateOrderVisitAssetProcessingStatus('5', 5, '2');
        expect(written('assets')).toBeUndefined();
    });

    it('incluir ativo na visita grava origem e destino', async () => {
        mockAsset = { tag_sub_location_id: 1 };
        await visitsService.addAssetToOrderVisit('70', '1', '2');
        expect(mockInsert.mock.calls[0][1]).toMatchObject({ before_tag_sub_location_id: 1, after_tag_sub_location_id: 1 });
    });

    it('incluir ativo que já está na visita assume a linha existente (unique_ov_asset)', async () => {
        await visitsService.addAssetToOrderVisit('70', '1', '2', { offlineUuid: 'u1' });
        expect(mockInsert.mock.calls[0][2]).toBe('u1');
        expect(mockInsert.mock.calls[0][3]).toEqual({ constraint: 'unique_ov_asset', match: { ov_id: 70, asset_id: 1 } });
    });

    it('trocar o ativo do relatório grava origem e destino do novo', async () => {
        mockAsset = { tag_sub_location_id: 2 };
        await visitsService.changeOrderVisitAsset('5', '1', '2');
        expect(written('orders_visits_assets')).toMatchObject({ before_tag_sub_location_id: 2, after_tag_sub_location_id: 2 });
    });

    const viewRow = {
        id: 5, ov_id: 70, asset_id: 1, is_moved: true,
        before_tag_sub_location_id: 1, after_tag_sub_location_id: 2,
        before_tag_sub_location_code: 'SUC', after_tag_sub_location_code: 'REC',
    };

    it('lista de ativos da visita traz os códigos (cartões e PDF da visita)', async () => {
        mockViewRows = [viewRow];
        const [item] = await visitsService.getOrderVisitAssets('70');
        expect(item).toMatchObject({ beforeTagSubLocationCode: 'SUC', afterTagSubLocationCode: 'REC', afterTagSubLocationId: '2' });
    });

    it('lista de ativos movimentados do painel traz os códigos', async () => {
        mockViewRows = [viewRow];
        const [item] = await visitsService.getOrdersVisitsAssetsMovedMerged(['70']);
        expect(item).toMatchObject({ beforeTagSubLocationCode: 'SUC', afterTagSubLocationCode: 'REC' });
    });

    const copy = async (source: Record<string, unknown>, target: Record<string, unknown> = {}) => {
        mockCopy = {
            target: { id: 1, processing_id: 1, before_unit_asset_tag_id: 10, before_tag_sub_location_id: 2, ...target },
            source: { id: 9, processing_id: 3, is_moved: true, before_unit_asset_tag_id: 10, after_unit_asset_tag_id: 10, ...source },
        };
        await visitsService.copyOrderVisitAssetReport('1', '9', '3');
        return written('orders_visits_assets');
    };

    it('copiar relatório sem troca de localização mantém a do ativo de destino', async () => {
        expect(await copy({ before_tag_sub_location_id: 1, after_tag_sub_location_id: 1 })).toMatchObject({ after_tag_sub_location_id: 2 });
    });

    it('copiar relatório antigo (sem localização) não limpa a do destino', async () => {
        expect(await copy({ before_tag_sub_location_id: null, after_tag_sub_location_id: null })).toMatchObject({ after_tag_sub_location_id: 2 });
    });

    it('troca de localização feita na origem é copiada', async () => {
        expect(await copy({ before_tag_sub_location_id: 1, after_tag_sub_location_id: 3 })).toMatchObject({ after_tag_sub_location_id: 3 });
    });

    it('destino em outro Setor / Posição: vale o que a origem informou', async () => {
        expect(await copy({ before_tag_sub_location_id: null, after_tag_sub_location_id: null, after_unit_asset_tag_id: 11 }))
            .toMatchObject({ after_tag_sub_location_id: null });
    });

    it('a origem do destino (before_*) não é sobrescrita', async () => {
        const update = await copy({ before_tag_sub_location_id: 1, after_tag_sub_location_id: 3 });
        expect(update).not.toHaveProperty('before_tag_sub_location_id');
        expect(update).not.toHaveProperty('before_unit_asset_tag_id');
    });
});

describe('visitsService — registrador obrigatório', () => {
    const row = { id: 5, ov_id: 70, asset_id: 1, before_unit_asset_tag_requires_recorder: true, recorder_waiver_reason: 'visor quebrado' };

    it('lista e detalhe trazem a exigência da posição e o motivo', async () => {
        mockViewRows = [row];
        expect((await visitsService.getOrderVisitAssets('70'))[0]).toMatchObject({ recorderRequired: true, recorderWaiverReason: 'visor quebrado' });
        mockViewRows = row as any;
        expect(await visitsService.getOrderVisitAssetById('5')).toMatchObject({ recorderRequired: true, recorderWaiverReason: 'visor quebrado' });
    });

    it('detalhe traz a última marcação e a unidade do setor de origem', async () => {
        mockViewRows = { ...row, before_unit_asset_tag_id: 8, processing_id: 2, reported_at: '2026-12-22T10:00:00' } as any;
        mockSectorRecorder.mockResolvedValue({ unit: 'h', last: { value: 100, at: null } });
        expect(await visitsService.getOrderVisitAssetById('5')).toMatchObject({ lastRecorderReading: { value: 100 }, recorderUnit: 'h' });
        expect(mockSectorRecorder).toHaveBeenCalledWith({ ovaId: '5', unitAssetTagId: '8', reportedAt: '2026-12-22T10:00:00' });
    });

    it('rascunho: última marcação sem limite de data', async () => {
        mockViewRows = { ...row, before_unit_asset_tag_id: 8, processing_id: 1, reported_at: '2026-12-22T10:00:00' } as any;
        await visitsService.getOrderVisitAssetById('5');
        expect(mockSectorRecorder).toHaveBeenLastCalledWith({ ovaId: '5', unitAssetTagId: '8', reportedAt: undefined });
    });

    it('trocar o ativo grava o local de origem do novo', async () => {
        mockAsset = { location: 'Sala 2' };
        await visitsService.changeOrderVisitAsset('5', '1', '2');
        expect(written('orders_visits_assets')).toMatchObject({ before_location: 'Sala 2', after_location: 'Sala 2' });
    });

    it('trocar o ativo não leva o motivo', async () => {
        await visitsService.changeOrderVisitAsset('5', '1', '2');
        expect(written('orders_visits_assets')).toMatchObject({ recorder_waiver_reason: null });
    });

    it('copiar relatório não leva o motivo da origem', async () => {
        mockCopy = {
            target: { id: 1, processing_id: 1 },
            source: { id: 9, processing_id: 3, has_recorder: false, recorder_waiver_reason: 'visor quebrado' },
        };
        await visitsService.copyOrderVisitAssetReport('1', '9', '3');
        expect(written('orders_visits_assets')).toMatchObject({ has_recorder: false, recorder_waiver_reason: null });
    });
});
