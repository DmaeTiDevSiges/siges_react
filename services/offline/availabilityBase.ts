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
    /** v_units_assets_tags: identificação e as colunas que a tabela não tem */
    tagViews: any[];
    /** cfg_units_assets_tags */
    nodes: any[];
    /** cfg_units_assets_tags_links */
    links: any[];
    reasons: any[];
    companies: any[];
    users: any[];
    /** Quando a situação dos setores foi baixada. */
    statusAt?: number;
}

const same = (a: unknown, b: unknown) => String(a ?? '') === String(b ?? '') && a !== null && a !== undefined;
const isTrue = (v: unknown) => v === true || v === 'true';
const activeNode = (n: any) => !isTrue(n.is_deleted) && isTrue(n.is_active);
/** `IS DISTINCT FROM FALSE` do banco: sem informe conta como disponível. */
const notUnavailable = (n: any) => n.last_is_available !== false;

/**
 * Setores de UMA unidade indexados por id e parentesco. A base tem todas as
 * unidades: percorrê-la inteira a cada nó travava a tela.
 */
interface Graph {
    nodes: any[];
    byId: Map<string, any>;
    parents: Map<string, any[]>;
    children: Map<string, any[]>;
}

/** Posição de cada setor na lista e os setores de cada unidade (montado uma vez por lista). */
interface NodeIndex {
    position: Map<string, number>;
    byUnit: Map<string, number[]>;
}
const indexes = new WeakMap<any[], NodeIndex>();

const indexOf = (nodes: any[]): NodeIndex => {
    let index = indexes.get(nodes);
    if (!index) {
        index = { position: new Map(), byUnit: new Map() };
        for (let i = 0; i < nodes.length; i++) {
            index.position.set(String(nodes[i].id), i);
            const unit = String(nodes[i].unit_id);
            const list = index.byUnit.get(unit);
            if (list) list.push(i);
            else index.byUnit.set(unit, [i]);
        }
        indexes.set(nodes, index);
    }
    return index;
};

const nodeOf = (base: AvailabilityBase, nodeId: unknown) => base.nodes[indexOf(base.nodes).position.get(String(nodeId)) ?? -1];

const unitGraph = (base: AvailabilityBase, unitId: unknown, copy = false): Graph => {
    const own = (indexOf(base.nodes).byUnit.get(String(unitId)) ?? []).map(i => base.nodes[i]);
    const nodes = copy ? own.map(n => ({ ...n })) : own;
    const byId = new Map<string, any>(nodes.map(n => [String(n.id), n]));
    const parentIds = new Map<string, Set<string>>();
    const link = (child: unknown, parent: unknown) => {
        if (parent === null || parent === undefined || !byId.has(String(child))) return;
        const set = parentIds.get(String(child)) ?? new Set<string>();
        parentIds.set(String(child), set.add(String(parent)));
    };
    nodes.forEach(n => link(n.id, n.parent_id));
    base.links.forEach(l => link(l.unit_asset_tag_id, l.parent_id));
    const parents = new Map<string, any[]>();
    const children = new Map<string, any[]>();
    for (const [childId, ids] of parentIds) {
        const found = Array.from(ids).map(id => byId.get(id)).filter(Boolean);
        parents.set(childId, found);
        found.forEach(p => children.set(String(p.id), [...(children.get(String(p.id)) ?? []), byId.get(childId)]));
    }
    return { nodes, byId, parents, children };
};

const parentsOf = (graph: Graph, node: any): any[] => graph.parents.get(String(node.id)) ?? [];

const descendantsOf = (graph: Graph, rootId: unknown): any[] => {
    const found = new Map<string, any>();
    const queue = [String(rootId)];
    while (queue.length) {
        for (const child of graph.children.get(queue.shift()!) ?? []) {
            if (!activeNode(child) || found.has(String(child.id))) continue;
            found.set(String(child.id), child);
            queue.push(String(child.id));
        }
    }
    return Array.from(found.values());
};

const forced = (n: any) => n.cascade_parent_id !== null && n.cascade_parent_id !== undefined && !same(n.cascade_parent_id, n.id);
const driven = (n: any) => n.cascade_parent_id !== null && n.cascade_parent_id !== undefined;

const cascadeInfo = (graph: Graph, nodeId: unknown): { underCascade: boolean; cascadeRootName: string | null } => {
    const node = graph.byId.get(String(nodeId));
    if (!node) return { underCascade: false, cascadeRootName: null };
    const parents = parentsOf(graph, node);
    const underCascade = (parents.length > 0 && parents.every(driven)) || forced(node);
    if (!underCascade) return { underCascade: false, cascadeRootName: null };
    const rootOf = (n: any) => graph.byId.get(String(n.cascade_parent_id))?.asset_tag_tag_sub_description;
    const name = (forced(node) ? rootOf(node) : undefined) ?? parents.filter(driven).map(rootOf).find(Boolean);
    return { underCascade: true, cascadeRootName: name ?? null };
};

const unitOfNode = (base: AvailabilityBase, nodeId: unknown) => nodeOf(base, nodeId)?.unit_id;

export const cascadeInfoFromBase = (base: AvailabilityBase, nodeId: string) =>
    cascadeInfo(unitGraph(base, unitOfNode(base, nodeId)), nodeId);

/** Aplica um informe pendente. Antigo ou em setor bloqueado: a base não muda. */
export const applyReportToBase = (source: AvailabilityBase, report: AvailabilityReport, photoUrl?: string): AvailabilityBase => {
    const graph = unitGraph(source, unitOfNode(source, report.unitAssetTagId), true);
    const node = graph.byId.get(String(report.unitAssetTagId));
    if (!node || cascadeInfo(graph, node.id).underCascade) return source;

    const newer = (n: any) => !!n.last_reported_at && String(n.last_reported_at).replace('T', ' ') > report.reportedAt.replace('T', ' ');
    const descendants = descendantsOf(graph, node.id);
    if (newer(node) || (!report.isAvailable && descendants.some(newer))) return source;

    const reasonId = report.reasonId ? Number(report.reasonId) : null;
    const reporter = source.users.find(u => same(u.id, report.reportedById));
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
        // Em camadas: um nó só é forçado quando TODOS os pais estão indisponíveis.
        for (let changed = true; changed;) {
            const candidates = descendants.filter(c => {
                if (driven(c) || !notUnavailable(c)) return false;
                const parents = parentsOf(graph, c);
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
            const releasable = graph.nodes.filter(c => forced(c) && c.pre_cascade_state && parentsOf(graph, c).some(notUnavailable));
            changed = releasable.length > 0;
            for (const c of releasable) {
                const before = c.pre_cascade_state;
                Object.assign(c, before, { cascade_parent_id: null, pre_cascade_state: null });
            }
        }
    }

    // Só os setores da unidade mudam; a ordem da lista (e o índice) é a mesma.
    const index = indexOf(source.nodes);
    const nodes = source.nodes.slice();
    for (const changed of graph.nodes) nodes[index.position.get(String(changed.id))!] = changed;
    indexes.set(nodes, index);
    return { ...source, nodes };
};

/**
 * Troca os setores e vínculos de UMA unidade pelos que o servidor devolveu.
 * Sem diferença, devolve a própria base (nada a gravar).
 */
export const replaceUnitStatus = (
    base: AvailabilityBase, unitId: unknown, status: Pick<AvailabilityBase, 'nodes' | 'tagViews' | 'links'>,
): AvailabilityBase => {
    const oldNodes = base.nodes.filter(n => same(n.unit_id, unitId));
    const ids = new Set([...oldNodes, ...status.nodes].map(n => String(n.id)));
    const ofUnit = (l: any) => ids.has(String(l.unit_asset_tag_id));
    const signature = (...lists: any[][]) => JSON.stringify(lists.map(list => list.map(row => JSON.stringify(row)).sort()));
    if (signature(oldNodes, base.tagViews.filter(v => same(v.unit_id, unitId)), base.links.filter(ofUnit))
        === signature(status.nodes, status.tagViews, status.links)) return base;
    return {
        ...base,
        nodes: [...base.nodes.filter(n => !same(n.unit_id, unitId)), ...status.nodes],
        tagViews: [...base.tagViews.filter(v => !same(v.unit_id, unitId)), ...status.tagViews],
        links: [...base.links.filter(l => !ofUnit(l)), ...status.links],
    };
};

// ── Leituras das telas a partir da base ─────────────────────────────────────

/**
 * Linha completa de um setor: as colunas da tabela, os nomes que só a visão tem e
 * a situação atual do nó (a base aplica informes nos nós).
 */
const viewRow = (base: AvailabilityBase, view: any, node: any) => {
    if (!node) return view;
    const reason = base.reasons.find(r => same(r.id, node.last_asset_unavailable_reason_id));
    const current = Object.fromEntries(Object.entries(node).filter(([k]) => k.startsWith('last_') || k === 'local_photo_url'));
    return { ...node, ...view, ...current, last_asset_unavailable_reason_description: reason?.description ?? null };
};

const unitRow = (base: AvailabilityBase, unitId: unknown) => base.units.find(u => same(u.id, unitId));

export const unitTagGroupsFromBase = (base: AvailabilityBase, unitId: string) => {
    const graph = unitGraph(base, unitId);
    return mapUnitAssetTagGroups(
        base.tagViews.filter(v => same(v.unit_id, unitId)).map(v => viewRow(base, v, graph.byId.get(String(v.id)))),
    );
};

export const unitTagItemsFromBase = (base: AvailabilityBase, unitId: string, assetTagId: string) => {
    const graph = unitGraph(base, unitId);
    const rows = graph.nodes
        .filter(n => same(n.asset_tag_id, assetTagId) && !isTrue(n.is_deleted))
        .sort((a, b) => String(a.asset_tag_tag_sub_description || '').localeCompare(String(b.asset_tag_tag_sub_description || '')));
    return mapUnitAssetTagItems(rows, base.companies, base.reasons, base.users)
        .map(item => ({ ...item, ...cascadeInfo(graph, item.id) }));
};

export const unitTagDetailFromBase = (base: AvailabilityBase, id: string) => {
    const view = base.tagViews.find(v => same(v.id, id));
    if (!view) return null;
    const row = viewRow(base, view, nodeOf(base, id));
    const unit = unitRow(base, row.unit_id);
    return mapUnitAssetTagDetail(row, unit ?? null, unit?.client_name ?? null);
};
