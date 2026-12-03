/** Servidor simulado dos testes de disponibilidade sem internet. */
const node = { id: 8, unit_id: 13, asset_tag_id: 3, parent_id: null, is_active: true, is_deleted: false, last_is_available: true, last_asset_available_rate: 1, asset_available_rate: 1, asset_tag_tag_sub_description: 'AUTOMACAO > TELEMETRIA', last_reported_at: '2026-11-28 08:00:00' };
const base = () => ({
    units: [{ id: 13, description: 'EBAP 10', description_full: 'EBAP 10', client_name: 'DMAE', client_id: 4, system_parent_id: 9, latitude: 1, longitude: 2 }],
    tagViews: [{ ...node, tag_description: 'AUTOMACAO' }], nodes: [node], links: [],
    reasons: [{ id: 2, description: 'Queimado' }], companies: [], users: [{ id: 5, name_short: 'José' }],
});

export const server = {
    getOfflineDataVersions: jest.fn(async (_groups: string[]) => ({ supported: false, groups: {} as Record<string, Record<string, string>> })),
    getUnitAvailabilityBase: jest.fn(async () => base()),
    getUnitAvailabilityStatus: jest.fn(async () => { const b = base(); return { tagViews: b.tagViews, nodes: b.nodes, links: b.links }; }),
    getUnitById: jest.fn(async () => null),
    getUnits: jest.fn(async () => []),
    getUnitAssetTags: jest.fn(async () => []),
    getUnitAssetTagsItems: jest.fn(async () => []),
    getUnitAssetTagItemById: jest.fn(async () => null),
    getUnitAssetTagCascadeInfo: jest.fn(async () => ({ underCascade: false, cascadeRootName: null })),
    getAssetsUnavailableReasons: jest.fn(async () => []),
    getMovedAssetsByUnitAssetTagId: jest.fn(async () => []),
};

export const api: any = { ...server };
