import type { AvailabilityReport } from '../../types';
import { getPublicImageUrl } from '../media/imageUtils';
import { applyReportToBase, cascadeInfoFromBase, unitTagDetailFromBase, unitTagGroupsFromBase, unitTagItemsFromBase, type AvailabilityBase } from './availabilityBase';
import { readAvailabilityBase } from './availabilityStore';
import { isOfflineSupported, isOnline } from './offlineConfig';
import { getLocalOfflineFileUrl } from './offlineFileUrls';
import { getOutbox } from './offlineSync';
import { OfflineCacheMissError } from './readCache';
import { refreshUnitOnDevice, setUnitStatusSource } from './unitStatusRefresh';

/**
 * Telas de unidade e disponibilidade sem internet (ou com informe ainda não
 * enviado): saem da base baixada em lote, com os informes da fila aplicados na
 * hora da leitura — descartar um informe desfaz sozinho o efeito dele.
 */
export const AVAILABILITY_METHOD = 'submitUnitAvailability';

type AnyFn = (...args: any[]) => any;

/** Informes ainda não enviados, na ordem em que foram feitos (recusados não contam). */
const pendingReports = async (): Promise<{ report: AvailabilityReport; photo?: string }[]> => {
    const ops = (await getOutbox()?.list().catch(() => [])) || [];
    return ops
        .filter(o => o.method === AVAILABILITY_METHOD && o.status !== 'conflict')
        .map(o => ({ report: o.args[0] as AvailabilityReport, photo: (o.args[1] as { name?: string } | null)?.name }));
};

/** Última combinação base + fila: as telas pedem várias leituras seguidas. */
let lastApplied: { base: AvailabilityBase; key: string; result: AvailabilityBase } | null = null;

const withPending = (base: AvailabilityBase, pending: { report: AvailabilityReport; photo?: string }[]) => {
    if (!pending.length) return base;
    const key = pending.map(p => `${p.report.offlineUuid}:${p.photo ?? ''}:${p.photo ? getLocalOfflineFileUrl(p.photo) ?? '' : ''}`).join('|');
    if (lastApplied?.base === base && lastApplied.key === key) return lastApplied.result;
    const result = pending.reduce((current, p) => applyReportToBase(current, p.report, p.photo ? getLocalOfflineFileUrl(p.photo) || undefined : undefined), base);
    lastApplied = { base, key, result };
    return result;
};

/** Mesmos filtros de `getUnits`: situação, busca e clientes do usuário. */
const unitsFromBase = (base: AvailabilityBase, filter: string = 'active', search: string = '', scope?: Array<string | number> | null) => {
    if (Array.isArray(scope) && !scope.length) return [];
    const allowed = scope ? new Set(scope.map(String)) : null;
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    return base.units
        .filter(u => (filter === 'active' ? u.is_available !== false : filter === 'inactive' ? u.is_available === false : true))
        .filter(u => !allowed || (u.clients_ids || []).some((id: unknown) => allowed.has(String(id))))
        .filter(u => terms.every(t => String(u.description_full ?? '').toLowerCase().includes(t)))
        .map(u => unitFromBase(base, String(u.id)));
};

const unitFromBase = (base: AvailabilityBase, id: string) => {
    const u = base.units.find(x => String(x.id) === String(id));
    if (!u) return null;
    const text = (v: unknown) => (v === null || v === undefined ? undefined : String(v));
    const clientsIds: string[] = (u.clients_ids || []).map(String);
    return {
        id: String(u.id), clientId: clientsIds[0] || text(u.client_id), clientsIds, clientName: u.client_name,
        description: u.description, descriptionFull: u.description_full, code: u.code,
        installationCodePowerSupply: u.installation_code_power_supply, addressFull: u.address_full,
        latitude: u.latitude, longitude: u.longitude,
        unitTypeParentId: text(u.unit_type_parent_id), unitTypeId: text(u.unit_type_id),
        typeName: u.unit_type_parent_description, subTypeName: u.unit_type_child_description,
        systemParentId: text(u.system_parent_id), systemId: text(u.system_id),
        systemParentName: u.system_parent_description, systemName: u.system_child_description,
        imgFilePath: u.img_file_path, imgFileName: u.img_file_name,
        statusId: text(u.status_id) || '1', statusName: u.status_description,
        logoUrl: getPublicImageUrl(u.img_file_path, u.img_file_name, { width: 800, height: 800, resize: 'contain' }),
    };
};

/** Unidade a que a leitura se refere (para saber se há informe pendente nela). */
const unitOfTag = (base: AvailabilityBase, tagId: unknown) =>
    String(base.nodes.find(n => String(n.id) === String(tagId))?.unit_id ?? '');

interface BaseRead {
    unit: (base: AvailabilityBase, args: any[]) => string;
    read: (base: AvailabilityBase, args: any[]) => unknown;
}

const BASE_READS: Record<string, BaseRead> = {
    getUnitById: { unit: () => '', read: (b, a) => unitFromBase(b, a[0]) },
    getUnits: { unit: () => '', read: (b, a) => unitsFromBase(b, a[0], a[1], a[2]) },
    getAssetsUnavailableReasons: { unit: () => '', read: b => b.reasons },
    getUnitAssetTags: { unit: (_b, a) => String(a[0]), read: (b, a) => unitTagGroupsFromBase(b, String(a[0])) },
    getUnitAssetTagsItems: { unit: (_b, a) => String(a[0]), read: (b, a) => unitTagItemsFromBase(b, String(a[0]), String(a[1])) },
    getUnitAssetTagItemById: { unit: (b, a) => unitOfTag(b, a[0]), read: (b, a) => unitTagDetailFromBase(b, String(a[0])) },
    getUnitAssetTagCascadeInfo: { unit: (b, a) => unitOfTag(b, a[0]), read: (b, a) => cascadeInfoFromBase(b, String(a[0])) },
};

export const installAvailabilityReads = (target: Record<string, any>): void => {
    if (typeof target.getUnitAvailabilityStatus === 'function') {
        setUnitStatusSource(unitId => target.getUnitAvailabilityStatus(unitId));
    }
    for (const [name, spec] of Object.entries(BASE_READS)) {
        const original = target[name] as AnyFn | undefined;
        if (typeof original !== 'function') continue;
        target[name] = async function (this: unknown, ...args: any[]) {
            if (!isOfflineSupported()) return original.apply(this, args);
            const pending = await pendingReports();
            const online = isOnline();
            const stored = await readAvailabilityBase();
            if (online) {
                // Com internet, só a unidade com informe pendente usa a cópia do aparelho.
                const unit = stored ? spec.unit(stored, args) : '';
                if (!stored || !unit || !pending.some(p => String(p.report.unitId) === unit)) {
                    // A cópia acompanha o que a tela mostra: sem isso, ao cair a
                    // conexão voltariam os dados do último download.
                    if (unit) void refreshUnitOnDevice(unit);
                    return original.apply(this, args);
                }
            }
            if (!stored) throw new OfflineCacheMissError(name);
            return spec.read(withPending(stored, pending), args);
        };
    }

    const moved = target.getMovedAssetsByUnitAssetTagId as AnyFn | undefined;
    if (typeof moved === 'function') {
        target.getMovedAssetsByUnitAssetTagId = async function (this: unknown, ...args: any[]) {
            if (!isOfflineSupported() || isOnline()) return moved.apply(this, args);
            return [];
        };
    }
};
