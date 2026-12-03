import { dataService } from '../dataService';
import { getOfflineStore, isOnline } from './offlineConfig';
import { OFFLINE_COLLECTIONS } from './store/offlineStore';
import { materialsCatalogKey, vehiclesCatalogKey } from './offlineFlowOps';
import { MATERIALS_CATALOG_LIMIT, VEHICLES_CATALOG_LIMIT } from './offlineCatalog';
import { readAvailabilityBase, saveAvailabilityBase } from './availabilityStore';
import { planAvailability, toAvailabilityVersions, type AvailabilityVersions } from './availabilitySyncPlan';
import { refreshUnitOnDevice } from './unitStatusRefresh';
import { serverData } from './serverData';

/**
 * Download dos catálogos usados sem internet (busca local), com a data do
 * último download guardada à parte ("meta:<chave>"). maxAgeMs = 0 força baixar.
 *
 * Usado pelo "Preparar para campo" (força) e pelo download automático
 * (offlineAutoSync — respeita a idade, catálogo pesado no máximo 1x/dia).
 */

/** Ativos de uma unidade (getAssets('all', '', unitId)) — base para incluir ativo offline. */
export const unitAssetsCatalogKey = (unitId: unknown) => `assets:unit:${String(unitId ?? '')}`;

const metaKey = (key: string) => `meta:${key}`;

export const catalogSavedAt = async (key: string): Promise<number | null> => {
    try {
        const meta = await getOfflineStore().get<{ savedAt: number }>(OFFLINE_COLLECTIONS.catalog, metaKey(key));
        return typeof meta?.savedAt === 'number' ? meta.savedAt : null;
    } catch {
        return null;
    }
};

const isFresh = async (key: string, maxAgeMs: number) => {
    if (maxAgeMs <= 0) return false;
    const savedAt = await catalogSavedAt(key);
    return savedAt !== null && Date.now() - savedAt < maxAgeMs;
};

const saveCatalog = async (key: string, list: unknown[]) => {
    const store = getOfflineStore();
    await store.put(OFFLINE_COLLECTIONS.catalog, key, list);
    await store.put(OFFLINE_COLLECTIONS.catalog, metaKey(key), { savedAt: Date.now(), count: list.length });
};

export const removeCatalog = async (key: string) => {
    const store = getOfflineStore();
    await store.delete(OFFLINE_COLLECTIONS.catalog, key).catch(() => undefined);
    await store.delete(OFFLINE_COLLECTIONS.catalog, metaKey(key)).catch(() => undefined);
};

/** true = baixou; false = já estava em dia. */
export const downloadMaterialsCatalog = async (providerId: string, maxAgeMs = 0): Promise<boolean> => {
    const key = materialsCatalogKey(providerId);
    if (await isFresh(key, maxAgeMs)) return false;
    // Páginas de 1.000: o PostgREST corta respostas maiores (max_rows) sem avisar.
    const PAGE = 1000;
    const list: unknown[] = [];
    for (let page = 0; list.length < MATERIALS_CATALOG_LIMIT; page++) {
        const chunk = await serverData(dataService).getAvailableMaterials('', page, PAGE, providerId);
        list.push(...chunk);
        if (chunk.length < PAGE) break;
    }
    await saveCatalog(key, list);
    return true;
};

export const downloadVehiclesCatalog = async (companyId: string, maxAgeMs = 0): Promise<boolean> => {
    const key = vehiclesCatalogKey(companyId);
    if (await isFresh(key, maxAgeMs)) return false;
    const list = await serverData(dataService).searchVehicles('', companyId, VEHICLES_CATALOG_LIMIT);
    await saveCatalog(key, list || []);
    return true;
};

/** Devolve os ativos baixados (ou os já guardados, se ainda em dia). */
export const downloadUnitAssets = async (unitId: string, maxAgeMs = 0): Promise<any[]> => {
    const key = unitAssetsCatalogKey(unitId);
    if (await isFresh(key, maxAgeMs)) {
        return (await getOfflineStore().get<any[]>(OFFLINE_COLLECTIONS.catalog, key).catch(() => null)) || [];
    }
    const list = await serverData(dataService).getAssets('all', '', unitId);
    await saveCatalog(key, list || []);
    return list || [];
};

/**
 * Tela de pesquisa de unidades sem internet: opções dos filtros, clientes e a
 * lista completa de unidades. As chamadas têm os mesmos argumentos das da tela
 * (o cache é por argumentos).
 */
export const downloadUnitSearchBase = async (): Promise<void> => {
    const [systemsParent, typesParent, , , units] = await Promise.all([
        serverData(dataService).getSystemsParent(),
        serverData(dataService).getUnitTypesParent(),
        serverData(dataService).getUnitsStatuses(),
        serverData(dataService).getClients(),
        serverData(dataService).getUnitsForSearch('all'),
    ]);
    // O serviço devolve [] quando falha: sem lista, a próxima rodada tenta de novo.
    if (!units?.length) throw new Error('Lista de unidades não baixada');
    await Promise.all([
        ...(systemsParent || []).map(s => serverData(dataService).getSystems(String(s.id))),
        ...(typesParent || []).map(t => serverData(dataService).getUnitTypes(String(t.id))),
    ]);
};

const STATUS_MIN_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Base das telas de unidade e disponibilidade (todas as unidades e setores).
 * `statusOnly`: atualiza só a situação dos setores, mantendo o restante.
 * `force`: baixa a situação mesmo que tenha sido baixada há pouco.
 */
export const downloadAvailabilityBase = async (statusOnly = false, force = false): Promise<void> => {
    const current = statusOnly ? await readAvailabilityBase() : null;
    // Reconexões seguidas (sinal oscilando) não baixam tudo de novo.
    if (!force && current?.statusAt && Date.now() - current.statusAt < STATUS_MIN_INTERVAL_MS) return;
    const base = current
        ? { ...current, ...(await serverData(dataService).getUnitAvailabilityStatus()) }
        : await serverData(dataService).getUnitAvailabilityBase();
    if (!base.nodes?.length || !base.units?.length) throw new Error('Dados de disponibilidade não baixados');
    await saveAvailabilityBase({ ...base, statusAt: Date.now() });
};

const readAvailabilityVersions = async (): Promise<AvailabilityVersions | null> => {
    try {
        return toAvailabilityVersions(await serverData(dataService).getOfflineDataVersions(['disp_cadastros', 'disp_unidade']));
    } catch (e) {
        console.warn('[offline] versões da disponibilidade indisponíveis:', e);
        return null;
    }
};

/**
 * Baixa o que mudou na disponibilidade e atualiza `saved`. As versões são lidas
 * antes do download: o que mudar durante ele é baixado na rodada seguinte.
 */
export const syncAvailability = async (
    saved: { availabilityAt?: number; availabilityVersions?: AvailabilityVersions },
    reconnect: boolean,
): Promise<void> => {
    const remote = await readAvailabilityVersions();
    const plan = planAvailability({
        hasBase: !!(await readAvailabilityBase()),
        savedAt: saved.availabilityAt,
        saved: saved.availabilityVersions,
        remote,
        now: Date.now(),
        reconnect,
    });

    if (plan.action === 'none') return;
    if (plan.action === 'full') {
        await downloadAvailabilityBase();
        saved.availabilityAt = Date.now();
        saved.availabilityVersions = remote ?? undefined;
        return;
    }

    const allStatus = async () => {
        await downloadAvailabilityBase(true, !!remote);
        // Só as unidades: os cadastros e a data da base completa não mudam aqui.
        if (remote && saved.availabilityVersions) saved.availabilityVersions = { ...saved.availabilityVersions, units: remote.units };
    };
    if (plan.action === 'status') return allStatus();

    const units = { ...saved.availabilityVersions!.units };
    let missed = false;
    for (const id of plan.unitIds) {
        if (!(await refreshUnitOnDevice(id))) missed = true;
        else if (remote!.units[id] === undefined) delete units[id];
        else units[id] = remote!.units[id];
    }
    saved.availabilityVersions = { ...saved.availabilityVersions!, units };
    if (!missed) return;
    if (!isOnline()) throw new Error('Situação de unidades não baixada');
    await allStatus();
};

/**
 * Cadastros de apoio usados ao encerrar/suspender visitas e ao escolher equipes:
 * motivos de suspensão, causas da OS e equipes. As chamadas têm os mesmos
 * argumentos das telas (o cache é por argumentos).
 */
export const downloadReferenceData = async (companyId?: string, departmentId?: string): Promise<void> => {
    const calls: Promise<unknown>[] = [
        serverData(dataService).getSuspendedReasons(),
        serverData(dataService).getOrderCauseReasons(),
        serverData(dataService).getCauseReasons(),
        serverData(dataService).getTeams(),
    ];
    if (departmentId) {
        calls.push(serverData(dataService).getTeams(undefined, departmentId), serverData(dataService).getTeamsByDepartment(departmentId));
    }
    if (companyId) calls.push(serverData(dataService).getTeamsByCompany(companyId));
    const results = await Promise.allSettled(calls);
    const failed = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined;
    if (failed) throw failed.reason;
};
