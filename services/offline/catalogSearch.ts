/**
 * Buscas de catálogo no aparelho primeiro (conexão lenta). O servidor é
 * consultado quando a busca local não basta; se falhar ou passar do prazo,
 * vale o que o aparelho tem.
 */
import { withDeadline } from './deadline';
import { materialsCatalogKey, vehiclesCatalogKey } from './offlineFlowOps';
import { MATERIALS_CATALOG_LIMIT, VEHICLES_CATALOG_LIMIT, filterMaterials, filterVehicles, searchAssetsOffline } from './offlineCatalog';
import { OFFLINE_COLLECTIONS, type OfflineStore } from './store/offlineStore';

export interface LocalSearch<T> {
    items: T[];
    /** O catálogo atingiu o teto do download: pode faltar item. */
    capped: boolean;
    savedAt: number | null;
}

const deviceDates = new WeakMap<object, number>();

/** Marca uma lista como vinda do aparelho. */
export const markDeviceList = <T>(list: T[], savedAt: number | null): T[] => {
    if (savedAt !== null) deviceDates.set(list, savedAt);
    return list;
};

/** Data do catálogo quando a lista devolvida veio do aparelho. */
export const deviceCatalogDate = (list: unknown): number | null =>
    (typeof list === 'object' && list && deviceDates.get(list)) || null;

/** Falha de rede (lançada ou engolida pelo serviço) → `onFailure`, se houver o que devolver. */
const guardNetwork = <T>(server: () => Promise<T>, failureCount: () => number, onFailure: () => Promise<T | undefined>) =>
    async (): Promise<T> => {
        const before = failureCount();
        try {
            const value = await server();
            if (failureCount() === before) return value;
            return (await onFailure()) ?? value;
        } catch (error) {
            if (failureCount() === before) throw error;
            const copy = await onFailure();
            if (copy === undefined) throw error;
            return copy;
        }
    };

export const searchCatalogFirst = async <T>(input: {
    readLocal: () => Promise<LocalSearch<T> | null>;
    server: () => Promise<T[]>;
    failureCount: () => number;
    deadlineMs?: number;
}): Promise<T[]> => {
    const found = await input.readLocal().catch(() => null);
    if (!found) return input.server();
    const device = async (): Promise<T[]> => markDeviceList<T>(found.items, found.savedAt);
    if (found.items.length && !found.capped) return device();
    return withDeadline<T[]>(guardNetwork<T[]>(input.server, input.failureCount, device), device, input.deadlineMs);
};

const savedAtOf = async (store: OfflineStore, key: string): Promise<number | null> => {
    const meta = await store.get<{ savedAt?: number }>(OFFLINE_COLLECTIONS.catalog, `meta:${key}`).catch(() => null);
    return typeof meta?.savedAt === 'number' ? meta.savedAt : null;
};

const readCatalog = async (store: OfflineStore, key: string): Promise<any[] | null> =>
    (await store.get<any[]>(OFFLINE_COLLECTIONS.catalog, key).catch(() => null)) || null;

export const readLocalMaterials = async (
    store: OfflineStore,
    search: string = '',
    page: number = 0,
    pageSize: number = 20,
    providerId?: string,
): Promise<LocalSearch<any> | null> => {
    if (!providerId) return null;
    const key = materialsCatalogKey(providerId);
    const catalog = await readCatalog(store, key);
    if (!catalog) return null;
    const from = page * pageSize;
    return {
        items: filterMaterials(catalog, search).slice(from, from + pageSize),
        capped: catalog.length >= MATERIALS_CATALOG_LIMIT,
        savedAt: await savedAtOf(store, key),
    };
};

export const readLocalVehicles = async (
    store: OfflineStore,
    search: string = '',
    companyId?: string,
    limit: number = 50,
): Promise<LocalSearch<any> | null> => {
    if (!companyId) return null;
    const key = vehiclesCatalogKey(companyId);
    const catalog = await readCatalog(store, key);
    if (!catalog) return null;
    return {
        items: filterVehicles(catalog, search).slice(0, limit),
        capped: catalog.length >= VEHICLES_CATALOG_LIMIT,
        savedAt: await savedAtOf(store, key),
    };
};

/**
 * Buscas que o aparelho não cobre por inteiro (ativos sem unidade, unidades):
 * servidor com prazo; lista local vazia vale como "sem cópia".
 */
export const searchServerFirst = <T>(input: {
    server: () => Promise<T[]>;
    readLocal: () => Promise<T[]>;
    failureCount: () => number;
    deadlineMs?: number;
}): Promise<T[]> => {
    const device = async (): Promise<T[] | undefined> => {
        const list = await input.readLocal().catch(() => [] as T[]);
        return list.length ? list : undefined;
    };
    return withDeadline<T[]>(guardNetwork<T[]>(input.server, input.failureCount, device), device, input.deadlineMs);
};

/** Teto de ativos por unidade (limite de getAssets). */
const UNIT_ASSETS_LIMIT = 5000;

/** null = o catálogo não responde: sem unidade, com setor ou escopo de clientes, ou não baixada. */
export const readLocalAssets = async (
    store: OfflineStore,
    search: string = '',
    unitId?: string,
    tagId?: string,
    scope?: Array<string | number> | null,
): Promise<LocalSearch<any> | null> => {
    if (!unitId || tagId || scope) return null;
    const key = `assets:unit:${unitId}`;
    const catalog = await readCatalog(store, key);
    if (!catalog) return null;
    return {
        items: await searchAssetsOffline(store, search, unitId),
        capped: catalog.length >= UNIT_ASSETS_LIMIT,
        savedAt: await savedAtOf(store, key),
    };
};
