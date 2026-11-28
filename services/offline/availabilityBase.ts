import type { AvailabilityReport } from '../../types';
import { mapUnitAssetTagDetail, mapUnitAssetTagGroups, mapUnitAssetTagItems } from '../assets/unitAssetTagMappers';

/**
 * Unidades e setores guardados no aparelho, com a mesma regra de cascata de
 * `report_unit_asset_tag_availability` (migration 20261001): o informe feito sem
 * internet aparece nas telas como apareceria depois de processado no banco.
 * Funções puras: devolvem uma base nova, sem alterar a recebida.
 */
export interface AvailabilityBase {
    units: any[];
    /** v_units_assets_tags */
    tagViews: any[];
    /** cfg_units_assets_tags */
    nodes: any[];
    /** cfg_units_assets_tags_links */
    links: any[];
    reasons: any[];
    companies: any[];
    users: any[];
}

const same = (a: unknown, b: unknown) => String(a ?? '') === String(b ?? '') && a !== null && a !== undefined;
const isTrue = (v: unknown) => v === true || v === 'true';
const activeNode = (n: any) => !isTrue(n.is_deleted) && isTrue(n.is_active);
/** `IS DISTINCT FROM FALSE` do banco: sem informe conta como disponível. */
const notUnavailable = (n: any) => n.last_is_available !== false;

const byId = (base: AvailabilityBase, id: unknown) => base.nodes.find(n => same(n.id, id));

const parentsOf = (base: AvailabilityBase, node: any): any[] => {
    const ids = [node.parent_id, ...base.links.filter(l => same(l.unit_asset_tag_id, node.id)).map(l => l.parent_id)]
        .filter(id => id !== null && id !== undefined)
        .map(String);
    return Array.from(new Set(ids)).map(id => byId(base, id)).filter(Boolean);
};

const descendantsOf = (base: AvailabilityBase, rootId: unknown): any[] => {
    const found = new Map<string, any>();
    const queue = [String(rootId)];
    while (queue.length) {
        const parentId = queue.shift()!;
        for (const child of base.nodes) {
            if (!activeNode(child) || found.has(String(child.id))) continue;
            if (!parentsOf(base, child).some(p => same(p.id, parentId))) continue;
            found.set(String(child.id), child);
            queue.push(String(child.id));
        }
    }
    return Array.from(found.values());
};

const forced = (n: any) => n.cascade_parent_id !== null && n.cascade_parent_id !== undefined && !same(n.cascade_parent_id, n.id);
const driven = (n: any) => n.cascade_parent_id !== null && n.cascade_parent_id !== undefined;

export const cascadeInfoFromBase = (base: AvailabilityBase, nodeId: string): { underCascade: boolean; cascadeRootName: string | null } => {
    const node = byId(base, nodeId);
    if (!node) return { underCascade: false, cascadeRootName: null };
    const parents = parentsOf(base, node);
    const underCascade = (parents.length > 0 && parents.every(driven)) || forced(node);
    if (!underCascade) return { underCascade: false, cascadeRootName: null };
    const rootOf = (n: any) => byId(base, n.cascade_parent_id)?.asset_tag_tag_sub_description;
    const name = (forced(node) ? rootOf(node) : undefined) ?? parents.filter(driven).map(rootOf).find(Boolean);
    return { underCascade: true, cascadeRootName: name ?? null };
};

/** Aplica um informe pendente. Antigo ou em setor bloqueado: a base não muda. */
export const applyReportToBase = (source: AvailabilityBase, report: AvailabilityReport, photoUrl?: string): AvailabilityBase => {
    const base: AvailabilityBase = { ...source, nodes: source.nodes.map(n => ({ ...n })) };
    const node = byId(base, report.unitAssetTagId);
    if (!node || cascadeInfoFromBase(base, report.unitAssetTagId).underCascade) return source;

    const newer = (n: any) => !!n.last_reported_at && String(n.last_reported_at).replace('T', ' ') > report.reportedAt.replace('T', ' ');
    const descendants = descendantsOf(base, node.id);
    if (newer(node) || (!report.isAvailable && descendants.some(newer))) return source;

    const reasonId = report.reasonId ? Number(report.reasonId) : null;
    const reporter = base.users.find(u => same(u.id, report.reportedById));
    const stamp = {
        last_reported_at: report.reportedAt,
        last_created_at: report.reportedAt,
        last_reported_user_id: Number(report.reportedById),
        last_reported_user_name_short: reporter?.name_short,
        last_provider_company_id: report.providerCompanyId ?? null,
        last_asset_unavailable_reason_id: reasonId,
    };
    const cascades = !report.isAvailable && descendants.length > 0;
    const parentName = node.asset_tag_tag_sub_description || 'setor pai';

    Object.assign(node, stamp, {
        last_is_available: report.isAvailable,
        last_asset_available_rate: report.isAvailable ? node.asset_available_rate : 0,
        last_comments: report.comments || null,
        last_file_path: null,
        last_file_name: null,
        local_photo_url: photoUrl,
        cascade_parent_id: report.isAvailable ? null : cascades ? node.id : node.cascade_parent_id,
        pre_cascade_state: report.isAvailable ? null : node.pre_cascade_state,
    });

    if (cascades) {
        const reach = new Set(descendants.map(d => String(d.id)));
        // Em camadas: um nó só é forçado quando TODOS os pais estão indisponíveis.
        for (let changed = true; changed;) {
            const candidates = base.nodes.filter(c => {
                if (!reach.has(String(c.id)) || !activeNode(c) || driven(c) || !notUnavailable(c)) return false;
                const parents = parentsOf(base, c);
                return parents.length > 0 && !parents.some(notUnavailable);
            });
            changed = candidates.length > 0;
            for (const c of candidates) {
                Object.assign(c, stamp, {
                    pre_cascade_state: { ...c },
                    cascade_parent_id: node.id,
                    last_is_available: false,
                    last_asset_available_rate: 0,
                    last_comments: `Indisponível em cascata — setor pai: ${parentName}`,
                    last_file_path: null,
                    last_file_name: null,
                    local_photo_url: undefined,
                    last_flow_rate: 0,
                    last_power: 0,
                });
            }
        }
    }

    if (report.isAvailable) {
        // Libera todo nó forçado que voltou a ter ao menos um pai disponível.
        for (let changed = true; changed;) {
            const releasable = base.nodes.filter(c => forced(c) && c.pre_cascade_state && parentsOf(base, c).some(notUnavailable));
            changed = releasable.length > 0;
            for (const c of releasable) {
                const before = c.pre_cascade_state;
                Object.assign(c, before, { cascade_parent_id: null, pre_cascade_state: null });
            }
        }
    }

    return base;
};

// ── Leituras das telas a partir da base ─────────────────────────────────────

/** Linha da view com a situação atual do nó (a base aplica informes nos nós). */
const viewRow = (base: AvailabilityBase, view: any) => {
    const node = byId(base, view.id);
    if (!node) return view;
    const reason = base.reasons.find(r => same(r.id, node.last_asset_unavailable_reason_id));
    const current = Object.fromEntries(Object.entries(node).filter(([k]) => k.startsWith('last_') || k === 'local_photo_url'));
    return { ...view, ...current, last_asset_unavailable_reason_description: reason?.description ?? null };
};

const unitRow = (base: AvailabilityBase, unitId: unknown) => base.units.find(u => same(u.id, unitId));

export const unitTagGroupsFromBase = (base: AvailabilityBase, unitId: string) =>
    mapUnitAssetTagGroups(base.tagViews.filter(v => same(v.unit_id, unitId)).map(v => viewRow(base, v)));

export const unitTagItemsFromBase = (base: AvailabilityBase, unitId: string, assetTagId: string) => {
    const rows = base.nodes
        .filter(n => same(n.unit_id, unitId) && same(n.asset_tag_id, assetTagId) && !isTrue(n.is_deleted))
        .sort((a, b) => String(a.asset_tag_tag_sub_description || '').localeCompare(String(b.asset_tag_tag_sub_description || '')));
    return mapUnitAssetTagItems(rows, base.companies, base.reasons, base.users)
        .map(item => ({ ...item, ...cascadeInfoFromBase(base, item.id) }));
};

export const unitTagDetailFromBase = (base: AvailabilityBase, id: string) => {
    const view = base.tagViews.find(v => same(v.id, id));
    if (!view) return null;
    const row = viewRow(base, view);
    const unit = unitRow(base, row.unit_id);
    return mapUnitAssetTagDetail(row, unit ?? null, unit?.client_name ?? null);
};
