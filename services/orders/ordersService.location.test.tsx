const mockUpdates: any[] = [];
const mockInserts: { table: string; row: any }[] = [];
let mockPosition: { data: any; error: any };
let mockStored: any;

jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            let updating = false;
            let inserting = false;
            let listing = false;
            const result = () => {
                if (table === 'units') return { data: { system_id: 7, latitude: -30, longitude: -51 }, error: null };
                if (table === 'cfg_units_assets_tags') return mockPosition;
                if (table === 'cfg_orders_counter') return { data: { id: 1, counter: 10 }, error: null };
                if (table === 'orders' && inserting) return { data: { id: 6, company_id: 1 }, error: null };
                if (table === 'orders' && listing) return { data: [], error: null };
                if (table === 'orders') return { data: updating ? { id: 5, parent_id: null } : mockStored, error: null };
                return { data: null, error: null };
            };
            const q: any = {
                select: () => q, eq: () => q, single: () => q, maybeSingle: () => q,
                order: () => q, limit: () => { listing = true; return q; },
                insert: (row: any) => { inserting = true; mockInserts.push({ table, row }); return q; },
                update: (row: any) => { updating = true; mockUpdates.push(row); return q; },
                then: (ok: any, fail: any) => Promise.resolve(result()).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));

import { ordersService } from './ordersService';
import { usersService } from '../users/usersService';

const position = (over: object = {}) => ({
    data: { unit_id: 1, asset_tag_id: 3, asset_tag_sub_id: 4, latitude: -29.9, longitude: -51.1, ...over },
    error: null,
});
const unitCoords = { unit_latitude: -30, unit_longitude: -51 };
const positionCoords = { unit_latitude: -29.9, unit_longitude: -51.1 };

describe('ordersService.updateOrder — localização da OS', () => {
    beforeEach(() => {
        mockUpdates.length = 0;
        mockPosition = position();
        mockStored = { unit_id: 1, unit_asset_tag_id: 20 };
        jest.spyOn(ordersService, 'getOrderById').mockResolvedValue({ id: '5' } as any);
    });
    afterEach(() => jest.restoreAllMocks());

    it('usa a localização do setor/posição selecionado', async () => {
        await ordersService.updateOrder('5', { unitId: '1', unitAssetTagId: '20' });
        expect(mockUpdates[0]).toMatchObject({ ...positionCoords, asset_tag_id: 3, asset_tag_sub_id: 4, system_id: 7 });
    });

    it('setor/posição sem localização: usa a da unidade', async () => {
        mockPosition = position({ latitude: null, longitude: null });
        await ordersService.updateOrder('5', { unitId: '1', unitAssetTagId: '20' });
        expect(mockUpdates[0]).toMatchObject(unitCoords);
    });

    it('sem setor/posição: usa a da unidade', async () => {
        mockStored = { unit_id: 1, unit_asset_tag_id: null };
        await ordersService.updateOrder('5', { unitId: '1' });
        expect(mockUpdates[0]).toMatchObject(unitCoords);
    });

    it('setor/posição não informado na alteração: vale o já gravado na OS', async () => {
        await ordersService.updateOrder('5', { unitId: '1' });
        expect(mockUpdates[0]).toMatchObject(positionCoords);
    });

    it('setor/posição gravado de outra unidade não serve para a unidade nova', async () => {
        await ordersService.updateOrder('5', { unitId: '2' });
        expect(mockUpdates[0]).toMatchObject(unitCoords);
    });

    it('só o setor/posição muda: a localização acompanha', async () => {
        await ordersService.updateOrder('5', { unitAssetTagId: '20' });
        expect(mockUpdates[0]).toMatchObject(positionCoords);
    });

    it('falha ao consultar o setor/posição não grava a OS', async () => {
        mockPosition = { data: null, error: new Error('sem rede') };
        await expect(ordersService.updateOrder('5', { unitId: '1', unitAssetTagId: '20' })).rejects.toThrow('setor/posição');
        expect(mockUpdates).toHaveLength(0);
    });

    it('alteração sem unidade nem setor/posição não mexe na localização', async () => {
        await ordersService.updateOrder('5', { requestedServices: 'x' });
        expect(mockUpdates[0]).not.toHaveProperty('unit_latitude');
    });
});

describe.each([
    ['createServiceRequest (SS)', (o: any) => ordersService.createServiceRequest({ clientId: '1', unitId: '1', typeId: '1', requestedServices: 'Trocar selo', ...o })],
    ['createOrder (OS)', (o: any) => ordersService.createOrder({ parentId: '5', clientId: '1', unitId: '1', typeId: '1', requestedServices: 'Trocar selo', ...o })],
])('ordersService.%s — localização', (_nome, create) => {
    const inserted = () => mockInserts.find(i => i.table === 'orders')?.row;

    beforeEach(() => {
        mockInserts.length = 0;
        mockUpdates.length = 0;
        mockPosition = position();
        // SS pai com localização antiga: a OS não deve copiá-la.
        mockStored = { id: 5, parent_id: null, unit_id: 1, unit_asset_tag_id: null, counter_parent: 10, year: 2026, unit_latitude: 9, unit_longitude: 9 };
        jest.spyOn(ordersService, 'getOrderById').mockResolvedValue({ id: '6' } as any);
        jest.spyOn(ordersService, 'updateServiceRequestStatus').mockResolvedValue(undefined);
        jest.spyOn(usersService, 'getCurrentUser').mockResolvedValue({ id: '1', teamId: '1' } as any);
    });
    afterEach(() => jest.restoreAllMocks());

    it('usa a localização do setor/posição selecionado', async () => {
        await create({ unitAssetTagId: '20' });
        expect(inserted()).toMatchObject(positionCoords);
    });

    it('setor/posição sem localização: usa a da unidade', async () => {
        mockPosition = position({ latitude: null, longitude: null });
        await create({ unitAssetTagId: '20' });
        expect(inserted()).toMatchObject(unitCoords);
    });

    it('sem setor/posição: usa a da unidade', async () => {
        await create({});
        expect(inserted()).toMatchObject(unitCoords);
    });

    it('falha ao consultar o setor/posição não cria o registro nem gasta número', async () => {
        mockPosition = { data: null, error: new Error('sem rede') };
        await expect(create({ unitAssetTagId: '20' })).rejects.toThrow('setor/posição');
        expect(inserted()).toBeUndefined();
        expect(mockUpdates).toHaveLength(0);
    });
});
