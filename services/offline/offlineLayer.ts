import { toast } from 'sonner';
import { cachedRead, findInCachedReads, OfflineCacheMissError, readCached, type ReadCacheDeps } from './readCache';
import { getOfflineStore, isOfflinePlatform, isOfflineSupported, isOnline } from './offlineConfig';
import { loadPersistedOfflineGate } from './offlineGate';
import { networkFailureCount } from './networkFailures';
import { OFFLINE_OPS, registerOfflineOps, setOfflineOpsStore, visitOfOva, type OfflineOpContext, type OfflineOpSpec } from './offlineOps';
import { OFFLINE_FLOW_OPS, TMP_PREFIX, isTmpId } from './offlineFlowOps';
import { replaceDeep } from './syncEngine';
import { findIdByOfflineUuid } from '../core/offlineUuidInsert';
import { searchAssetsOffline, searchMaterialsOffline, searchUnitsOffline, searchVehiclesOffline } from './offlineCatalog';
import { OFFLINE_FILE_OPS } from './offlineFileOps';
import { OFFLINE_FUEL_OPS } from './offlineFuelOps';
import { deleteOfflineFile, initOfflineFiles, isOfflineFileRef } from './offlineFiles';
import {
    getOfflineSyncState,
    getOutbox,
    hasUnsentFor,
    hasUnsentForScope,
    initOfflineSync,
    scheduleSync,
    startOfflineSync,
    syncNow,
} from './offlineSync';
import { readStoredSessionUserId } from '../core/supabase';
import { networkService } from '../core/networkService';
import { createOfflineSavedNotice } from './offlineSavedNotice';
import { markDeviceList, readLocalAssets, readLocalMaterials, readLocalVehicles, searchCatalogFirst, searchServerFirst } from './catalogSearch';
import { liveRead, markCopiesStale, markDeviceWrite, usesDeadline } from './liveRead';
import { registerServerMethod } from './serverData';
import { installAvailabilityReads } from './offlineAvailabilityReads';
import { OFFLINE_AVAILABILITY_OPS } from './offlineAvailabilityOps';

/**
 * Camada offline instalada sobre o dataService (F1).
 *
 * As views continuam chamando só o dataService. Com o modo offline disponível
 * (offlineConfig.isOfflineSupported), os métodos abaixo passam a:
 *   - LEITURA  (grupo A do inventário): rede primeiro, cache como reserva;
 *   - GRAVAÇÃO grupo B (offlineOps.ts) e arquivos D (offlineFileOps.ts, F3):
 *     sem internet → fila (outbox), o cache é atualizado e a tela segue; o
 *     syncEngine envia ao reconectar;
 *   - demais GRAVAÇÕES (C–F): offline, recusadas com aviso; online, esperam a
 *     fila esvaziar — "Relatar" não passa na frente de alterações pendentes.
 * Com o modo offline indisponível, nada muda: o método original é chamado.
 *
 * Inventário: docs/OFFLINE_MODO_CAMPO.md.
 */

/** Grupo A — leituras da visita (+ apoio usado na abertura do app). */
export const OFFLINE_READ_METHODS = [
    // Visita
    'getActiveOrderVisit',
    'getOrderVisitById',
    'getOrderVisitTeam',
    'getVisitSetupConfirmation',
    'getOrderById',
    'getContractManagers',
    'isUserContractManager',
    'getContractEvaluationRequirements',
    'getVisitEvaluations',
    'checkContractUsesManus',
    'getSuspendedReasons',
    'getOrderCauseReasons',
    'getCauseReasons',
    // Equipes (cadastro de apoio baixado pelo download automático)
    'getTeams',
    'getTeamsByCompany',
    'getTeamsByDepartment',
    'getUsers',
    'getUserPermissions',
    // Cargos (código abaixo do nome e no relatório da visita)
    'getCompanyJobs',
    'getUserCompanyJobs',
    'getOrderVisitApprovalJobs',
    // Ativos
    'getOrderVisitAssets',
    'getOrderVisitAssetById',
    'getOrderVisitAssetActivities',
    'getOrderVisitAssetMaterials',
    'getActivitiesByOrderType',
    'getAssetAlerts',
    'getAssetStatuses',
    'getAssetPriorities',
    'getAssetTagSubLocations',
    'getClients',
    'getUnitsByClient',
    'getAssetTagsByUnit',
    // Pesquisa de unidades (downloadUnitSearchBase)
    'getSystemsParent',
    'getSystems',
    'getUnitTypesParent',
    'getUnitTypes',
    'getUnitsStatuses',
    'getUnitsForSearch',
    'getManualsWithFilesForAssets',
    // Checklist / planos
    'getMaintenancePlans',
    'getMaintenancePlanSections',
    'getMaintenancePlanSectionActivities',
    'getMaintenanceChecklistItems',
    'getMaintenanceChecklistItemsByVisit',
    'getGlobalMaintenanceChecklistItems',
    // Materiais
    'getProviderCompanyByOvAssetId',
    // Serviços
    'getOrderVisitServices',
    'getContractServices',
    'getContractAdFactors',
    // Veículos
    'getOrderVisitVehicles',
    'getPreviousVehicleOdometer',
    'getRentalContracts',
    // Meu Painel (cards Serviços/Visitas, visita em andamento): sem cache, offline cada uma tentava a
    // rede e a tela esperava todas falharem antes de mostrar a visita em destaque.
    'getOrdersByLeader',
    'getVisitsByLeader',
    'getOpenChatVisitsForUser',
    'getMyDaySchedule',
    'getTeamRanking',
    // Abastecimento de combustível (Meu Painel › Abastecimentos e o lançamento).
    'getFuelExpensesByUser',
    'getVehicleCostTypes',
    'getRentalPeriods',
    'getMaxVehicleOdometer',
] as const;

/** Grupos B–F — gravações da visita (B vai para a fila; C–F, ver acima). */
export const OFFLINE_WRITE_METHODS = [
    // B — simples
    'submitUnitAvailability', // informe de disponibilidade (offlineAvailabilityOps)
    'updateOrderVisitAsset',
    'updateOrderVisitAssetPlan',
    'updateOrderVisitAssetProgress',
    'updateMaterialInAsset',
    'updateOrderVisitService',
    'updateVehicleKm',
    'updateVehicleDiscount',
    'updateAssetAlert',
    'toggleOrderVisitAssetActivity',
    'upsertMaintenanceChecklistItem',
    'deleteMaintenanceChecklistItem',
    // C — inserts / remoções
    'addMaterialToAsset',
    'addServiceToOrderVisit',
    'addVehicleToOrderVisit',
    'addIdleToOrderVisit',
    'addAssetToOrderVisit',
    'removeMaterialFromAsset',
    'removeServiceFromOrderVisit',
    'removeVehicleFromOrderVisit',
    'removeAssetFromOrderVisit',
    'addTeamMember',
    'removeTeamMember',
    'confirmVisitSetup',
    // D — arquivos
    'uploadOrderVisitAssetPhoto',
    'removeOrderVisitAssetPhoto',
    'updateAssetPhotoFromReport',
    'uploadChecklistImage',
    'removeChecklistImage',
    'saveOrderVisitSignature',
    'uploadVehicleOdometerPhoto',
    'removeVehicleOdometerPhoto',
    'deleteOrderVisitSignature',
    // E — fluxo
    'reportedOrderVisitAsset',
    'updateOrderVisitAssetProcessingStatus',
    'reportOrderVisit',
    'closeOrderVisit',
    'startOrderVisit', // etapa 3: iniciar visita sem internet
    // Abastecimento de combustível sem internet (comprovante + despesa, na fila).
    'uploadFuelExpenseImages',
    'saveRentalExpense',
    // F — só online
    'disapproveOrderVisitAsset',
    'disapproveOrderVisit',
    'markOrderVisitAsRevised',
    'reverseOrderVisitApproval',
    // Aprovação financeira da visita (envio, aprovação, rejeição, reenvio e estorno): só online.
    'submitVisitCosts',
    'approveVisitFinancial',
    'rejectVisitFinancial',
    'resetVisitCostsStatus',
    'revertVisitFinancialApproval',
    'deleteOrderVisit',
    'editVisitTimes',
    'previewOrderVisitAssetSwap',
    'changeOrderVisitAsset',
    'lockOrderVisitAsset',
    'unlockOrderVisitAsset',
] as const;

/**
 * Leituras complementares sem cache (ex.: veículo incluído sem internet): sem
 * aviso, devolvem "vazio" — a tela segue sem o Km anterior / contrato de locação.
 */
const OPTIONAL_READ_FALLBACKS: Record<string, () => unknown> = {
    getPreviousVehicleOdometer: () => null,
    getRentalContracts: () => [],
    // Alertas são informativos: ativo sem alertas baixados segue sem eles.
    getAssetAlerts: () => [],
    // Meu Painel sem cache ainda (nunca aberto com internet): painel vazio, sem aviso de erro.
    getOrdersByLeader: () => [],
    getVisitsByLeader: () => [],
    getOpenChatVisitsForUser: () => [],
    getMyDaySchedule: () => [],
    getTeamRanking: () => [],
    // Abastecimento sem cache: lista vazia; competência travada e base do odômetro são só
    // conferências amigáveis (o servidor valida no envio) e não impedem o lançamento offline.
    getFuelExpensesByUser: () => [],
    getRentalPeriods: () => [],
    getMaxVehicleOdometer: () => null,
};

/**
 * Leituras que as gravações da fila atualizam no aparelho; o primeiro argumento é
 * o id do ativo da visita ("ova") ou da visita ("visit"). Enquanto houver envio
 * pendente dele, vale a cópia do aparelho: o servidor ainda não tem o que foi
 * informado, e buscar nele apagaria a cópia (relatório aparecia vazio).
 */
const DEVICE_FIRST_READS: Record<string, 'ova' | 'visit'> = {
    getOrderVisitAssetById: 'ova',
    getOrderVisitAssetActivities: 'ova',
    getOrderVisitAssetMaterials: 'ova',
    getMaintenanceChecklistItems: 'ova',
    getMaintenanceChecklistItemsByVisit: 'ova',
    getActiveOrderVisit: 'visit',
    getOrderVisitById: 'visit',
    getOrderVisitAssets: 'visit',
    getOrderVisitTeam: 'visit',
    getVisitSetupConfirmation: 'visit',
    getOrderVisitServices: 'visit',
    getOrderVisitVehicles: 'visit',
    getVisitEvaluations: 'visit',
};

const hasPendingRead = (name: string, args: unknown[]): boolean => {
    const kind = DEVICE_FIRST_READS[name];
    return !!kind && hasUnsentForScope(`${kind}:${String(args[0])}`);
};

/** Cópia do aparelho que ainda não pode ser substituída pela do servidor. */
const unsentDeviceCopy = async (name: string, args: unknown[]) => {
    const kind = DEVICE_FIRST_READS[name];
    if (!kind || !hasUnsentForScope(`${kind}:${String(args[0])}`)) return null;
    const hit = await readCached(getOfflineStore(), name, args).catch(() => null);
    return hit && hit.value != null ? hit : null;
};

/**
 * Leituras de um ativo incluído sem internet ("tmp:…" nos argumentos) que o
 * aparelho ainda não tem: o servidor também não teria nada → "vazio".
 */
const TMP_READ_FALLBACKS: Record<string, () => unknown> = {
    // Visita iniciada sem internet (etapa 3), sem resposta no aparelho.
    getOrderVisitTeam: () => [],
    getVisitSetupConfirmation: () => ({ confirmedAt: null, confirmedBy: null }),
    getOrderVisitAssets: () => [],
    getOrderVisitServices: () => [],
    getOrderVisitVehicles: () => [],
    getVisitEvaluations: () => [],
    getPreviousVehicleOdometer: () => null,
    getOrderVisitAssetActivities: () => [],
    getOrderVisitAssetMaterials: () => [],
    getMaintenanceChecklistItems: () => [],
    getMaintenanceChecklistItemsByVisit: () => [],
    getGlobalMaintenanceChecklistItems: () => [],
    getProviderCompanyByOvAssetId: () => null,
};

/**
 * Ativo incluído ou visita iniciada sem internet ("tmp:<uuid>"): enquanto não chegou
 * ao servidor, leituras usam o aparelho e gravações vão para a fila. Depois que
 * chegou, o "tmp:" vira o id real e segue o caminho normal — sem isso a tela
 * consultava o servidor com "tmp:…", recebia vazio ("Ativo não encontrado") e
 * ainda gravava esse vazio no aparelho.
 */
const resolveTmpOva = async (tmp: string): Promise<string | null> => {
    const uuid = tmp.slice(TMP_PREFIX.length);
    try {
        // Ativo incluído offline (etapa 2) ou visita iniciada offline (etapa 3):
        // o uuid é único, então basta procurar nas duas tabelas.
        return (
            (await findIdByOfflineUuid('orders_visits_assets', uuid)) ??
            (await findIdByOfflineUuid('orders_visits', uuid))
        );
    } catch {
        return null;
    }
};
/** O "tmp:" já pode virar id real: online e nada dele (ativo ou visita) ainda na fila. */
const tmpOvaReady = (tmp: string) =>
    isOnline() && !hasUnsentForScope(`ova:${tmp}`) && !hasUnsentForScope(`visit:${tmp}`);

export class OfflineWriteBlockedError extends Error {
    readonly method: string;
    constructor(method: string) {
        super('Sem internet. Esta ação só pode ser feita com conexão.');
        this.name = 'OfflineWriteBlockedError';
        this.method = method;
    }
}

// As views mostram o próprio "Erro ao …"; este aviso explica o motivo real.
// Um por vez (várias chamadas em paralelo falham juntas).
let lastNoticeAt = 0;
const notifyOnce = (message: string) => {
    const now = Date.now();
    if (now - lastNoticeAt < 4000) return;
    lastNoticeAt = now;
    try {
        toast.warning(message, { id: 'offline-notice' });
    } catch {
        /* sem UI (testes) */
    }
};

export const offlineReadDeps = (): ReadCacheDeps => ({
    store: getOfflineStore(),
    isOnline,
    failureCount: networkFailureCount,
    onWriteError: e => console.warn('[offline] falha ao gravar cache:', e),
});

type AnyFn = (...args: any[]) => any;

/** Métodos originais do dataService (sem a camada) — a fila reexecuta estes. */
const originals: Record<string, AnyFn> = {};

const looksLikeNetworkError = (e: any): boolean => {
    const msg = String(e?.message || e || '').toLowerCase();
    return ['failed to fetch', 'network', 'load failed', 'timeout', 'aborted'].some(t => msg.includes(t));
};

export class OfflinePendingSyncError extends Error {
    constructor() {
        super('Há alterações feitas sem internet ainda não enviadas. Aguarde a sincronização (ou resolva as pendências na visita) e tente de novo.');
        this.name = 'OfflinePendingSyncError';
    }
}

// Gravações que não esperam a fila (metadados da própria trava).
const NO_SYNC_GATE = new Set(['lockOrderVisitAsset', 'unlockOrderVisitAsset']);

const opContext = (): OfflineOpContext => ({
    store: getOfflineStore(),
    now: Date.now,
    tempId: () => `tmp:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
});

/** Ativo e visita da operação (trava e barreiras). */
const scopeOf = async (spec: OfflineOpSpec, args: any[]): Promise<{ ovaId?: string; visitId?: string }> => {
    let ovaId: string | undefined;
    let visitId: string | undefined;
    try {
        ovaId = (await spec.ovaId?.(args)) || undefined;
    } catch {
        ovaId = undefined;
    }
    try {
        visitId = (await spec.visitId?.(args)) || (ovaId ? await visitOfOva(ovaId) : undefined) || undefined;
    } catch {
        visitId = undefined;
    }
    return { ovaId, visitId };
};

/** F4: "Relatar"/"Encerrar" com internet também esperam as pendentes do ativo/visita. */
const behindBarrier = async (spec: OfflineOpSpec, args: any[]): Promise<boolean> => {
    if (!spec.barrier) return false;
    const { ovaId, visitId } = await scopeOf(spec, args);
    const scope = spec.barrier === 'ova' ? (ovaId ? `ova:${ovaId}` : '') : visitId ? `visit:${visitId}` : '';
    return !!scope && hasUnsentForScope(scope);
};

const savedNotice = createOfflineSavedNotice();

/** Guarda a gravação na fila, atualiza o cache e devolve o que a tela espera. */
const enqueueWrite = async (name: string, rawArgs: any[]): Promise<unknown> => {
    const spec = OFFLINE_OPS[name];
    const outbox = getOutbox();
    if (!outbox) throw new OfflineWriteBlockedError(name);

    // F3: arquivo → salvo no aparelho com o nome final; na fila vai a referência.
    const args = spec.prepareArgs ? await spec.prepareArgs(rawArgs) : rawArgs;

    // F3: ex.: remover uma foto que ainda não subiu anula o envio dela.
    let cancelled: { method: string; args: unknown[] }[] = [];
    if (spec.cancelsPending) {
        cancelled = await outbox.removeWhere(op => op.status === 'pending' && spec.cancelsPending!(args, op));
        for (const op of cancelled) {
            for (const a of op.args) if (isOfflineFileRef(a)) await deleteOfflineFile(a.name);
        }
    }
    const skip =
        cancelled.length > 0 &&
        (typeof spec.skipIfCancelled === 'function' ? spec.skipIfCancelled(cancelled) : !!spec.skipIfCancelled);

    if (!skip) {
        const { ovaId, visitId } = await scopeOf(spec, args);
        await outbox.enqueue({ method: name, args, userUuid: await readStoredSessionUserId(), ovaId, visitId });
    }

    let value: unknown;
    try {
        value = await spec.applyLocal(opContext(), args);
    } catch (e) {
        console.warn(`[offline] ${name}: alteração na fila, mas o cache local não foi atualizado:`, e);
    }
    savedNotice.show();
    scheduleSync();
    return value;
};

export const installOfflineLayer = (target: Record<string, any>): void => {
    if ((target as any).__offlineLayerInstalled) return;
    Object.defineProperty(target, '__offlineLayerInstalled', { value: true });
    setOfflineOpsStore(getOfflineStore());
    installAvailabilityReads(target);
    networkService.subscribe(s => savedNotice.connectionChanged(s.isConnected));
    registerOfflineOps(OFFLINE_FILE_OPS);
    registerOfflineOps(OFFLINE_FLOW_OPS);
    registerOfflineOps(OFFLINE_FUEL_OPS);
    registerOfflineOps(OFFLINE_AVAILABILITY_OPS);

    // F4: busca de materiais sem internet → catálogo baixado no preparo.
    const originalSearch = target.getAvailableMaterials as AnyFn | undefined;
    if (typeof originalSearch === 'function') {
        target.getAvailableMaterials = function (this: unknown, ...args: any[]) {
            if (!isOfflineSupported()) return originalSearch.apply(this, args);
            const readLocal = () => readLocalMaterials(getOfflineStore(), args[0], args[1], args[2], args[3]);
            if (!isOnline()) {
                return searchMaterialsOffline(getOfflineStore(), args[0], args[1], args[2], args[3])
                    .then(async list => markDeviceList(list, (await readLocal())?.savedAt ?? null));
            }
            return searchCatalogFirst({ readLocal, server: () => originalSearch.apply(this, args), failureCount: networkFailureCount });
        };
        // Download: servidor quando há conexão (nunca o catálogo que ele mesmo está gravando).
        registerServerMethod('getAvailableMaterials', (...args: any[]) =>
            !isOfflineSupported() || isOnline()
                ? originalSearch.apply(target, args)
                : searchMaterialsOffline(getOfflineStore(), args[0], args[1], args[2], args[3]));
    }

    // Inclusão de veículo sem internet → cadastro da empresa baixado no preparo.
    // Associar ativo sem internet: busca de ativos e unidades no catálogo das
    // unidades baixado pelo download automático (assets:unit:<id>).
    const originalGetAssets = target.getAssets as AnyFn | undefined;
    if (typeof originalGetAssets === 'function') {
        target.getAssets = function (this: unknown, ...args: any[]) {
            if (!isOfflineSupported()) return originalGetAssets.apply(this, args);
            const [, search, unitId, tagId, scope] = args;
            const local = () => searchAssetsOffline(getOfflineStore(), search, unitId);
            if (!isOnline()) return local();
            const server = () => originalGetAssets.apply(this, args);
            // Setor e escopo de clientes: a busca local não filtra por eles.
            if (tagId || scope) return server();
            return readLocalAssets(getOfflineStore(), search, unitId).then(found =>
                found
                    ? searchCatalogFirst({ readLocal: async () => found, server, failureCount: networkFailureCount })
                    : searchServerFirst({ server, readLocal: local, failureCount: networkFailureCount }));
        };
        registerServerMethod('getAssets', (...args: any[]) =>
            !isOfflineSupported() || isOnline()
                ? originalGetAssets.apply(target, args)
                : searchAssetsOffline(getOfflineStore(), args[1], args[2]));
    }
    const originalSearchUnits = target.searchUnits as AnyFn | undefined;
    if (typeof originalSearchUnits === 'function') {
        target.searchUnits = function (this: unknown, ...args: any[]) {
            if (!isOfflineSupported()) return originalSearchUnits.apply(this, args);
            const local = () => searchUnitsOffline(getOfflineStore(), args[0], args[1]);
            if (!isOnline()) return local();
            return searchServerFirst({ server: () => originalSearchUnits.apply(this, args), readLocal: local, failureCount: networkFailureCount });
        };
        registerServerMethod('searchUnits', (...args: any[]) =>
            !isOfflineSupported() || isOnline()
                ? originalSearchUnits.apply(target, args)
                : searchUnitsOffline(getOfflineStore(), args[0], args[1]));
    }

    const originalVehicleSearch = target.searchVehicles as AnyFn | undefined;
    if (typeof originalVehicleSearch === 'function') {
        target.searchVehicles = function (this: unknown, ...args: any[]) {
            if (!isOfflineSupported()) return originalVehicleSearch.apply(this, args);
            if (!isOnline()) return searchVehiclesOffline(getOfflineStore(), args[0], args[1], args[2]);
            return searchCatalogFirst({
                readLocal: () => readLocalVehicles(getOfflineStore(), args[0], args[1], args[2]),
                server: () => originalVehicleSearch.apply(this, args),
                failureCount: networkFailureCount,
            });
        };
        registerServerMethod('searchVehicles', (...args: any[]) =>
            !isOfflineSupported() || isOnline()
                ? originalVehicleSearch.apply(target, args)
                : searchVehiclesOffline(getOfflineStore(), args[0], args[1], args[2]));
    }

    for (const name of OFFLINE_READ_METHODS) {
        const original = target[name] as AnyFn | undefined;
        if (typeof original !== 'function') {
            console.warn(`[offline] dataService.${name} não existe — fora do cache.`);
            continue;
        }
        const makeRead = (withLimit: boolean) => {
            const read = async function (this: unknown, ...args: any[]): Promise<unknown> {
                if (!isOfflineSupported()) return original.apply(this, args);
                const tmp = args.find(isTmpId) as string | undefined;
                if (tmp) {
                    const real = tmpOvaReady(tmp) ? await resolveTmpOva(tmp) : null;
                    if (real) return (read as AnyFn).apply(this, args.map(a => replaceDeep(a, tmp, real)));
                    // Inclusão ainda no aparelho: o servidor não tem este ativo.
                    const hit = await readCached(getOfflineStore(), name, args).catch(() => null);
                    if (hit && hit.value != null) return hit.value;
                    // Relatório do ativo: remonta pela lista da visita (cópia vazia de
                    // uma consulta antiga ao servidor com "tmp:" não vale).
                    if (name === 'getOrderVisitAssetById') {
                        const fromList = await findInCachedReads<any[], any>(getOfflineStore(), 'getOrderVisitAssets', list =>
                            Array.isArray(list) ? list.find(x => x?.id === tmp) : undefined,
                        ).catch(() => undefined);
                        if (fromList) return fromList;
                    }
                    if (hit) return hit.value;
                    if (name in TMP_READ_FALLBACKS) return TMP_READ_FALLBACKS[name]();
                    if (name in OPTIONAL_READ_FALLBACKS) return OPTIONAL_READ_FALLBACKS[name]();
                    throw new OfflineCacheMissError(name);
                }
                const device = await unsentDeviceCopy(name, args);
                if (device) return device.value;
                const fetcher = () => original.apply(this, args);
                const result = withLimit && usesDeadline(name)
                    ? liveRead(offlineReadDeps(), name, args, fetcher, () => hasPendingRead(name, args))
                    : cachedRead(offlineReadDeps(), name, args, fetcher);
                return result.catch(error => {
                    if (error instanceof OfflineCacheMissError) {
                        if (name in OPTIONAL_READ_FALLBACKS) return OPTIONAL_READ_FALLBACKS[name]();
                        if (name in TMP_READ_FALLBACKS && args.some(isTmpId)) return TMP_READ_FALLBACKS[name]();
                        notifyOnce(error.message);
                    }
                    throw error;
                });
            };
            return read;
        };
        target[name] = makeRead(true);
        const direct = makeRead(false);
        registerServerMethod(name, (...args: any[]) => direct.apply(target, args));
    }

    for (const name of OFFLINE_WRITE_METHODS) {
        const original = target[name] as AnyFn | undefined;
        if (typeof original !== 'function') {
            console.warn(`[offline] dataService.${name} não existe — sem tratamento offline.`);
            continue;
        }
        originals[name] = (...args: any[]) => original.apply(target, args);
        const spec = OFFLINE_OPS[name];

        if (spec) {
            // F2 — grupo B: sem internet (ou atrás de uma pendente do mesmo registro) → fila.
            target[name] = async function (this: unknown, ...args: any[]) {
                if (!isOfflineSupported()) return original.apply(this, args);
                // Ativo incluído offline: fila enquanto a inclusão não subiu; depois, id real.
                // Visita iniciada offline (etapa 3): mesma regra do ativo incluído offline.
                const scopeVisit = name === 'startOrderVisit' ? undefined : await Promise.resolve(spec.visitId?.(args)).catch(() => undefined);
                if (scopeVisit && isTmpId(scopeVisit)) {
                    if (!tmpOvaReady(scopeVisit)) return enqueueWrite(name, args);
                    const realVisit = await resolveTmpOva(scopeVisit);
                    if (!realVisit) return enqueueWrite(name, args);
                    args = args.map(a => replaceDeep(a, scopeVisit, realVisit));
                }
                const scopeOva = await Promise.resolve(spec.ovaId?.(args)).catch(() => undefined);
                if (scopeOva && isTmpId(scopeOva)) {
                    if (!tmpOvaReady(scopeOva)) return enqueueWrite(name, args);
                    const real = await resolveTmpOva(scopeOva);
                    if (!real) return enqueueWrite(name, args);
                    args = args.map(a => replaceDeep(a, scopeOva, real));
                }
                // Iniciar visita: o uuid nasce ANTES da tentativa online e segue o mesmo para a fila.
                // Assim, se a visita chegou ao servidor e só a resposta se perdeu, o reenvio é
                // reconhecido pela v3 (already_applied) em vez de criar uma segunda visita.
                if (name === 'startOrderVisit' && spec.prepareArgs && isOnline()) args = await spec.prepareArgs(args);
                const behindQueue = hasUnsentFor(spec.entityKey(args)) || (await behindBarrier(spec, args));
                if (isOnline() && !behindQueue) {
                    const before = networkFailureCount();
                    try {
                        const result = await original.apply(this, args);
                        if (networkFailureCount() === before) {
                            // Mantém o cache igual ao servidor (se cair a rede logo depois).
                            if (!spec.skipLocalOnOnline) spec.applyLocal(opContext(), args).catch(() => undefined);
                            else {
                                markCopiesStale();
                                spec.afterOnline?.(opContext(), args, result).catch(() => undefined);
                            }
                            return result;
                        }
                        // O serviço "engoliu" uma falha de rede: reenviar pela fila (idempotente).
                    } catch (error) {
                        const network = networkFailureCount() !== before || !isOnline() || looksLikeNetworkError(error);
                        if (!network) throw error;
                    }
                }
                return enqueueWrite(name, args);
            };
            continue;
        }

        // Demais gravações: offline = recusadas; online = esperam a fila esvaziar.
        target[name] = async function (this: unknown, ...args: any[]) {
            if (!isOfflineSupported() && !getOfflineSyncState().summary.total) return original.apply(this, args);
            if (!isOnline()) {
                if (!isOfflineSupported()) return original.apply(this, args);
                const error = new OfflineWriteBlockedError(name);
                notifyOnce(error.message);
                throw error;
            }
            if (!NO_SYNC_GATE.has(name)) {
                let { summary } = getOfflineSyncState();
                if (summary.pending > 0) {
                    await syncNow().catch(() => undefined);
                    summary = getOfflineSyncState().summary;
                }
                if (summary.pending > 0 || summary.errors > 0) {
                    const error = new OfflinePendingSyncError();
                    notifyOnce(error.message);
                    throw error;
                }
            }
            if (NO_SYNC_GATE.has(name)) return original.apply(this, args);
            try {
                return await original.apply(this, args);
            } finally {
                markCopiesStale();
            }
        };
    }

    // Toda gravação invalida as leituras atrasadas que estiverem em andamento.
    for (const name of OFFLINE_WRITE_METHODS) {
        const write = target[name] as AnyFn | undefined;
        if (typeof write !== 'function') continue;
        target[name] = async function (this: unknown, ...args: any[]) {
            markDeviceWrite();
            try {
                return await write.apply(this, args);
            } finally {
                markDeviceWrite();
            }
        };
    }

    // A fila roda no APK/dev mesmo com a flag desligada: o que ficou no aparelho é enviado.
    if (isOfflinePlatform()) {
        // F5: último valor da chave do banco guardado no aparelho (vale sem internet).
        loadPersistedOfflineGate().catch(() => undefined);
        initOfflineSync(originals);
        startOfflineSync();
        initOfflineFiles().catch(e => console.warn('[offline] arquivos locais:', e));
    }
};
