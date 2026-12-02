import { dataService } from '../dataService';
import { getOfflineStore } from './offlineConfig';
import { OFFLINE_COLLECTIONS } from './store/offlineStore';
import { deleteLockToken, saveLockToken } from './offlineLocks';
import { downloadMaterialsCatalog, downloadVehiclesCatalog } from './offlineCatalogDownload';

/** Catálogos pesados no download automático: no máximo 1x por dia. */
export const CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * "Preparar para campo" (F1, item 1.5).
 *
 * Com internet, antes de sair:
 *   1. trava os ativos escolhidos pelo técnico (ov_asset_lock) e solta os que
 *      ele desmarcou;
 *   2. chama os MESMOS métodos do dataService, com os MESMOS argumentos que as
 *      telas da visita usam — a camada offline (offlineLayer) guarda cada
 *      resposta, e offline as telas encontram exatamente essas chaves;
 *   3. grava o resumo do pacote (data, ativos travados).
 *
 * Se mudar o que uma tela da visita carrega, atualizar aqui também.
 * Fotos ainda não são baixadas (F3): offline aparecem só se já estiverem no
 * cache do WebView.
 */

export interface FieldPackage {
    visitId: string;
    preparedAt: number;
    preparedByUserId: string;
    /** ovaIds travados para este técnico. */
    lockedOvaIds: string[];
    assetsCount: number;
    /** Leituras que falharam no preparo (0 = pacote completo). */
    failedReads: number;
    /** false = migration da trava ainda não aplicada. */
    lockSupported: boolean;
}

export interface PrepareFieldPackageInput {
    visitId: string;
    userId: string;
    /** Ativos (ovaId) que o técnico vai editar offline. */
    lockOvaIds: string[];
    /** Ativos (ovaId) travados por ele que foram desmarcados. */
    releaseOvaIds?: string[];
    onProgress?: (done: number, total: number) => void;
    /**
     * Preparo automático (offlineAutoSync): não trava nem solta ativos (a trava
     * acontece ao abrir o relatório do ativo com sinal) e reaproveita catálogos
     * com menos de 1 dia.
     */
    auto?: boolean;
}

export interface PrepareFieldPackageResult {
    pkg: FieldPackage;
    /** Ativos que não deu para travar (outro técnico já tinha). */
    lockedByOthers: { ovaId: string; userName?: string }[];
}

export const getFieldPackage = async (visitId: string): Promise<FieldPackage | null> => {
    try {
        return await getOfflineStore().get<FieldPackage>(OFFLINE_COLLECTIONS.package, String(visitId));
    } catch {
        return null;
    }
};

export const removeFieldPackage = async (visitId: string): Promise<void> => {
    await getOfflineStore().delete(OFFLINE_COLLECTIONS.package, String(visitId)).catch(() => undefined);
};

/** Ativo travado para este técnico no pacote desta visita? */
export const isOvaLockedInPackage = (pkg: FieldPackage | null, ovaId: string): boolean =>
    !!pkg && pkg.lockedOvaIds.includes(String(ovaId));

/** Executa tarefas com no máximo `limit` em paralelo; conta as que falharam. */
const runLimited = async (
    tasks: (() => Promise<unknown>)[],
    limit: number,
    onDone: () => void,
): Promise<number> => {
    let failed = 0;
    let next = 0;
    const worker = async () => {
        while (next < tasks.length) {
            const task = tasks[next++];
            try {
                await task();
            } catch {
                failed++;
            } finally {
                onDone();
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
    return failed;
};

export const prepareFieldPackage = async (
    input: PrepareFieldPackageInput,
): Promise<PrepareFieldPackageResult> => {
    const visitId = String(input.visitId);
    const userId = String(input.userId);
    let done = 0;
    let total = 0;
    const tick = () => input.onProgress?.(++done, total);

    // ── 1. Travas ───────────────────────────────────────────────────────────
    const lockedOvaIds: string[] = [];
    const lockedByOthers: PrepareFieldPackageResult['lockedByOthers'] = [];
    let lockSupported = true;

    for (const ovaId of input.releaseOvaIds || []) {
        await dataService.unlockOrderVisitAsset(String(ovaId), false).catch(() => undefined);
        await deleteLockToken(String(ovaId));
    }
    for (const ovaId of input.lockOvaIds) {
        const res = await dataService.lockOrderVisitAsset(String(ovaId));
        if (!res.supported) lockSupported = false;
        if (res.locked) {
            lockedOvaIds.push(String(ovaId));
            await saveLockToken(String(ovaId), res.lockToken);
        }
        else lockedByOthers.push({ ovaId: String(ovaId), userName: res.lockedUserName });
    }

    // ── 2. Visita (OrderVisitScreen, CloseVisitModal, listas) ──────────────
    const visit = await dataService.getActiveOrderVisit(visitId);
    if (!visit) throw new Error('Visita não encontrada.');
    const contractId = visit.contractId ? String(visit.contractId) : '';

    const [assets, vehicles] = await Promise.all([
        dataService.getOrderVisitAssets(visitId),
        dataService.getOrderVisitVehicles(visitId),
    ]);

    const tasks: (() => Promise<unknown>)[] = [
        () => dataService.getOrderVisitById(visitId),
        () => dataService.getOrderVisitTeam(visitId),
        () => dataService.getVisitSetupConfirmation(visitId),
        () => dataService.getVisitEvaluations(visitId),
        () => dataService.getOrderVisitServices(visitId),
        () => (visit.oId ? dataService.getOrderById(String(visit.oId)) : Promise.resolve()),
        () => dataService.getSuspendedReasons(),
        () => dataService.getOrderCauseReasons(),
        () => dataService.getCauseReasons(),
        () => dataService.getTeams(),
        () => dataService.getAssetStatuses(),
        () => dataService.getAssetPriorities(),
        () => dataService.getAssetTagSubLocations('all'),
        () => dataService.getClients(),
        () => dataService.getUsers(),
        () => dataService.getUserPermissions(userId),
        () => dataService.getCompanyJobs(),
        () => dataService.getUserCompanyJobs(),
        () => dataService.getOrderVisitApprovalJobs(visitId),
    ];
    if (contractId) {
        tasks.push(
            () => dataService.getContractManagers(contractId),
            () => dataService.getContractEvaluationRequirements(contractId),
            () => dataService.checkContractUsesManus(contractId),
            () => dataService.getContractServices(contractId),
            () => dataService.isUserContractManager(userId, contractId),
        );
    }
    for (const v of vehicles || []) {
        if (!v.vehicleId) continue;
        tasks.push(
            () => dataService.getPreviousVehicleOdometer(String(v.vehicleId), String(v.id)),
            () => dataService.getRentalContracts(String(v.vehicleId)),
        );
    }

    // ── 3. Ativos (OrderVisitAssetReport, atividades, materiais, checklist) ─
    const providerIds = new Set<string>();
    // Estrutura de cada plano (seções + atividades) baixada uma vez só, mesmo que
    // vários ativos da visita usem o mesmo plano.
    const planStructures = new Map<string, Promise<unknown>>();
    const loadPlanStructure = (planId: string) => {
        if (!planStructures.has(planId)) {
            planStructures.set(planId, (async () => {
                const sections = await dataService.getMaintenancePlanSections(planId);
                await Promise.all((sections || []).map(s => dataService.getMaintenancePlanSectionActivities(String(s.id))));
            })());
        }
        return planStructures.get(planId)!;
    };
    for (const a of assets || []) {
        const ovaId = String(a.id);
        tasks.push(async () => {
            const data = await dataService.getOrderVisitAssetById(ovaId);
            if (!data) return;
            const sub: (() => Promise<unknown>)[] = [
                () => dataService.getOrderVisitAssetActivities(ovaId),
                () => dataService.getOrderVisitAssetMaterials(ovaId),
                async () => {
                    const providerId = await dataService.getProviderCompanyByOvAssetId(ovaId);
                    if (providerId) providerIds.add(String(providerId));
                },
                () => dataService.getMaintenanceChecklistItemsByVisit(ovaId),
            ];
            if (data.assetId) {
                sub.push(
                    () => dataService.getAssetAlerts(String(data.assetId)),
                    () => dataService.getManualsWithFilesForAssets([String(data.assetId)]),
                );
            }
            if (data.orderTypeId) sub.push(() => dataService.getActivitiesByOrderType(String(data.orderTypeId)));
            if (data.ovId && String(data.ovId) !== visitId) sub.push(() => dataService.getActiveOrderVisit(String(data.ovId)));
            if (data.oContractId) {
                sub.push(
                    () => dataService.isUserContractManager(userId, String(data.oContractId)),
                    () => dataService.getContractManagers(String(data.oContractId)),
                );
            }
            const clientId = data.afterClientId || data.beforeClientId || data.clientId;
            const unitId = data.afterUnitId || data.beforeUnitId;
            if (clientId) sub.push(() => dataService.getUnitsByClient(String(clientId)));
            if (unitId) sub.push(() => dataService.getAssetTagsByUnit(String(unitId)));
            // Planos de manutenção: TODOS os disponíveis para o tipo do ativo, não só o
            // já selecionado — em campo o técnico pode escolher/trocar o plano sem internet
            // (updateOrderVisitAssetPlan entra na fila). Para cada plano: estrutura
            // (seções + atividades), respostas desta visita e histórico do ativo
            // (as mesmas leituras de MaintenanceChecklistView.handlePlanSelect).
            const selectedPlanId = data.maintenancePlanId && data.maintenancePlanId !== '0' ? String(data.maintenancePlanId) : '';
            const loadPlanForAsset = (planId: string) => Promise.all([
                loadPlanStructure(planId),
                dataService.getMaintenanceChecklistItems(ovaId, planId),
                data.assetId
                    ? dataService.getGlobalMaintenanceChecklistItems(String(data.assetId), planId, ovaId)
                    : Promise.resolve(),
            ]);
            sub.push(async () => {
                const planIds = new Set<string>();
                if (selectedPlanId) planIds.add(selectedPlanId);
                if (data.assetTypeId) {
                    const plans = await dataService.getMaintenancePlans(String(data.assetTypeId));
                    for (const plan of plans || []) if (plan?.id) planIds.add(String(plan.id));
                }
                await Promise.all([...planIds].map(loadPlanForAsset));
            });
            total += sub.length;
            const failed = await runLimited(sub, 3, tick);
            if (failed) throw new Error(`${failed} leituras do ativo ${ovaId} falharam`);
        });
    }

    total += tasks.length;
    input.onProgress?.(0, total);
    let failedReads = await runLimited(tasks, 4, tick);

    // ── 4. Catálogos (busca sem internet): materiais do fornecedor e veículos
    // da empresa (mesma empresa da busca em OrderVisitScreen → providerCompanyId).
    // Manual: baixa de novo. Automático: só se tiver mais de 1 dia.
    const catalogMaxAge = input.auto ? CATALOG_MAX_AGE_MS : 0;
    const catalogTasks: (() => Promise<unknown>)[] = Array.from(providerIds).map(
        providerId => () => downloadMaterialsCatalog(providerId, catalogMaxAge),
    );
    const vehicleCompanyId = visit.providerCompanyId ? String(visit.providerCompanyId) : '';
    if (vehicleCompanyId) catalogTasks.push(() => downloadVehiclesCatalog(vehicleCompanyId, catalogMaxAge));
    total += catalogTasks.length;
    failedReads += await runLimited(catalogTasks, 2, tick);

    // Automático não mexe nas travas: mantém as que o preparo manual registrou.
    if (input.auto) {
        const previous = await getFieldPackage(visitId);
        if (previous?.lockedOvaIds?.length) lockedOvaIds.push(...previous.lockedOvaIds);
    }

    const pkg: FieldPackage = {
        visitId,
        preparedAt: Date.now(),
        preparedByUserId: userId,
        lockedOvaIds,
        assetsCount: (assets || []).length,
        failedReads,
        lockSupported,
    };
    await getOfflineStore().put(OFFLINE_COLLECTIONS.package, visitId, pkg);
    return { pkg, lockedByOthers };
};
