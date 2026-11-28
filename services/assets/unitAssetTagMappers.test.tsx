/** Caracterização: o que o serviço devolve para as telas de unidade/setor (online). */
const mockTables: Record<string, any> = {};
const mockErrors: Record<string, Error> = {};
jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            let single = false;
            const result = () => {
                if (mockErrors[table]) return { data: null, error: mockErrors[table] };
                const rows = mockTables[table] ?? [];
                return { data: single ? rows[0] ?? null : rows, error: null };
            };
            const q: any = {
                select: () => q, eq: () => q, in: () => q, order: () => q,
                single: () => { single = true; return q; },
                then: (ok: any, fail: any) => Promise.resolve(result()).then(ok, fail),
            };
            return q;
        },
        rpc: async () => ({ data: [{ under_cascade: false, cascade_root_name: null }], error: null }),
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (p: string, f: string) => `img:${p}/${f}` }));
jest.mock('../companies/companiesService', () => ({ companiesService: { getCompanies: async () => [{ id: '7', logoUrl: 'logo7' }] } }));
jest.mock('../../utils/formatters', () => ({ formatDateTime: (v: string) => `dt:${v}`, formatRelativeTime: (v: string) => `rel:${v}` }));

import { assetTagsService } from './assetTagsService';

const node = {
    id: 8, unit_id: 13, asset_tag_id: 3, asset_tag_tag_sub_description: 'AUTOMACAO > TELEMETRIA',
    flow_rate_is_visible: true, last_flow_rate: 10, flow_rate_unit: null, power_is_visible: false,
    last_provider_company_id: 7, last_reported_user_id: 5, last_asset_unavailable_reason_id: 2, last_comments: 'obs',
    last_is_available: false, last_reported_at: '2026-11-28 10:00:00', last_file_path: 'p', last_file_name: 'f.webp', is_active: true,
};

beforeEach(() => {
    delete mockErrors.assets_available;
    mockTables.assets_available = [];
    mockTables.cfg_units_assets_tags = [node];
    mockTables.cfg_assets_unavailable_reasons = [{ id: 2, description: 'Queimado' }];
    mockTables.users = [{ id: 5, name_short: 'José' }];
    mockTables.v_units_assets_tags = [
        { ...node, tag_description: 'AUTOMACAO - X', last_asset_available_rate: 0.25, last_reported_user_name_short: 'José' },
        { id: 9, asset_tag_id: 3, tag_description: 'AUTOMACAO - X', last_asset_available_rate: 0.5, last_reported_at: '2026-11-28 11:00:00' },
    ];
    mockTables.units = [{ latitude: 1, longitude: 2, client_id: 4 }];
    mockTables.clients = [{ name: 'DMAE' }];
});

describe('dados de setor para as telas', () => {
    it('grupos por setor', async () => {
        expect(await assetTagsService.getUnitAssetTags('13')).toEqual([
            { id: '3', name: 'AUTOMACAO', subtitle: '2 Posições', progress: 75, lastUpdate: 'rel:2026-11-28 11:00:00', isAvailable: true },
        ]);
    });

    it('itens do setor', async () => {
        const [item] = await assetTagsService.getUnitAssetTagsItems('13', '3');
        expect(item).toMatchObject({
            id: '8', name: 'AUTOMACAO > TELEMETRIA', details: '10l/s', subtitle: 'obs', unavailableReason: 'Queimado', status: 'not_ready',
            time: 'dt:2026-11-28 10:00:00', companyAvatar: 'logo7', reportedUserShortName: 'José', reportedImage: 'img:p/f.webp', isActive: true,
            underCascade: false, cascadeRootName: null,
        });
    });

    it('detalhe do setor', async () => {
        expect(await assetTagsService.getUnitAssetTagItemById('8')).toMatchObject({
            client_id: 4, client_name: 'DMAE', isAvailable: false, last_reported_image: 'img:p/f.webp', unit_latitude: 1, unit_longitude: 2,
        });
    });

    it('detalhe diz se o último informe foi feito sem internet', async () => {
        mockTables.v_units_assets_tags = [{ ...node, last_asset_available_id: 55 }];
        mockTables.assets_available = [{ is_offline: true, created_at: '2026-11-28 12:00:00' }];
        expect(await assetTagsService.getUnitAssetTagItemById('8')).toMatchObject({ last_report_is_offline: true, last_report_arrived_at: '2026-11-28 12:00:00' });
    });

    it('banco sem a coluna (migration não aplicada): detalhe continua funcionando', async () => {
        mockTables.v_units_assets_tags = [{ ...node, last_asset_available_id: 55 }];
        mockErrors.assets_available = new Error('column is_offline does not exist');
        expect(await assetTagsService.getUnitAssetTagItemById('8')).toMatchObject({ isAvailable: false, last_report_is_offline: false, last_report_arrived_at: null });
    });
});
