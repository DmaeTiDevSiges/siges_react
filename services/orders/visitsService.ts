import { vehicleCompetence } from '../../utils/vehicleCompetence';
import { supabase } from '../core/supabase';
import { insertWithOfflineUuid } from '../core/offlineUuidInsert';
import { offlineUuidOf, vehicleOfflineUuidOf } from '../offline/offlineUuid';
import { r2Service } from '../media/r2Service';
import { getBrazilNaiveTimestamp, getBrazilTimestamp } from '../../utils/dateUtils';
import { getPublicImageUrl } from '../media/imageUtils';
import { formatRelativeTime, getBrazilDateInputValue, toBrazilNaiveDateTime } from '../../utils/formatters';
import type { Order, User, OrderVisit, OrderVisitTeam, OrderVisitVehicle, OrderVisitService, OrderVisitAssetView, OrderVisitAssetActivity, OrderVisitAssetMaterial, ServiceHistoryItem, Activity, Material, OrderVisitChatMessage, OrderVisitChatParticipant, MaintenancePlan, MaintenancePlanSection, MaintenancePlanSectionActivity, OrderVisitAssetLockResult, OrderVisitAssetUnlockResult, OrderVisitAssetsLocks, VisitCostsRevert } from '../../types';
import { ordersService } from './ordersService';
import { getSectorRecorder } from './lastRecorderReading';
import { isVisitEligibleForBatchFiling, normalizePaymentDoc } from './visitsBatchFiling';
import { vehicleRentalService } from './vehicleRentalService';

let processingConfigurationsCache: any[] | null = null;
import { copiedSubLocation, subLocationMovementUpdate } from '../../utils/assetSubLocation';
import { toCompetenceClosingInstant, toCompetenceMonthStart } from '../../utils/vehicleRentalAllocation';
import { planOrderAfterVisitDeletion, ORDER_STATUS_AUTHORIZED } from '../../utils/orderVisitRollback';
export { competenceLabel, previousCompetenceMonth, toCompetenceClosingInstant, toCompetenceMonthStart } from '../../utils/vehicleRentalAllocation';
const getProcessingConfigurations = async () => {
    if (processingConfigurationsCache) return processingConfigurationsCache;

    const { data, error } = await supabase
        .from('cfg_orders_visits_processing')
        .select('*');

    if (error || !data) return [];

    processingConfigurationsCache = data;
    return data as { id: number, icon: string, icon_color: string, bg_color: string }[];
};

/**
 * Consulta com `.in(coluna, ids)` em lotes, para não estourar o limite de
 * tamanho da URL do gateway (HTTP 414 a partir de ~1.500–2.000 ids), e pagina
 * cada lote para não ser cortado pelo limite de linhas do PostgREST (1.000).
 * `build` deve devolver uma consulta NOVA a cada chamada, já com o .in(...).
 */
const IN_BATCH_SIZE = 200;
const ROWS_PAGE_SIZE = 1000;
async function selectInBatches<T = any>(
    ids: (string | number)[],
    build: (batch: (string | number)[]) => any,
    label: string
): Promise<T[]> {
    const unique = [...new Set(ids)];
    const rows: T[] = [];
    for (let i = 0; i < unique.length; i += IN_BATCH_SIZE) {
        const batch = unique.slice(i, i + IN_BATCH_SIZE);
        for (let from = 0; ; from += ROWS_PAGE_SIZE) {
            const { data, error } = await build(batch).range(from, from + ROWS_PAGE_SIZE - 1);
            if (error) {
                console.error(`Error fetching ${label}:`, error);
                throw error;
            }
            rows.push(...((data || []) as T[]));
            if (!data || data.length < ROWS_PAGE_SIZE) break;
        }
    }
    return rows;
}

/** Coluna ausente (antes da migration) fica ausente; nula = registro sem cargo. */
const toCompanyJobId = (value: unknown): string | null | undefined =>
    value === undefined ? undefined : value === null ? null : String(value);

/** Apaga a imagem original e as variantes (thumb/medium) no R2. */
const deleteImageWithVariants = async (path: string): Promise<void> => {
    const { addVariantToPath } = await import('../media/imageUtils');
    await r2Service.deleteFiles([path, addVariantToPath(path, 'thumb'), addVariantToPath(path, 'medium')]);
};

/**
 * Fotos do relatório que viraram capa de algum ativo ("usar como capa" não
 * copia o arquivo: assets.img_file_path/img_file_name apontam para ele).
 * Essas não podem ser apagadas do R2. Se a consulta falhar, considera todas
 * em uso (melhor sobrar arquivo do que apagar a capa).
 */
const reportPhotosUsedAsCover = async (folderPath: string, names: string[]): Promise<Set<string>> => {
    if (names.length === 0) return new Set();
    const { data, error } = await supabase
        .from('assets')
        .select('img_file_name')
        .eq('img_file_path', folderPath)
        .in('img_file_name', names);
    if (error) {
        console.warn('Não foi possível conferir as capas dos ativos; fotos mantidas no R2:', error);
        return new Set(names);
    }
    return new Set((data || []).map((a: any) => String(a.img_file_name)));
};

/** Move para a lixeira do R2 (trash/) as fotos (com variantes) que não são capa de nenhum ativo. */
const trashReportPhotosNotUsedAsCover = async (folderPath: string, names: string[]): Promise<void> => {
    const used = await reportPhotosUsedAsCover(folderPath, names);
    const toDelete = names.filter(n => !used.has(n));
    if (toDelete.length === 0) return;
    const { addVariantToPath } = await import('../media/imageUtils');
    await r2Service.trashFiles(toDelete.flatMap(name => {
        const base = `${folderPath}/${name}`;
        return [base, addVariantToPath(base, 'thumb'), addVariantToPath(base, 'medium')];
    }));
};

export const visitsService = {

    // -------------------------------------------------------------------------
    // VISIT QUERIES
    // -------------------------------------------------------------------------

    async getTodayVisitsByCompany(companyId: string): Promise<OrderVisit[]> {
        // Usa a data de São Paulo para comparar com as colunas naive.
        // Inclui visitas abertas (independente do dia de início) e visitas
        // encerradas hoje, mesmo que tenham começado em outro dia.
        const today = getBrazilDateInputValue();
        const startOfDay = `${today} 00:00:00`;
        const endOfDay = `${today} 23:59:59`;

        const { data, error } = await supabase
            .from('v_orders_visits')
            .select('*')
            .eq('o_provider_company_id', companyId)
            .or(`ov_status_id.eq.1,and(ov_status_id.eq.2,or(and(ov_started_at.gte.${startOfDay},ov_started_at.lte.${endOfDay}),and(ov_ended_at.gte.${startOfDay},ov_ended_at.lte.${endOfDay})))`)
            .order('ov_started_at', { ascending: true });

        if (error) {
            console.error('Error fetching today visits by company:', error);
            return [];
        }

        return (data || []).map((row: any) => ({
            id: row.id.toString(),
            oId: row.o_id?.toString(),
            ovMask: row.ov_mask,
            ovStatusId: row.ov_status_id,
            ovProcessingId: row.ov_processing_id,
            ovCreatedAt: row.ov_created_at,
            ovCreatedUserId: row.ov_created_user_id?.toString(),
            ovTeamLeadId: row.ov_team_leader_id?.toString(),
            ovStartedAt: row.ov_started_at,
            ovEndedAt: row.ov_ended_at,

            // View fields
            unitDescription: row.o_unit_description,
            systemDescription: row.o_system_description,
            clientName: row.o_client_name,
            teamLeaderName: row.ov_team_leader_name_short,
            statusDescription: row.ov_status_description,
            processingDescription: row.ov_processing_description,
            statusIcon: row.ov_status_icon,
            statusColor: row.ov_status_color,

            unitId: row.o_unit_id?.toString(),
            assetTagId: row.o_asset_tag_id?.toString(),
            assetTagSubId: row.o_asset_tag_sub_id?.toString(),
            assetTagDescription: row.o_asset_tag_description,
            assetTagSubDescription: row.o_asset_tag_sub_description,
            orderMask: row.o_mask,
            teamCode: row.o_team_code,
            contractDescription: row.o_contract_description,
            planDescription: row.o_plan_description,
            requestedServices: row.o_requested_services,
            ovOStatusId: row.ov_o_status_id,
            ovOStatusDescription: row.ov_o_status_description,
            ovOSuspendedReasonId: row.ov_o_suspended_reason_id,
            ovOSuspendedReasonDescription: row.ov_o_suspended_reason_description,
            chatStatus: row.chat_status || 'open',
            chatClosedAt: row.chat_closed_at,
            chatClosedUserId: row.chat_closed_user_id?.toString(),
            chatCreatedUserId: row.chat_created_user_id?.toString()
        })) as OrderVisit[];
    },

    async getVisitsByTeam(teamId: string): Promise<OrderVisit[]> {
        const { data, error } = await supabase
            .from('v_orders_visits')
            .select('*')
            .eq('o_team_id', teamId)
            .order('ov_started_at', { ascending: true });

        if (error) {
            console.error('Error fetching visits by team:', error);
            return [];
        }

        return (data || []).map((row: any) => ({
            id: row.id.toString(),
            oId: row.o_id?.toString(),
            ovMask: row.ov_mask,
            ovStatusId: row.ov_status_id,
            ovProcessingId: row.ov_processing_id,
            ovCreatedAt: row.ov_created_at,
            ovCreatedUserId: row.ov_created_user_id?.toString(),
            ovTeamLeadId: row.ov_team_leader_id?.toString(),
            ovStartedAt: row.ov_started_at,
            ovEndedAt: row.ov_ended_at,

            unitDescription: row.o_unit_description,
            systemDescription: row.o_system_description,
            clientName: row.o_client_name,
            teamLeaderName: row.ov_team_leader_name_short,
            statusDescription: row.ov_status_description,
            processingDescription: row.ov_processing_description,

            unitId: row.o_unit_id?.toString(),
            orderMask: row.o_mask,
            teamCode: row.o_team_code,
            contractDescription: row.o_contract_description,
            planDescription: row.o_plan_description,
            ovOStatusId: row.ov_o_status_id,
            ovOStatusDescription: row.ov_o_status_description,
            ovOSuspendedReasonId: row.ov_o_suspended_reason_id,
            ovOSuspendedReasonDescription: row.ov_o_suspended_reason_description,
            chatStatus: row.chat_status || 'open',
            chatClosedAt: row.chat_closed_at,
            chatClosedUserId: row.chat_closed_user_id?.toString(),
            chatCreatedUserId: row.chat_created_user_id?.toString()
        })) as OrderVisit[];
    },

    /**
     * Visitas APROVADAS (ov_processing_id = 5) iniciadas na janela de
     * [month, month − months + 1] até `month`, por empresa.
     * Usada no cálculo de ociosidade das equipes (aba OCIOSIDADE).
     * A atribuição é por mês de ov_started_at (premissa do plano).
     */
    async getApprovedVisitsByCompanyMonth(
        companyId: string,
        year: number,
        month: number,
        months = 1
    ): Promise<Array<{
        id: string;
        teamId: string;
        orderMask?: string;
        unitDescription?: string;
        ovStartedAt?: string;
        ovEndedAt?: string;
    }>> {
        const pad = (n: number) => String(n).padStart(2, '0');
        const startMonthDate = new Date(Date.UTC(year, month - 1 - (months - 1), 1));
        const endMonthDate = new Date(Date.UTC(year, month, 0)); // último dia do mês `month`
        const start = `${startMonthDate.getUTCFullYear()}-${pad(startMonthDate.getUTCMonth() + 1)}-01 00:00:00`;
        const end = `${endMonthDate.getUTCFullYear()}-${pad(endMonthDate.getUTCMonth() + 1)}-${pad(endMonthDate.getUTCDate())} 23:59:59`;

        const { data, error } = await supabase
            .from('v_orders_visits')
            .select('id, o_team_id, ov_started_at, ov_ended_at, o_mask, o_unit_description')
            .eq('o_provider_company_id', companyId)
            .eq('ov_processing_id', 5)
            .gte('ov_started_at', start)
            .lte('ov_started_at', end)
            .order('ov_started_at', { ascending: true });

        if (error) {
            console.error('Error fetching approved visits by company/month:', error);
            return [];
        }

        return (data || [])
            .filter((row: any) => row.o_team_id)
            .map((row: any) => ({
                id: String(row.id),
                teamId: row.o_team_id.toString(),
                orderMask: row.o_mask,
                unitDescription: row.o_unit_description,
                ovStartedAt: row.ov_started_at,
                ovEndedAt: row.ov_ended_at
            }));
    },

    async getVisitsByLeader(leaderId: string): Promise<OrderVisit[]> {
        const { data, error } = await supabase
            .from('v_orders_visits')
            .select('*')
            .eq('ov_team_leader_id', leaderId)
            .order('ov_started_at', { ascending: true });

        if (error) {
            console.error('Error fetching visits by leader:', error);
            return [];
        }

        const visitIds = (data || []).map((row: any) => parseInt(row.id)).filter(Boolean);
        let visitsWithChat = new Set<string>();

        if (visitIds.length > 0) {
            const { data: chatRows } = await supabase
                .from('orders_visits_chat')
                .select('ov_id')
                .in('ov_id', visitIds);

            if (chatRows) {
                chatRows.forEach((c: any) => visitsWithChat.add(c.ov_id.toString()));
            }
        }

        return (data || []).map((row: any) => {
            const idStr = row.id.toString();
            const hasChat = visitsWithChat.has(idStr) || Boolean(row.chat_created_user_id);
            return {
                id: idStr,
                oId: row.o_id?.toString(),
                ovMask: row.ov_mask,
                ovStatusId: row.ov_status_id,
                ovProcessingId: row.ov_processing_id,
                ovCreatedAt: row.ov_created_at,
                ovCreatedUserId: row.ov_created_user_id?.toString(),
                ovTeamLeadId: row.ov_team_leader_id?.toString(),
                ovStartedAt: row.ov_started_at,
                ovEndedAt: row.ov_ended_at,
                totalValue: row.ov_total_value == null ? undefined : Number(row.ov_total_value),

                unitDescription: row.o_unit_description,
                systemDescription: row.o_system_description,
                clientName: row.o_client_name,
                teamLeaderName: row.ov_team_leader_name_short,
                statusDescription: row.ov_status_description,
                processingDescription: row.ov_processing_description,

                unitId: row.o_unit_id?.toString(),
                orderMask: row.o_mask,
                teamCode: row.o_team_code,
                requestedServices: row.o_requested_services,
                contractDescription: row.o_contract_description,
                planDescription: row.o_plan_description,
                progress: row.ov_o_progress ? Math.round(parseFloat(row.ov_o_progress) * 100) : 0,
                ovOStatusId: row.ov_o_status_id,
                ovOStatusDescription: row.ov_o_status_description,
                ovOSuspendedReasonId: row.ov_o_suspended_reason_id,
                ovOSuspendedReasonDescription: row.ov_o_suspended_reason_description,
                chatStatus: row.chat_status || 'open',
                chatClosedAt: row.chat_closed_at,
                chatClosedUserId: row.chat_closed_user_id?.toString(),
                chatCreatedUserId: row.chat_created_user_id?.toString() || (hasChat ? '1' : undefined),
                hasOpenChat: (row.chat_status || 'open') === 'open' && hasChat
            };
        }) as OrderVisit[];
    },

    async getVisitsByChatCreator(userId: string): Promise<OrderVisit[]> {
        const { data, error } = await supabase
            .from('v_orders_visits')
            .select('*')
            .eq('chat_created_user_id', userId)
            .eq('chat_status', 'open')
            .order('ov_started_at', { ascending: true });

        if (error) {
            console.error('Error fetching visits by chat creator:', error);
            return [];
        }

        return (data || []).map((row: any) => ({
            id: row.id.toString(),
            oId: row.o_id?.toString(),
            ovMask: row.ov_mask,
            ovStatusId: row.ov_status_id,
            ovProcessingId: row.ov_processing_id,
            ovCreatedAt: row.ov_created_at,
            ovCreatedUserId: row.ov_created_user_id?.toString(),
            ovTeamLeadId: row.ov_team_leader_id?.toString(),
            ovStartedAt: row.ov_started_at,
            ovEndedAt: row.ov_ended_at,

            unitDescription: row.o_unit_description,
            systemDescription: row.o_system_description,
            clientName: row.o_client_name,
            teamLeaderName: row.ov_team_leader_name_short,
            statusDescription: row.ov_status_description,
            processingDescription: row.ov_processing_description,

            unitId: row.o_unit_id?.toString(),
            orderMask: row.o_mask,
            teamCode: row.o_team_code,
            requestedServices: row.o_requested_services,
            contractDescription: row.o_contract_description,
            planDescription: row.o_plan_description,
            progress: row.ov_o_progress ? Math.round(parseFloat(row.ov_o_progress) * 100) : 0,
            ovOStatusId: row.ov_o_status_id,
            ovOStatusDescription: row.ov_o_status_description,
            ovOSuspendedReasonId: row.ov_o_suspended_reason_id,
            ovOSuspendedReasonDescription: row.ov_o_suspended_reason_description,
            chatStatus: row.chat_status || 'open',
            chatClosedAt: row.chat_closed_at,
            chatClosedUserId: row.chat_closed_user_id?.toString(),
            chatCreatedUserId: row.chat_created_user_id?.toString()
        })) as OrderVisit[];
    },

    async getOpenChatVisitsForUser(userId: string): Promise<OrderVisit[]> {
        const numericUserId = parseInt(userId);

        const [creatorResult, participantResult, senderResult] = await Promise.all([
            supabase.from('v_orders_visits').select('id').eq('chat_created_user_id', userId).eq('chat_status', 'open'),
            supabase.from('orders_visits_chat_participants').select('ov_id').eq('user_id', numericUserId),
            supabase.from('orders_visits_chat').select('ov_id').eq('user_id', numericUserId)
        ]);

        const visitIds = new Set<string>();
        (creatorResult.data || []).forEach((row: any) => visitIds.add(row.id.toString()));
        (participantResult.data || []).forEach((row: any) => visitIds.add(row.ov_id.toString()));
        (senderResult.data || []).forEach((row: any) => visitIds.add(row.ov_id.toString()));

        if (visitIds.size === 0) return [];

        const { data, error } = await supabase
            .from('v_orders_visits')
            .select('*')
            .in('id', Array.from(visitIds).map(id => parseInt(id)))
            .eq('chat_status', 'open')
            .order('ov_started_at', { ascending: true });

        if (error) {
            console.error('Error fetching open chat visits for user:', error);
            return [];
        }

        return (data || []).map((row: any) => ({
            id: row.id.toString(),
            oId: row.o_id?.toString(),
            ovMask: row.ov_mask,
            ovStatusId: row.ov_status_id,
            ovProcessingId: row.ov_processing_id,
            ovCreatedAt: row.ov_created_at,
            ovCreatedUserId: row.ov_created_user_id?.toString(),
            ovTeamLeadId: row.ov_team_leader_id?.toString(),
            ovStartedAt: row.ov_started_at,
            ovEndedAt: row.ov_ended_at,
            totalValue: row.ov_total_value == null ? undefined : Number(row.ov_total_value),

            unitDescription: row.o_unit_description,
            systemDescription: row.o_system_description,
            clientName: row.o_client_name,
            teamLeaderName: row.ov_team_leader_name_short,
            statusDescription: row.ov_status_description,
            processingDescription: row.ov_processing_description,

            unitId: row.o_unit_id?.toString(),
            orderMask: row.o_mask,
            teamCode: row.o_team_code,
            requestedServices: row.o_requested_services,
            contractDescription: row.o_contract_description,
            planDescription: row.o_plan_description,
            progress: row.ov_o_progress ? Math.round(parseFloat(row.ov_o_progress) * 100) : 0,
            ovOStatusId: row.ov_o_status_id,
            ovOStatusDescription: row.ov_o_status_description,
            ovOSuspendedReasonId: row.ov_o_suspended_reason_id,
            ovOSuspendedReasonDescription: row.ov_o_suspended_reason_description,
            chatStatus: row.chat_status || 'open',
            chatClosedAt: row.chat_closed_at,
            chatClosedUserId: row.chat_closed_user_id?.toString(),
            chatCreatedUserId: row.chat_created_user_id?.toString(),
            hasOpenChat: true
        })) as OrderVisit[];
    },

    // -------------------------------------------------------------------------
    // VISIT START
    // -------------------------------------------------------------------------

    async startOrderVisit(
        order: Pick<Order, 'id' | 'parentId'>,
        currentUser: Pick<User, 'id'>,
        startedAt?: string,
        options?: {
            offlineUuid?: string;
            clientStartedAt?: string;
            vehicleOfflineUuid?: string;
            /** fila de APK anterior (nomes antigos) */
            clientUuid?: string;
            vehicleClientUuid?: string;
        }
    ): Promise<{ visitId?: string } | void> {
        const payload: { order_id: number; user_id: number; started_at?: string } = {
            order_id: Number(order.id),
            user_id: Number(currentUser.id)
        };

        if (startedAt) {
            payload.started_at = toBrazilNaiveDateTime(startedAt);
        }

        // Modo offline (etapa 3): início vindo da fila → v3 (idempotente pelo
        // offline_uuid, hora do aparelho, conflito SG409). Sem a v3 no banco NÃO
        // cai na v2: reenviar pela v2 poderia criar a visita duas vezes.
        const offlineUuid = offlineUuidOf(options);
        const vehicleOfflineUuid = vehicleOfflineUuidOf(options);
        if (offlineUuid) {
            const { data: v3Data, error: v3Error } = await supabase.rpc('flow_order_visit_create_v3', {
                payload: {
                    ...payload,
                    // Nomes novos (20261125) e antigos: funciona antes e depois da migration.
                    offline_uuid: offlineUuid,
                    client_uuid: offlineUuid,
                    client_started_at: options?.clientStartedAt || null,
                    vehicle_offline_uuid: vehicleOfflineUuid || null,
                    vehicle_client_uuid: vehicleOfflineUuid || null,
                }
            });
            if (v3Error) {
                const err: any = new Error(
                    v3Error.code === 'PGRST202' || v3Error.code === '42883'
                        ? 'O banco ainda não tem a função para iniciar visita sem internet (migration 20261124).'
                        : v3Error.message || 'Erro ao iniciar visita'
                );
                err.code = v3Error.code;
                throw err;
            }
            if (order.parentId) {
                await ordersService.updateServiceRequestStatus(order.parentId.toString());
            }
            const v3VisitId = (v3Data as { visit_id?: number } | null)?.visit_id;
            return v3VisitId !== undefined ? { visitId: String(v3VisitId) } : undefined;
        }

        // Regra: líder com visita em aberto está ocupado e não inicia outra. A v2 não
        // valida isso (só o trigger de equipe, com mensagem pouco clara); checa aqui
        // pela equipe das visitas abertas, que é a fonte da verdade.
        const conflicts = (await visitsService.getOpenVisitConflicts([String(currentUser.id)]))[String(currentUser.id)];
        if (conflicts?.length) {
            throw new Error(`Você já está na visita em aberto ${conflicts.map(c => c.mask).join(', ')}. Conclua ou saia dela antes de iniciar outra.`);
        }

        const { data, error } = await supabase.rpc('flow_order_visit_create_v2', {
            payload
        });

        if (error) {
            console.error('Error starting visit:', error);
            throw error;
        }

        const result = data as { success: boolean; message: string; visit_id?: number };
        if (!result.success) {
            throw new Error(result.message);
        }

        // Flow Rule: Update Parent SS if this is an OS
        if (order.parentId) {
            await ordersService.updateServiceRequestStatus(order.parentId.toString());
        }

        return { visitId: result.visit_id !== undefined ? String(result.visit_id) : undefined };
    },

    // -------------------------------------------------------------------------
    // REASSIGN VISIT (transferência de visita OS 1 → OS 2)
    // -------------------------------------------------------------------------

    async getReassignPreview(visitId: string | number, targetOrderId: string | number): Promise<{
        assetsAmount: number;
        servicesAmount: number;
        targetHasOpenVisit: boolean;
        visitMask?: string;
        startedAt?: string | null;
        sourceOrderId?: string;
    }> {
        const [assets, services, targetVisits, visitRow] = await Promise.all([
            supabase.from('orders_visits_assets')
                .select('id', { count: 'exact', head: true })
                .eq('ov_id', Number(visitId))
                .eq('is_deleted', false),
            supabase.from('orders_visits_services')
                .select('id', { count: 'exact', head: true })
                .eq('ov_id', Number(visitId))
                .eq('is_deleted', false),
            supabase.from('orders_visits')
                .select('id', { count: 'exact', head: true })
                .eq('o_id', Number(targetOrderId))
                .eq('ov_status_id', 1)
                .eq('is_deleted', false)
                .is('ov_ended_at', null),
            supabase.from('orders_visits')
                .select('ov_mask, ov_started_at, o_id')
                .eq('id', Number(visitId))
                .maybeSingle()
        ]);

        return {
            assetsAmount: assets.count ?? 0,
            servicesAmount: services.count ?? 0,
            targetHasOpenVisit: (targetVisits.count ?? 0) > 0,
            visitMask: visitRow.data?.ov_mask || undefined,
            startedAt: visitRow.data?.ov_started_at || null,
            sourceOrderId: visitRow.data?.o_id != null ? String(visitRow.data.o_id) : undefined
        };
    },

    async reassignOrderVisit(
        visitId: string | number,
        targetOrderId: string | number,
        currentUser: User
    ): Promise<{ newMask: string; restoredStatusId: number; sourceOrderId: string }> {
        const { data, error } = await supabase.rpc('flow_order_visit_reassign_v1', {
            payload: {
                visit_id: Number(visitId),
                user_id: Number(currentUser.id),
                target_order_id: Number(targetOrderId)
            }
        });

        if (error) {
            console.error('Error reassigning visit:', error);
            throw error;
        }

        const result = data as {
            success: boolean;
            message: string;
            visit_id?: number;
            new_mask?: string;
            source_order_id?: number;
            restored_status_id?: number;
        };

        if (!result.success) {
            throw new Error(result.message || 'Erro ao transferir visita.');
        }

        return {
            newMask: result.new_mask || '',
            restoredStatusId: Number(result.restored_status_id ?? 0),
            sourceOrderId: result.source_order_id?.toString() || ''
        };
    },

    /**
     * Corrige início/fim da visita (somente isAdminSuper, visita não aprovada).
     * Permissão e validações ficam no banco (flow_order_visit_update_times_v1).
     * `endedAt` é null para visita em andamento. Só online.
     */
    async editVisitTimes(
        visitId: string | number,
        startedAt: string,
        endedAt: string | null
    ): Promise<void> {
        const { data, error } = await supabase.rpc('flow_order_visit_update_times_v1', {
            payload: {
                visit_id: Number(visitId),
                started_at: toBrazilNaiveDateTime(startedAt),
                ended_at: endedAt ? toBrazilNaiveDateTime(endedAt) : null
            }
        });

        if (error) {
            console.error('Error editing visit times:', error);
            throw error;
        }

        const result = data as { success: boolean; message?: string };
        if (!result?.success) {
            throw new Error(result?.message || 'Erro ao atualizar horários da visita.');
        }
    },

    // -------------------------------------------------------------------------
    // ACTIVE VISIT
    // -------------------------------------------------------------------------

    async getActiveOrderVisit(id: string): Promise<OrderVisit | null> {
        // Fire and forget the sync to update DB in the background without blocking the UI
        visitsService.syncOrderVisitAssetsProcessing(id).catch(e => console.warn('[visitsService] Failed to pre-sync visit assets:', e));

        // Fetch visit data, configs, and assets in parallel
        const [visitResult, configs, assetsResult] = await Promise.all([
            supabase.from('v_orders_visits').select('*').eq('id', id).single(),
            getProcessingConfigurations(),
            supabase.from('orders_visits_assets').select('processing_id, is_filed').eq('ov_id', parseInt(id))
        ]);

        const { data, error } = visitResult;

        if (error || !data) return null;

        // Compute stats dynamically to ensure accurate UI state without waiting for DB updates
        const assets = assetsResult.data || [];
        const stats = {
            ov_assets_amount: assets.length,
            ov_assets_draft_amount: assets.filter(a => Number(a.processing_id) === 1).length,
            ov_assets_reported_amount: assets.filter(a => Number(a.processing_id) === 2).length,
            ov_assets_revised_amount: assets.filter(a => Number(a.processing_id) === 3).length,
            ov_assets_disapproved_amount: assets.filter(a => Number(a.processing_id) === 4).length,
            ov_assets_approved_no_filed_amount: assets.filter(a => Number(a.processing_id) === 5 && !a.is_filed).length,
            ov_assets_approved_filed_amount: assets.filter(a => Number(a.processing_id) === 5 && !!a.is_filed).length,
        };

        // Find matching config for this visit's processing ID
        const config = configs.find(c => c.id === data.ov_processing_id);

        let orderData: any = null;
        let contractObject: any = null;
        let isManualVisitStartEnd = false;
        const fetchPromises: PromiseLike<any>[] = [];

        const cId = data.o_contract_id;

        const p1 = supabase.from('v_orders').select('contract_id, provider_department_id').eq('id', data.o_id).single().then(res => { orderData = res.data; });
        fetchPromises.push(p1);

        if (cId) {
            const p2 = supabase.from('contracts').select('object, is_manual_visit_start_end').eq('id', cId).single().then(res => {
                contractObject = res.data?.object;
                isManualVisitStartEnd = res.data?.is_manual_visit_start_end === true;
            });
            fetchPromises.push(p2);
        }

        await Promise.all(fetchPromises);

        // Fallback in case o_contract_id was missing but v_orders has it
        if (!cId && orderData?.contract_id) {
            const res = await supabase.from('contracts').select('object, is_manual_visit_start_end').eq('id', orderData.contract_id).single();
            contractObject = res.data?.object;
            isManualVisitStartEnd = res.data?.is_manual_visit_start_end === true;
        }

        return {
            id: data.id?.toString(),
            oId: data.o_id?.toString(),
            ovMask: data.ov_mask,
            ovStatusId: data.ov_status_id,
            ovCreatedAt: data.ov_started_at,
            ovCreatedUserId: data.ov_team_leader_id?.toString(),
            ovStartedAt: data.ov_started_at,
            ovEndedAt: data.ov_ended_at,
            ovTeamLeadId: data.ov_team_leader_id?.toString(),
            ovProcessingId: data.ov_processing_id,
            ovComments: data.ov_comments,
            orderMask: data.o_mask,
            statusDescription: data.ov_status_description,
            processingDescription: data.ov_processing_description,
            teamLeaderName: data.ov_team_leader_name_short,
            unitDescription: data.o_unit_description,
            unitId: data.o_unit_id?.toString(),
            systemDescription: data.o_system_description,
            clientName: data.client_name || data.o_client_name,
            assetTagDescription: data.o_asset_tag_description || data.asset_tag_description,
            assetTagSubDescription: data.asset_tag_sub_description || data.o_asset_tag_sub_description,
            requestedServices: data.o_requested_services,
            progress: data.ov_o_progress ? Math.round(parseFloat(data.ov_o_progress) * 100) : 0,
            ovOStatusId: data.ov_o_status_id,
            ovOStatusDescription: data.ov_o_status_description,
            ovOSuspendedReasonId: data.ov_o_suspended_reason_id,
            ovOSuspendedReasonDescription: data.ov_o_suspended_reason_description,
            processingIcon: config?.icon,
            processingIconColor: config?.icon_color,
            processingBgColor: config?.bg_color,
            ovDurationHours: data.ov_duration_hours,
            contractId: orderData?.contract_id?.toString() || data.o_contract_id?.toString(),
            servicesValue: data.ov_services_value,
            materialsValue: data.ov_materials_value,
            vehiclesValue: data.ov_vehicles_value,
            totalValue: data.ov_total_value,
            companyId: data.o_provider_company_id?.toString(),
            providerCompanyId: data.o_provider_company_id?.toString(),
            providerDepartmentId: orderData?.provider_department_id?.toString() || data.o_provider_department_id?.toString(),
            isFiled: data.ov_is_filed,
            teamCode: data.o_team_code,
            priorityId: data.o_priority_id?.toString(),
            priorityCode: data.o_priority_code,
            priorityDescription: data.o_priority_description,
            priorityColor: data.o_priority_color,
            typeCode: data.o_type_code,
            typeSubCode: data.o_type_sub_code,
            oRequesterName: data.o_requester_name,
            oRequesterPhone: data.o_requester_phone,
            contractDescription: data.o_contract_description,
            contractObject: contractObject,
            isManualVisitStartEnd,
            planDescription: data.o_plan_description || data.plan_description,
            oReasonDescription: data.o_reason_description,
            oCauseDescription: data.o_cause_description,
            observation: data.o_comments || data.ov_comments,
            ovAssetsAmount: stats.ov_assets_amount,
            ovAssetsReportedAmount: stats.ov_assets_reported_amount,
            ovAssetsDraftAmount: stats.ov_assets_draft_amount,
            ovAssetsRevisedAmount: stats.ov_assets_revised_amount,
            ovAssetsDisapprovedAmount: stats.ov_assets_disapproved_amount,
            ovAssetsApprovedNoFiledAmount: stats.ov_assets_approved_no_filed_amount,
            ovAssetsApprovedFiledAmount: stats.ov_assets_approved_filed_amount,
            ovAssetsApprovedAmount: stats.ov_assets_approved_no_filed_amount + stats.ov_assets_approved_filed_amount,
            // Approval audit trail
            reportedAt: data.ov_reported_at,
            reportedUserId: data.ov_reported_user_id?.toString(),
            reportedUserNameShort: data.ov_reported_user_name_short,
            revisedAt: data.ov_revised_at,
            revisedUserId: data.ov_revised_user_id?.toString(),
            revisedUserNameShort: data.ov_revised_user_name_short,
            disapprovedAt: data.ov_disapproved_at,
            disapprovedUserId: data.ov_disapproved_user_id?.toString(),
            disapprovedUserNameShort: data.ov_disapproved_user_name_short,
            approvedAt: data.ov_approved_at,
            approvedUserId: data.ov_approved_user_id?.toString(),
            approvedUserNameShort: data.ov_approved_user_name_short,
            approvedFiledAt: data.ov_approved_filed_at,
            approvedFiledUserId: data.ov_approved_filed_user_id?.toString(),
            approvedFiledUserNameShort: data.ov_approved_filed_user_name_short,
            ovSignatureLeaderPath: data.ov_signature_leader_path,
            ovSignatureLeaderName: data.ov_signature_leader_name,
            ovSignatureLeaderAt: data.ov_signature_leader_at,
            ovSignatureRequesterPath: data.ov_signature_requester_path,
            ovSignatureRequesterName: data.ov_signature_requester_name,
            ovSignatureRequesterAt: data.ov_signature_requester_at,
            // Financial approval (costs)
            ovCostsStatus: data.ov_costs_status || 'pending',
            ovCostsWaitingAt: data.ov_costs_waiting_at || null,
            ovCostsWaitingUserId: data.ov_costs_waiting_user_id?.toString() || null,
            ovCostsApprovedAt: data.ov_costs_approved_at || null,
            ovCostsApprovedUserId: data.ov_costs_approved_user_id?.toString() || null,
            ovCostsApprovedUserNameShort: data.ov_costs_approved_user_name_short || null,
            ovCostsRejectedAt: data.ov_costs_rejected_at || null,
            ovCostsRejectedUserId: data.ov_costs_rejected_user_id?.toString() || null,
            ovCostsRejectedUserNameShort: data.ov_costs_rejected_user_name_short || null,
            ovCostsRejectionReason: data.ov_costs_rejection_reason || null,
            ovCostsApprovedTotal: data.ov_costs_approved_total != null ? Number(data.ov_costs_approved_total) : null,
            ovCostsApprovedServices: data.ov_costs_approved_services != null ? Number(data.ov_costs_approved_services) : null,
            ovCostsApprovedMaterials: data.ov_costs_approved_materials != null ? Number(data.ov_costs_approved_materials) : null,
            ovCostsApprovedVehicles: data.ov_costs_approved_vehicles != null ? Number(data.ov_costs_approved_vehicles) : null,
            ovCostsVehiclePending: data.ov_costs_vehicle_pending ?? false,
            ovCostsVehicleEstimated: data.ov_costs_vehicle_estimated != null ? Number(data.ov_costs_vehicle_estimated) : null,
            chatStatus: data.chat_status || 'open',
            chatClosedAt: data.chat_closed_at,
            chatClosedUserId: data.chat_closed_user_id?.toString(),
            chatCreatedUserId: data.chat_created_user_id?.toString()
        } as OrderVisit;
    },

    // -------------------------------------------------------------------------
    // TEAM MANAGEMENT
    // -------------------------------------------------------------------------

    /** Visitas em andamento (status 1, não arquivadas) em que o usuário está na equipe. */
    async getOpenVisitIdsByUser(userId: string): Promise<string[]> {
        const { data: links, error } = await supabase
            .from('orders_visits_teams')
            .select('ov_id')
            .eq('user_id', Number(userId));
        if (error) throw error;
        const ids = Array.from(new Set((links || []).map((l: any) => Number(l.ov_id)).filter(Number.isFinite)));
        if (ids.length === 0) return [];
        const open: string[] = [];
        for (let i = 0; i < ids.length; i += 200) {
            const { data, error: visitsError } = await supabase
                .from('orders_visits')
                .select('id')
                .in('id', ids.slice(i, i + 200))
                .eq('ov_status_id', 1)
                .not('is_deleted', 'is', true)
                .not('ov_is_filed', 'is', true);
            if (visitsError) throw visitsError;
            open.push(...(data || []).map((v: any) => String(v.id)));
        }
        return open;
    },

    /**
     * Conflitos de equipe: para cada usuário, as OUTRAS visitas em aberto (status 1, não
     * excluídas/arquivadas/canceladas) em que ele já está. Membro em visita em aberto é
     * indisponível: só entra em outra depois de ser removido da primeira.
     */
    async getOpenVisitConflicts(
        userIds: string[],
        excludeVisitId?: string,
    ): Promise<Record<string, { visitId: string; mask: string }[]>> {
        const ids = Array.from(new Set(userIds.map(Number).filter(Number.isFinite)));
        const result: Record<string, { visitId: string; mask: string }[]> = {};
        if (ids.length === 0) return result;

        const { data: links, error } = await supabase
            .from('orders_visits_teams')
            .select('ov_id, user_id')
            .in('user_id', ids)
            .not('is_deleted', 'is', true);
        if (error) throw error;

        const visitIds = Array.from(new Set((links || [])
            .map((l: any) => Number(l.ov_id))
            .filter(id => Number.isFinite(id) && String(id) !== String(excludeVisitId))));
        if (visitIds.length === 0) return result;

        const openMasks = new Map<number, string>();
        for (let i = 0; i < visitIds.length; i += 200) {
            const { data, error: visitsError } = await supabase
                .from('orders_visits')
                .select('id, ov_mask')
                .in('id', visitIds.slice(i, i + 200))
                .eq('ov_status_id', 1)
                .not('is_deleted', 'is', true)
                .not('is_canceled', 'is', true)
                .not('ov_is_filed', 'is', true);
            if (visitsError) throw visitsError;
            (data || []).forEach((v: any) => openMasks.set(Number(v.id), v.ov_mask || String(v.id)));
        }

        (links || []).forEach((l: any) => {
            const mask = openMasks.get(Number(l.ov_id));
            if (mask === undefined || String(l.ov_id) === String(excludeVisitId)) return;
            const key = String(l.user_id);
            (result[key] ||= []).push({ visitId: String(l.ov_id), mask });
        });
        return result;
    },

    async getOrderVisitTeam(visitId: string): Promise<OrderVisitTeam[]> {
        // 1. Fetch team links
        const { data: teamLinks, error: teamError } = await supabase
            .from('orders_visits_teams')
            .select('*')
            .eq('ov_id', visitId)
            .order('order_id', { ascending: true });

        if (teamError || !teamLinks || teamLinks.length === 0) return [];

        // 2. Fetch User Details
        const userIds = teamLinks.map((t: any) => t.user_id);
        const { data: users, error: usersError } = await supabase
            .from('users')
            .select('id, name_short, img_file_path, img_file_name, is_available')
            .in('id', userIds);

        if (usersError || !users) return [];

        // 3. Merge Data
        const userMap = new Map<any, any>(users.map((u: any) => [u.id, u]));

        return teamLinks.map((item: any) => {
            const user = userMap.get(item.user_id);
            return {
                id: item.id,
                ovId: item.ov_id,
                userId: item.user_id,
                isLeader: item.is_leader,
                orderId: item.order_id,
                companyJobId: toCompanyJobId(item.company_job_id),
                userName: user?.name_short,
                userIsAvailable: user?.is_available,
                userAvatarUrl: user?.img_file_path && user?.img_file_name
                    ? getPublicImageUrl(user.img_file_path, user.img_file_name)
                    : undefined
            };
        });
    },

    async getOrdersVisitsTeamsBulk(visitIds: string[]): Promise<Record<string, OrderVisitTeam[]>> {
        if (!visitIds || visitIds.length === 0) return {};

        const numericIds = visitIds.map(id => parseInt(id)).filter(id => !isNaN(id));
        if (numericIds.length === 0) return {};

        // 1. Fetch team links for all visits
        let teamLinks: any[];
        try {
            teamLinks = await selectInBatches(numericIds, batch =>
                supabase.from('orders_visits_teams').select('*').in('ov_id', batch).order('order_id', { ascending: true }),
                'visit team links');
        } catch {
            return {};
        }
        if (teamLinks.length === 0) return {};

        // 2. Fetch all unique users involved
        const userIds = Array.from(new Set(teamLinks.map((t: any) => t.user_id)));
        let users: any[] | null = null;
        let usersError: unknown = null;
        try {
            users = await selectInBatches(userIds as (string | number)[], batch =>
                supabase.from('users').select('id, name_short, img_file_path, img_file_name, is_available').in('id', batch),
                'visit team users');
        } catch (err) {
            usersError = err;
        }

        if (usersError || !users) {
            console.error('Error fetching users for teams bulk:', usersError);
            return {};
        }

        // 3. Merge Data
        const userMap = new Map<any, any>(users.map((u: any) => [u.id, u]));
        const results: Record<string, OrderVisitTeam[]> = {};

        teamLinks.forEach((item: any) => {
            const user = userMap.get(item.user_id);
            const mappedMember: OrderVisitTeam = {
                id: item.id.toString(),
                ovId: item.ov_id.toString(),
                userId: item.user_id,
                isLeader: item.is_leader,
                orderId: item.order_id,
                companyJobId: toCompanyJobId(item.company_job_id),
                userName: user?.name_short,
                userIsAvailable: user?.is_available,
                userAvatarUrl: user?.img_file_path && user?.img_file_name
                    ? getPublicImageUrl(user.img_file_path, user.img_file_name)
                    : undefined
            };

            const ovIdStr = item.ov_id.toString();
            if (!results[ovIdStr]) {
                results[ovIdStr] = [];
            }
            results[ovIdStr].push(mappedMember);
        });

        return results;
    },

    async getProviderCompanyByOvAssetId(ovAssetId: string): Promise<string | null> {
        const { data: ova, error: ovaError } = await supabase
            .from('orders_visits_assets')
            .select('ov_id')
            .eq('id', parseInt(ovAssetId))
            .single();

        if (ovaError || !ova) return null;

        const { data: visit, error: visitError } = await supabase
            .from('v_orders_visits')
            .select('o_provider_company_id')
            .eq('id', ova.ov_id)
            .single();

        if (visitError || !visit) return null;

        return visit.o_provider_company_id?.toString() || null;
    },

    async removeTeamMember(visitId: string, userId: string): Promise<void> {
        // 1. Fetch visit status to check if we should update user record
        const { data: visit, error: visitError } = await supabase
            .from('orders_visits')
            .select('ov_status_id')
            .eq('id', parseInt(visitId))
            .single();

        if (visitError || !visit) throw visitError || new Error('Visita não encontrada');

        // 2. Remove from orders_visits_teams
        const { error: teamError } = await supabase
            .from('orders_visits_teams')
            .delete()
            .eq('ov_id', parseInt(visitId))
            .eq('user_id', userId);

        if (teamError) throw teamError;

        // 3. Update user status ONLY if visit is in progress
        if (visit.ov_status_id === 1) {
            const { error: userError } = await supabase
                .from('users')
                .update({
                    is_available: true,
                    is_ov_in_progress: false,
                    ov_id_in_progress: 0,
                    o_id_in_progress: 0,
                    op_id_in_progress: 0,
                    ov_id_in_progress_mask: '0',
                    o_contract_id_in_progress: 0,
                    o_type_id_in_progress: 0,
                    o_type_sub_id_in_progress: 0,
                    ov_in_progress_leader_id: 0,
                    o_plan_id_in_progress: 0,
                    o_asset_tag_id_in_progress: 0,
                    o_unit_id_in_progress: 0,
                    o_unit_type_id_in_progress: 0,
                    o_unit_type_parent_id_in_progress: 0,
                    o_system_id_in_progress: 0,
                    o_system_parent_id_in_progress: 0,
                    o_object_id_in_progress: 0
                })
                .eq('id', userId);

            if (userError) throw userError;
        }
    },

    /** Confirmação de equipe/transporte feita pelo líder ao iniciar a visita. */
    async getVisitSetupConfirmation(visitId: string): Promise<{ confirmedAt: string | null; confirmedBy: string | null }> {
        const { data, error } = await supabase
            .from('orders_visits')
            .select('ov_setup_confirmed_at, ov_setup_confirmed_by')
            .eq('id', Number(visitId))
            .single();
        if (error) throw error;
        return {
            confirmedAt: data?.ov_setup_confirmed_at ?? null,
            confirmedBy: data?.ov_setup_confirmed_by != null ? String(data.ov_setup_confirmed_by) : null,
        };
    },

    /** Idempotente: só grava se ainda não houver confirmação (reenvio da fila não sobrescreve). */
    async confirmVisitSetup(visitId: string, userId: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits')
            .update({
                ov_setup_confirmed_at: getBrazilNaiveTimestamp(),
                ov_setup_confirmed_by: Number(userId),
            })
            .eq('id', Number(visitId))
            .is('ov_setup_confirmed_at', null);
        if (error) throw error;
    },

    async addTeamMember(visitId: string, userId: string, options?: { idempotent?: boolean }): Promise<void> {
        // 1. Business Rule: No duplicate members.
        // idempotent (fila offline): se o envio anterior já incluiu o membro, não é
        // erro — segue para reordenar e atualizar o usuário (passos 4 e 5).
        const { data: existing, error: checkError } = await supabase
            .from('orders_visits_teams')
            .select('id')
            .eq('ov_id', visitId)
            .eq('user_id', userId)
            .maybeSingle();

        if (checkError) throw checkError;
        if (existing && !options?.idempotent) throw new Error('Usuário já faz parte da equipe desta visita');

        // Regra: membro em outra visita em aberto está indisponível. Na reexecução
        // idempotente (fila offline) o vínculo já existe e não há o que checar.
        if (!existing) {
            const conflicts = (await visitsService.getOpenVisitConflicts([userId], visitId))[String(userId)];
            if (conflicts?.length) {
                throw new Error(`Usuário indisponível: já está na visita em aberto ${conflicts.map(c => c.mask).join(', ')}. Remova-o dela antes de associá-lo a esta.`);
            }
        }

        // 2. Fetch Visit and Order Data
        const { data: visit, error: visitError } = await supabase
            .from('v_orders_visits')
            .select('*')
            .eq('id', visitId)
            .single();

        if (visitError || !visit) throw visitError || new Error('Visita não encontrada');

        const { data: order, error: orderError } = await supabase
            .from('v_orders')
            .select('*')
            .eq('id', visit.o_id)
            .single();

        if (orderError || !order) throw orderError || new Error('Ordem de serviço não encontrada');

        // 3. Insert into orders_visits_teams
        if (!existing) {
            const { error: insertError } = await supabase
                .from('orders_visits_teams')
                .insert({
                    ov_id: parseInt(visitId),
                    user_id: userId,
                    is_leader: false,
                    order_id: 0 // Temp
                });

            if (insertError) throw insertError;
        }

        // 4. Update order_id for all non-leaders alphabetically by name_short
        const { data: teamMembers, error: membersError } = await supabase
            .from('orders_visits_teams')
            .select('id, user_id, is_leader')
            .eq('ov_id', visitId)
            .eq('is_leader', false);

        if (membersError) throw membersError;

        const { data: usersInfo, error: usersInfoError } = await supabase
            .from('users')
            .select('id, name_short')
            .in('id', teamMembers.map(m => m.user_id));

        if (usersInfoError) throw usersInfoError;

        const nameMap = new Map<any, any>(usersInfo.map((u: any) => [u.id, u.name_short]));
        const sortedMembers = [...teamMembers].sort((a, b) => {
            const nameA = nameMap.get(a.user_id) || '';
            const nameB = nameMap.get(b.user_id) || '';
            return nameA.localeCompare(nameB, 'pt-BR');
        });

        // Sequential updates for order_id
        for (let i = 0; i < sortedMembers.length; i++) {
            await supabase
                .from('orders_visits_teams')
                .update({ order_id: i + 1 })
                .eq('id', sortedMembers[i].id);
        }

        // 5. Update user record (if status is 1 - Em Andamento)
        if (visit.ov_status_id === 1) {
            const { error: userUpdateError } = await supabase
                .from('users')
                .update({
                    is_available: false,
                    is_ov_in_progress: true,
                    ov_id_in_progress: parseInt(visitId),
                    o_id_in_progress: parseInt(visit.o_id),
                    op_id_in_progress: order.parent_id,
                    ov_id_in_progress_mask: visit.ov_mask,
                    o_contract_id_in_progress: order.contract_id,
                    o_type_id_in_progress: order.type_id,
                    o_type_sub_id_in_progress: order.type_sub_id,
                    ov_in_progress_leader_id: visit.ov_team_leader_id,
                    o_plan_id_in_progress: order.plan_id,
                    o_asset_tag_id_in_progress: order.asset_tag_id,
                    o_unit_id_in_progress: order.unit_id,
                    o_unit_type_id_in_progress: order.unit_type_id,
                    o_unit_type_parent_id_in_progress: order.unit_type_parent_id,
                    o_system_id_in_progress: order.system_id,
                    o_system_parent_id_in_progress: order.system_parent_id,
                    o_object_id_in_progress: order.object_id
                })
                .eq('id', userId);

            if (userUpdateError) throw userUpdateError;
        }
    },

    // -------------------------------------------------------------------------
    // VISIT BY ORDER
    // -------------------------------------------------------------------------

    async getVisitsByOrderId(orderId: string | number): Promise<OrderVisit[]> {
        // Fetch visits and configurations in parallel
        const [visitsResult, configs] = await Promise.all([
            supabase
                .from('v_orders_visits')
                .select('*')
                .eq('o_id', Number(orderId))
                .order('ov_started_at', { ascending: true }),
            getProcessingConfigurations()
        ]);

        const { data, error } = visitsResult;

        if (error || !data) return [];

        return data.map(item => {
            // Find matching config
            const config = configs.find(c => c.id === item.ov_processing_id);

            return {
                id: item.id?.toString(),
                oId: item.o_id?.toString(),
                ovMask: item.ov_mask,
                ovStatusId: item.ov_status_id,
                ovCreatedAt: item.created_at || item.ov_started_at,
                ovCreatedUserId: item.created_user_id?.toString() || item.ov_team_leader_id?.toString(),
                ovUpdatedAt: item.updated_at,
                ovUpdatedUserId: item.updated_user_id?.toString(),
                ovStartedAt: item.ov_started_at,
                ovEndedAt: item.ov_ended_at,
                ovTeamLeadId: item.ov_team_leader_id?.toString(),
                ovProcessingId: item.ov_processing_id,
                ovComments: item.ov_comments,
                orderMask: item.o_mask,
                statusDescription: item.ov_status_description,
                processingDescription: item.ov_processing_description,
                teamLeaderName: item.ov_team_leader_name_short,
                unitDescription: item.o_unit_description,
                unitId: item.o_unit_id?.toString(),
                systemDescription: item.o_system_description,
                clientName: item.o_client_name,
                assetTagDescription: item.o_asset_tag_description,
                assetTagSubDescription: item.o_asset_tag_sub_description,
                requestedServices: item.o_requested_services,
                progress: item.ov_o_progress ? Math.round(parseFloat(item.ov_o_progress) * 100) : 0,
                ovOStatusId: item.ov_o_status_id,
                ovOStatusDescription: item.ov_o_status_description,
                ovOSuspendedReasonId: item.ov_o_suspended_reason_id,
                ovOSuspendedReasonDescription: item.ov_o_suspended_reason_description,
                processingIcon: config?.icon,
                processingIconColor: config?.icon_color,
                processingBgColor: config?.bg_color,
                ovDurationHours: item.ov_duration_hours,
                contractId: item.o_contract_id?.toString(),
                servicesValue: item.ov_services_value,
                materialsValue: item.ov_materials_value,
                vehiclesValue: item.ov_vehicles_value,
                totalValue: item.ov_total_value,
                teamCode: item.o_team_code,
                chatStatus: item.chat_status || 'open',
                chatClosedAt: item.chat_closed_at,
                chatClosedUserId: item.chat_closed_user_id?.toString(),
                chatCreatedUserId: item.chat_created_user_id?.toString()
            } as OrderVisit;
        });
    },

    async getVisitsByParentOrderId(parentId: string | number): Promise<OrderVisit[]> {
        // Fetch visits and configurations in parallel
        const [visitsResult, configs] = await Promise.all([
            supabase
                .from('v_orders_visits')
                .select('*')
                .eq('op_id', Number(parentId))
                .order('ov_started_at', { ascending: true }),
            getProcessingConfigurations()
        ]);

        const { data, error } = visitsResult;

        if (error || !data) return [];

        return data.map(item => {
            // Find matching config
            const config = configs.find(c => c.id === item.ov_processing_id);

            return {
                id: item.id?.toString(),
                oId: item.o_id?.toString(),
                ovMask: item.ov_mask,
                ovStatusId: item.ov_status_id,
                ovCreatedAt: item.created_at || item.ov_started_at,
                ovCreatedUserId: item.created_user_id?.toString() || item.ov_team_leader_id?.toString(),
                ovUpdatedAt: item.updated_at,
                ovUpdatedUserId: item.updated_user_id?.toString(),
                ovStartedAt: item.ov_started_at,
                ovEndedAt: item.ov_ended_at,
                ovTeamLeadId: item.ov_team_leader_id?.toString(),
                ovProcessingId: item.ov_processing_id,
                ovComments: item.ov_comments,
                orderMask: item.o_mask,
                statusDescription: item.ov_status_description,
                processingDescription: item.ov_processing_description,
                teamLeaderName: item.ov_team_leader_name_short,
                unitDescription: item.o_unit_description,
                unitId: item.o_unit_id?.toString(),
                systemDescription: item.o_system_description,
                clientName: item.o_client_name,
                assetTagDescription: item.o_asset_tag_description,
                assetTagSubDescription: item.o_asset_tag_sub_description,
                requestedServices: item.o_requested_services,
                progress: item.ov_o_progress ? Math.round(parseFloat(item.ov_o_progress) * 100) : 0,
                ovOStatusId: item.ov_o_status_id,
                ovOStatusDescription: item.ov_o_status_description,
                ovOSuspendedReasonId: item.ov_o_suspended_reason_id,
                ovOSuspendedReasonDescription: item.ov_o_suspended_reason_description,
                processingIcon: config?.icon,
                processingIconColor: config?.icon_color,
                processingBgColor: config?.bg_color,
                ovDurationHours: item.ov_duration_hours,
                contractId: item.o_contract_id?.toString(),
                servicesValue: item.ov_services_value,
                materialsValue: item.ov_materials_value,
                vehiclesValue: item.ov_vehicles_value,
                totalValue: item.ov_total_value,
                teamCode: item.o_team_code,
                chatStatus: item.chat_status || 'open',
                chatClosedAt: item.chat_closed_at,
                chatClosedUserId: item.chat_closed_user_id?.toString(),
                chatCreatedUserId: item.chat_created_user_id?.toString()
            } as OrderVisit;
        });
    },

    async getVisitsByContractId(contractId: string): Promise<OrderVisit[]> {
        const [visitsResult, configs] = await Promise.all([
            supabase
                .from('v_orders_visits')
                .select('*')
                .eq('o_contract_id', contractId)
                .order('ov_started_at', { ascending: true }),
            getProcessingConfigurations()
        ]);

        const { data, error } = visitsResult;

        if (error || !data) return [];

        return data.map(item => {
            const config = configs.find(c => c.id === item.ov_processing_id);

            return {
                id: item.id?.toString(),
                oId: item.o_id?.toString(),
                ovMask: item.ov_mask,
                ovStatusId: item.ov_status_id,
                ovCreatedAt: item.created_at || item.ov_started_at,
                ovCreatedUserId: item.created_user_id?.toString() || item.ov_team_leader_id?.toString(),
                ovUpdatedAt: item.updated_at,
                ovUpdatedUserId: item.updated_user_id?.toString(),
                ovStartedAt: item.ov_started_at,
                ovEndedAt: item.ov_ended_at,
                ovTeamLeadId: item.ov_team_leader_id?.toString(),
                ovProcessingId: item.ov_processing_id,
                ovComments: item.ov_comments,
                orderMask: item.o_mask,
                statusDescription: item.ov_status_description,
                processingDescription: item.ov_processing_description,
                teamLeaderName: item.ov_team_leader_name_short,
                unitDescription: item.o_unit_description,
                unitId: item.o_unit_id?.toString(),
                systemDescription: item.o_system_description,
                clientName: item.o_client_name,
                assetTagDescription: item.o_asset_tag_description,
                assetTagSubDescription: item.o_asset_tag_sub_description,
                requestedServices: item.o_requested_services,
                progress: item.ov_o_progress ? Math.round(parseFloat(item.ov_o_progress) * 100) : 0,
                ovOStatusId: item.ov_o_status_id,
                ovOStatusDescription: item.ov_o_status_description,
                ovOSuspendedReasonId: item.ov_o_suspended_reason_id,
                ovOSuspendedReasonDescription: item.ov_o_suspended_reason_description,
                processingIcon: config?.icon,
                processingIconColor: config?.icon_color,
                processingBgColor: config?.bg_color,
                ovDurationHours: item.ov_duration_hours,
                contractId: item.o_contract_id?.toString(),
                servicesValue: item.ov_services_value,
                materialsValue: item.ov_materials_value,
                vehiclesValue: item.ov_vehicles_value,
                totalValue: item.ov_total_value,
                teamCode: item.o_team_code,
                chatStatus: item.chat_status || 'open',
                chatClosedAt: item.chat_closed_at,
                chatClosedUserId: item.chat_closed_user_id?.toString(),
                chatCreatedUserId: item.chat_created_user_id?.toString()
            } as OrderVisit;
        });
    },

    // -------------------------------------------------------------------------
    // ASSET UNAVAILABLE REASONS
    // -------------------------------------------------------------------------

    async getAssetsUnavailableReasons(): Promise<{ id: number, description: string }[]> {
        const { data, error } = await supabase
            .from('cfg_assets_unavailable_reasons')
            .select('id, description')
            .eq('is_available', true)
            .eq('is_deleted', false)
            .order('description');

        if (error) {
            console.error('Error fetching asset unavailable reasons:', error);
            return [];
        }

        return data || [];
    },

    // -------------------------------------------------------------------------
    // ORDER VISIT BY ID
    // -------------------------------------------------------------------------

    async getOrderVisitById(visitId: string): Promise<OrderVisit | null> {
        const { data, error } = await supabase
            .from('v_orders_visits')
            .select('*')
            .eq('id', visitId)
            .single();
        if (error) {
            console.error('Error fetching visit by id', error);
            return null;
        }
        return data as OrderVisit;
    },

    // -------------------------------------------------------------------------
    // ORDER VISIT VEHICLES (orders_visits_vehicles)
    // -------------------------------------------------------------------------

    async getOrderVisitVehicles(visitId: string): Promise<OrderVisitVehicle[]> {
        // Usar a view v_orders_visits_vehicles que já tem os dados do veículo incluídos
        const { data, error } = await supabase
            .from('v_orders_visits_vehicles')
            .select('*')
            .eq('ov_id', visitId);

        if (error) {
            console.error('Error fetching order visit vehicles:', error);
            return [];
        }

        const vehicles = data.map((item: any) => {
            const costType = (item.cost_type || 'odometer') as OrderVisitVehicle['costType'];
            // Linhas 'rental'/'variable' (rateio) e 'idle' (ociosidade) não
            // têm odômetro: o valor vem da coluna amount. Linhas de Km
            // ('odometer' e 'rate' — a mesma linha depois de rateada, que
            // preserva o odômetro) continuam com end - start.
            const amount = costType === 'rental' || costType === 'variable' || costType === 'idle'
                ? Number(item.amount || 0)
                : (item.recorder_end && item.recorder_start) ? (item.recorder_end - item.recorder_start) : 0;

            return {
                id: item.id.toString(),
                ovId: item.ov_id.toString(),
                vehicleId: item.vehicle_id.toString(),
                recorderStart: item.recorder_start,
                recorderEnd: item.recorder_end,
                amount,
                valueUnit: item.value_unit,
                discount: item.discount != null ? Number(item.discount) : 1,
                valueTotal: item.value_total,
                createdUserId: item.created_user_id?.toString(),
                createdAt: item.created_at,
                costType,
                odometerStartImgPath: item.odometer_start_img_path,
                odometerStartImgName: item.odometer_start_img_name,
                odometerEndImgPath: item.odometer_end_img_path,
                odometerEndImgName: item.odometer_end_img_name,
                // Dados do veículo vêm diretamente da view
                description: item.vehicle_description,
                plates: item.vehicle_plates,
                model: item.vehicle_description, // A view não tem 'model', usar description
                unit: item.unit
            };
        });

        const hasMatchingRental = (componentLine: OrderVisitVehicle) =>
            vehicles.some(vehicle =>
                vehicle.costType === 'rental' &&
                vehicle.vehicleId === componentLine.vehicleId &&
                vehicle.amount === componentLine.amount
            );

        return vehicles
            .filter(vehicle =>
                !['rate', 'variable'].includes(vehicle.costType || '') ||
                !hasMatchingRental(vehicle)
            )
            .map(vehicle => {
                if (vehicle.costType !== 'rental') return vehicle;
                const odometerLine = vehicles.find(candidate =>
                    ['rate', 'variable'].includes(candidate.costType || '') &&
                    candidate.vehicleId === vehicle.vehicleId &&
                    candidate.amount === vehicle.amount &&
                    candidate.recorderStart != null &&
                    candidate.recorderEnd != null
                );
                return odometerLine
                    ? {
                        ...vehicle,
                        recorderStart: odometerLine.recorderStart,
                        recorderEnd: odometerLine.recorderEnd,
                        odometerStartImgPath: odometerLine.odometerStartImgPath,
                        odometerStartImgName: odometerLine.odometerStartImgName,
                        odometerEndImgPath: odometerLine.odometerEndImgPath,
                        odometerEndImgName: odometerLine.odometerEndImgName
                    }
                    : vehicle;
            });
    },

    async addVehicleToOrderVisit(visitId: string, vehicleId: string, userId: string, options?: { offlineUuid?: string; /** fila de APK anterior */ clientUuid?: string; /** A/D confirmado no lançamento */ discount?: number }): Promise<void> {
        // offlineUuid: inclusão feita sem internet (fila offline) — reenviar não duplica.
        try {
            await insertWithOfflineUuid('orders_visits_vehicles', {
                ov_id: parseInt(visitId),
                vehicle_id: parseInt(vehicleId),
                ...(options?.discount !== undefined && { discount: options.discount }),
                created_user_id: parseInt(userId),
                created_at: new Date().toISOString()
            }, offlineUuidOf(options));
        } catch (error) {
            console.error('Error adding vehicle to visit:', error);
            throw error;
        }
    },

    /**
     * Registra a ociosidade do veículo parado (contrato com mensalidade) nesta
     * visita, com competência explícita (ex. lançado em novembro com
     * competência outubro). Cria linha cost_type='idle' carimbada no
     * último instante do mês da competência — a visita permanece no mês
     * em que foi aberta. Remove a linha de Km vazia do mesmo veículo na
     * visita (se houver), pois parado × rodado são excludentes.
     */
    async addIdleToOrderVisit(
        visitId: string,
        vehicleId: string,
        userId: string,
        monthlyValue: number,
        referenceMonth: string
    ): Promise<void> {
        const competence = toCompetenceMonthStart(referenceMonth);

        // Veículo com Km apontado nesta visita não está parado
        const { data: kmRows, error: kmError } = await supabase
            .from('orders_visits_vehicles')
            .select('id, recorder_start, recorder_end, cost_type')
            .eq('ov_id', parseInt(visitId))
            .eq('vehicle_id', parseInt(vehicleId))
            .eq('is_deleted', false)
            .eq('cost_type', 'odometer');
        if (kmError) throw kmError;
        const usedRow = (kmRows || []).find((r: any) =>
            Number(r.recorder_start || 0) > 0 || Number(r.recorder_end || 0) > 0
        );
        if (usedRow) {
            throw new Error('Veículo com Km apontado nesta visita — não é possível registrar ociosidade.');
        }

        // 1 ociosidade por veículo + competência (mensagem com a visita dona)
        const monthStart = `${competence.slice(0, 7)}-01T00:00:00Z`;
        const nextMonth = new Date(`${competence.slice(0, 7)}-01T00:00:00Z`);
        nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
        const { data: existing, error: existingError } = await supabase
            .from('orders_visits_vehicles')
            .select('id, ov_id')
            .eq('vehicle_id', parseInt(vehicleId))
            .eq('cost_type', 'idle')
            .eq('is_deleted', false)
            .gte('created_at', monthStart)
            .lt('created_at', nextMonth.toISOString());
        if (existingError) throw existingError;
        if (existing && existing.length > 0) {
            const ownerVisitId = String((existing[0] as any).ov_id);
            let ownerLabel = `visita #${ownerVisitId}`;
            const { data: ownerVisit } = await supabase
                .from('orders_visits')
                .select('ov_mask')
                .eq('id', parseInt(ownerVisitId))
                .maybeSingle();
            if (ownerVisit?.ov_mask) ownerLabel = `visita ${ownerVisit.ov_mask}`;
            throw new Error(`Este veículo já tem ociosidade registrada na competência ${competence.slice(0, 7)} (${ownerLabel}).`);
        }

        const { error } = await supabase
            .from('orders_visits_vehicles')
            .insert({
                ov_id: parseInt(visitId),
                vehicle_id: parseInt(vehicleId),
                cost_type: 'idle',
                amount: 1,
                value_unit: monthlyValue,
                discount: 1,
                created_user_id: parseInt(userId),
                created_at: toCompetenceClosingInstant(competence.slice(0, 7))
            });

        if (error) {
            console.error('Error adding vehicle idle record:', error);
            if ((error as any).code === '23505' || String(error.message || '').includes('uq_ovv_idle_vehicle_month')) {
                throw new Error(`Este veículo já tem ociosidade registrada na competência ${competence.slice(0, 7)}.`);
            }
            throw error;
        }

        // Só depois de gravar: remove a linha de Km vazia do mesmo veículo nesta visita
        const emptyIds = (kmRows || []).map((r: any) => r.id);
        if (emptyIds.length > 0) {
            const { error: deleteError } = await supabase
                .from('orders_visits_vehicles')
                .delete()
                .in('id', emptyIds);
            if (deleteError) throw deleteError;
        }
    },

    // -------------------------------------------------------------------------
    // ORDER VISIT ASSETS (orders_visits_assets)
    // -------------------------------------------------------------------------

    async getOrderVisitAssets(visitId: string): Promise<OrderVisitAssetView[]> {
        const { data: viewData, error: viewError } = await supabase
            .from('v_orders_visits_assets')
            .select('*')
            .eq('ov_id', parseInt(visitId));

        if (viewError) {
            console.error('Error fetching order visit assets from view:', viewError);
            return [];
        }

        // Fetch image data directly from the table to ensure we have the most recent data
        const { data: tableData, error: tableError } = await supabase
            .from('orders_visits_assets')
            .select('id, before_img_files_names, after_img_files_names, before_img_file_path, after_img_file_path')
            .eq('ov_id', parseInt(visitId));

        if (tableError) {
            console.warn('Error fetching image data directly from table:', tableError);
        }

        // Create a map of table data for easy merging
        const tableDataMap = new Map<string, any>((tableData || []).map((t: any) => [t.id.toString(), t]));

        return (viewData || []).map((item: any) => {
            // Merge view data with table data (table data takes precedence for images)
            const tableItem = tableDataMap.get(item.id.toString());
            const mergedItem = tableItem ? { ...item, ...tableItem } : item;

            const oCompanyId = mergedItem.o_company_id || mergedItem.company_id;
            const assetId = mergedItem.asset_id;

            // Helper to ensure we have an array of strings
            const ensureArray = (val: any): string[] => {
                if (Array.isArray(val)) {
                    // Se o banco for text[] e salvamos um JSON string, ele retorna ["[\"img1\",\"img2\"]"]
                    if (val.length === 1 && typeof val[0] === 'string' && val[0].startsWith('[')) {
                        try {
                            const parsed = JSON.parse(val[0]);
                            if (Array.isArray(parsed)) return parsed;
                        } catch (e) {
                            // fallback
                        }
                    }
                    return val;
                }
                if (typeof val === 'string' && val.trim()) {
                    // Handle postgres array format if necessary: {file1,file2}
                    if (val.startsWith('{') && val.endsWith('}')) {
                        return val.substring(1, val.length - 1).split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
                    }
                    try {
                        const parsed = JSON.parse(val);
                        if (Array.isArray(parsed)) return parsed;
                    } catch (e) {
                        return [val];
                    }
                }
                return [];
            };

            const beforeFiles = ensureArray(mergedItem.before_img_files_names);
            const afterFiles = ensureArray(mergedItem.after_img_files_names);

            const initialPhotoUrls = beforeFiles.map((name: string) =>
                getPublicImageUrl(mergedItem.before_img_file_path || `companies/${oCompanyId}/assets/${assetId}`, name));

            const finalPhotoUrls = afterFiles.map((name: string) =>
                getPublicImageUrl(mergedItem.after_img_file_path || `companies/${oCompanyId}/assets/${assetId}`, name));

            return {
                id: item.id.toString(),
                ovId: item.ov_id.toString(),
                assetId: assetId.toString(),
                code: item.code,
                description: item.description,
                brand: item.brand,
                model: item.model,
                serial: item.serial,
                location: item.location,
                beforeUnitDescription: item.before_unit_description,
                afterUnitDescription: item.after_unit_description,
                beforeStatusDescription: item.before_status_description,
                afterStatusDescription: item.after_status_description,
                afterTagDescription: item.after_tag_description,
                beforeTagDescription: item.before_tag_description,
                beforeTagSubDescription: item.before_tag_sub_description,
                afterTagSubDescription: item.after_tag_sub_description,
                beforeTagSubLocationId: item.before_tag_sub_location_id?.toString(),
                afterTagSubLocationId: item.after_tag_sub_location_id?.toString(),
                beforeTagSubLocationCode: item.before_tag_sub_location_code,
                afterTagSubLocationCode: item.after_tag_sub_location_code,
                beforeComments: item.before_comments,
                afterComments: item.after_comments,
                isMoved: item.is_moved,
                movedComments: item.moved_comments,
                oTeamLeaderNameShort: item.o_team_leader_name_short,
                ovMask: item.ov_mask,
                orderMask: item.o_mask || item.order_mask,
                beforeStatusAt: item.before_status_at,
                createdAt: item.reported_at,
                beforeStatusColor: item.status_color || item.before_status_color,
                clientName: item.client_name,
                beforeClientName: item.before_client_name,
                afterClientName: item.after_client_name,
                processingId: item.processing_id,
                processingDescription: item.processing_description,
                disapprovedNotes: item.disapproved_notes,
                reportedUserNameShort: item.reported_user_name_short,
                activitiesDescription: item.activities_description,
                maintenancePlanId: item.maintenance_plan_id?.toString(),
                maintenancePlanProgress: item.maintenance_plan_progress,
                oContractId: item.o_contract_id?.toString(),
                orderTypeId: item.o_type_id?.toString(),
                imgUrl: initialPhotoUrls[0],
                initialPhotoUrls,
                finalPhotoUrls,
                hasRecorder: item.has_recorder ?? false,
                beforeRecorder: item.before_recorder ?? null,
                afterRecorder: item.after_recorder ?? null,
                recorderRequired: !!item.before_unit_asset_tag_requires_recorder,
                recorderWaiverReason: item.recorder_waiver_reason ?? null,
                servicesValue: Number(item.services_value) || 0,
                materialsValue: Number(item.materials_value) || 0,
                vehiclesValue: Number(item.vehicles_value) || 0,
                totalValue: Number(item.total_value) || 0,
            };
        });
    },

    async getMovedAssetsByUnitAssetTagId(unitAssetTagId: string): Promise<OrderVisitAssetView[]> {
        const { data, error } = await supabase
            .from('v_orders_visits_assets')
            .select('*')
            .eq('before_unit_asset_tag_id', unitAssetTagId)
            .eq('is_moved', true);

        if (error) {
            console.error('Error fetching moved assets by unit_asset_tag_id:', error);
            return [];
        }

        return (data || []).map((item: any) => ({
            id: item.id.toString(),
            ovId: item.ov_id.toString(),
            assetId: item.asset_id.toString(),
            code: item.code,
            description: item.description,
            brand: item.brand,
            model: item.model,
            serial: item.serial,
            location: item.location,
            isMoved: item.is_moved,
            beforeUnitId: item.before_unit_id?.toString(),
            afterUnitId: item.after_unit_id?.toString(),
            beforeUnitAssetTagId: item.before_unit_asset_tag_id?.toString(),
            afterUnitAssetTagId: item.after_unit_asset_tag_id?.toString(),
            beforeStatusId: item.before_status_id?.toString(),
            afterStatusId: item.after_status_id?.toString(),
            beforeUnitDescription: item.before_unit_description,
            afterUnitDescription: item.after_unit_description,
            beforeStatusDescription: item.before_status_description,
            afterStatusDescription: item.after_status_description,
            beforeTagDescription: item.before_tag_description,
            beforeTagSubDescription: item.before_tag_sub_description,
            afterUnitAssetTagDescription: item.after_unit_asset_tag_description,
            beforeStatusAt: item.before_status_at,
            afterStatusAt: item.after_status_at,
            createdAt: item.reported_at,
            beforeStatusColor: item.status_color || item.before_status_color,
            afterStatusColor: item.after_status_color,
            clientName: item.client_name,
            beforeClientName: item.before_client_name,
            afterClientName: item.after_client_name,
            afterLocation: item.after_location,
            processingId: item.processing_id,
            oTeamLeaderNameShort: item.o_team_leader_name_short,
            ovMask: item.ov_mask,
            orderMask: item.order_mask,
            movedComments: item.moved_comments,
            afterTagDescription: item.after_tag_description,
            afterTagSubDescription: item.after_tag_sub_description,
            beforeTagSubLocationId: item.before_tag_sub_location_id?.toString(),
            afterTagSubLocationId: item.after_tag_sub_location_id?.toString(),
            beforeTagSubLocationCode: item.before_tag_sub_location_code,
            afterTagSubLocationCode: item.after_tag_sub_location_code,
            imgUrl: item.before_img_files_names && item.before_img_files_names.length > 0
                ? getPublicImageUrl(item.before_img_file_path || `companies/${item.o_company_id || item.company_id}/assets/${item.asset_id}`, item.before_img_files_names[0])
                : undefined
        }));
    },

    async getOrderVisitAssetById(id: string): Promise<OrderVisitAssetView | null> {
        // Fetch from view for joined data
        const { data: viewData, error: viewError } = await supabase
            .from('v_orders_visits_assets')
            .select('*')
            .eq('id', id)
            .single();

        if (viewError || !viewData) {
            console.error('Error fetching order visit asset by id from view:', viewError);
            return null;
        }

        // Fetch image arrays and paths directly from the table to avoid view sync lag/issues
        // Rascunho e rejeitado mostram a marcação mais nova; os demais, a anterior a eles.
        const alreadyReported = [2, 3, 5].includes(Number(viewData.processing_id));
        const sectorRecorderRequest = getSectorRecorder({
            ovaId: id,
            unitAssetTagId: viewData.before_unit_asset_tag_id?.toString(),
            reportedAt: alreadyReported ? viewData.reported_at || undefined : undefined,
        });

        const { data: tableData, error: tableError } = await supabase
            .from('orders_visits_assets')
            .select('processing_id, disapproved_notes, disapproved_user_id, disapproved_at, before_img_files_names, after_img_files_names, before_img_file_path, after_img_file_path, has_recorder, before_recorder, after_recorder')
            .eq('id', parseInt(id))
            .single();

        if (tableError) {
            console.warn('Error fetching image file names directly from table, using view data if available:', tableError);
        }

        const data = { ...viewData, ...tableData };
        const sectorRecorder = await sectorRecorderRequest;

        let orderTypeId = data.o_type_id?.toString();
        let contractId = data.o_contract_id?.toString();
        const oCompanyId = data.o_company_id || data.company_id;

        // If o_type_id is not in the asset view, fetch it from the visit view or order
        if ((!orderTypeId || !contractId) && data.o_id) {
            try {
                const { data: orderData } = await supabase
                    .from('v_orders')
                    .select('type_id, contract_id')
                    .eq('id', data.o_id)
                    .single();
                if (orderData) {
                    if (!orderTypeId) orderTypeId = orderData.type_id?.toString();
                    if (!contractId) contractId = orderData.contract_id?.toString();
                }
            } catch (vError) {
                console.warn('Could not fetch order data for orderTypeId/contractId', vError);
            }
        }

        // asset_type_id now comes from the view (assets.type_id AS asset_type_id)
        const assetTypeId = data.asset_type_id?.toString();

        const ensureArray = (val: any): string[] => {
            if (Array.isArray(val)) {
                if (val.length === 1 && typeof val[0] === 'string' && val[0].startsWith('[')) {
                    try {
                        const parsed = JSON.parse(val[0]);
                        if (Array.isArray(parsed)) return parsed;
                    } catch (e) {
                        // fallback
                    }
                }
                return val;
            }
            if (typeof val === 'string' && val.trim()) {
                if (val.startsWith('{') && val.endsWith('}')) {
                    return val.substring(1, val.length - 1).split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
                }
                try {
                    const parsed = JSON.parse(val);
                    if (Array.isArray(parsed)) return parsed;
                } catch (e) {
                    return [val];
                }
            }
            return [];
        };

        const beforeFiles = ensureArray(data.before_img_files_names);
        const afterFiles = ensureArray(data.after_img_files_names);

        return {
            id: data.id.toString(),
            ovId: data.ov_id.toString(),
            assetId: data.asset_id.toString(),
            code: data.code,
            description: data.description,
            brand: data.brand,
            model: data.model,
            serial: data.serial,
            assetTypeId: assetTypeId,
            location: data.location,
            beforeUnitId: data.before_unit_id?.toString(),
            afterUnitId: data.after_unit_id?.toString(),
            beforeUnitAssetTagId: data.before_unit_asset_tag_id?.toString(),
            beforeStatusId: data.before_status_id?.toString(),
            afterStatusId: data.after_status_id?.toString(),
            beforeLocation: data.before_location,
            afterLocation: data.after_location,
            beforePriorityId: data.before_priority_id,
            isMoved: data.is_moved,
            beforeClientId: data.before_client_id?.toString(),
            afterClientId: data.after_client_id?.toString(),
            afterUnitAssetTagId: data.after_unit_asset_tag_id?.toString(),
            isFiled: data.is_filed,
            beforeUnitDescription: data.before_unit_description,
            afterUnitDescription: data.after_unit_description,
            beforeStatusDescription: data.before_status_description,
            afterStatusDescription: data.after_status_description,
            beforeTagDescription: data.before_tag_description,
            beforeTagSubDescription: data.before_tag_sub_description,
            afterUnitAssetTagDescription: data.after_unit_asset_tag_description,
            beforeStatusAt: data.before_status_at,
            createdAt: data.reported_at,
            processingId: data.processing_id,
            disapprovedNotes: data.disapproved_notes,
            // Extended fields for OrderVisitAssetCardDetail
            afterTagDescription: data.after_tag_description,
            afterTagSubDescription: data.after_tag_sub_description,
            afterStatusAt: data.after_status_at,
            afterStatusColor: data.status_color,
            clientName: data.client_name,
            beforeClientName: data.before_client_name || data.client_name,
            afterClientName: data.after_client_name,

            beforeComments: data.before_comments,
            afterComments: data.after_comments,

            oTeamLeaderNameShort: data.o_team_leader_name_short,
            ovMask: data.ov_mask,
            orderMask: data.order_mask,

            oCompanyId: oCompanyId,

            beforeImgFilesNames: beforeFiles,
            afterImgFilesNames: afterFiles,
            initialPhotoUrls: beforeFiles.map((name: string) =>
                getPublicImageUrl(data.before_img_file_path || `companies/${oCompanyId}/assets/${data.asset_id}`, name)
            ),
            finalPhotoUrls: afterFiles.map((name: string) =>
                getPublicImageUrl(data.after_img_file_path || `companies/${oCompanyId}/assets/${data.asset_id}`, name)
            ),
            imgUrl: beforeFiles.length > 0 ?
                getPublicImageUrl(data.before_img_file_path || `companies/${oCompanyId}/assets/${data.asset_id}`, beforeFiles[0]) : undefined,
            afterImgUrl: afterFiles.length > 0 ?
                getPublicImageUrl(data.after_img_file_path || `companies/${oCompanyId}/assets/${data.asset_id}`, afterFiles[0]) : undefined,
            movedComments: data.moved_comments,
            beforeTagId: data.before_tag_id?.toString(),
            afterTagId: data.after_tag_id?.toString(),
            beforeTagSubId: data.before_tag_sub_id?.toString(),
            afterTagSubId: data.after_tag_sub_id?.toString(),
            beforeTagSubLocationId: data.before_tag_sub_location_id?.toString(),
            afterTagSubLocationId: data.after_tag_sub_location_id?.toString(),
            beforeTagSubLocationCode: data.before_tag_sub_location_code,
            afterTagSubLocationCode: data.after_tag_sub_location_code,
            afterPriorityId: data.after_priority_id,
            clientId: data.client_id?.toString(),
            orderTypeId: orderTypeId,
            oContractId: contractId,
            maintenancePlanId: data.maintenance_plan_id?.toString(),
            maintenancePlanProgress: data.maintenance_plan_progress != null ? Number(data.maintenance_plan_progress) : undefined,
            hasRecorder: data.has_recorder ?? false,
            beforeRecorder: data.before_recorder ?? null,
            afterRecorder: data.after_recorder ?? null,
            recorderRequired: !!data.before_unit_asset_tag_requires_recorder,
            recorderWaiverReason: data.recorder_waiver_reason ?? null,
            lastRecorderReading: sectorRecorder.last,
            recorderUnit: sectorRecorder.unit,
            servicesValue: Number(data.services_value) || 0,
            materialsValue: Number(data.materials_value) || 0,
            vehiclesValue: Number(data.vehicles_value) || 0,
            totalValue: Number(data.total_value) || 0,
        };
    },

    // -------------------------------------------------------------------------
    // ASSET UPDATES
    // -------------------------------------------------------------------------

    async updateOrderVisitAsset(id: string, updates: Partial<{
        before_comments: string;
        after_comments: string;
        has_recorder: boolean;
        before_recorder: number | null;
        after_recorder: number | null;
        recorder_waiver_reason: string | null;
        is_moved: boolean;
        after_status_id: string;
        after_unit_id: string;
        after_tag_id: string;
        after_tag_sub_id: string;
        after_tag_sub_location_id: string | null;
        after_priority_id: number;
        moved_comments: string;
        after_unit_asset_tag_id: string;
        after_client_id: string;
    }>): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_assets')
            .update({
                ...updates,
                updated_at: new Date().toISOString()
            })
            .eq('id', parseInt(id));

        if (error) {
            console.error('Error updating order visit asset:', error);
            throw error;
        }
    },

    /**
     * Copia para o relatório `targetOvaId` (em RASCUNHO) as informações do relatório `sourceOvaId`
     * (qualquer situação, exceto REJEITADO): condição inicial/final, horímetro, situação final,
     * movimentação, plano de manutenção/progresso, atividades e materiais. As FOTOS não são
     * copiadas — nem as do relatório nem as das atividades; as fotos já existentes no destino ficam.
     * O que o destino já tinha de atividades/materiais é substituído (marcado como excluído).
     * Totais e descrição das atividades são recalculados pelos gatilhos do banco.
     */
    async copyOrderVisitAssetReport(targetOvaId: string, sourceOvaId: string, userId: string): Promise<{ activities: number; materials: number }> {
        if (String(targetOvaId) === String(sourceOvaId)) throw new Error('Escolha o relatório de outro ativo.');
        const targetId = parseInt(targetOvaId);
        const sourceId = parseInt(sourceOvaId);
        const now = getBrazilTimestamp();
        const uid = parseInt(userId);

        const REPORT_FIELDS = [
            'before_comments', 'after_comments', 'has_recorder', 'before_recorder', 'after_recorder',
            'is_moved', 'moved_comments', 'after_status_id', 'after_status_at', 'after_priority_id',
            'after_client_id', 'after_unit_id', 'after_unit_asset_tag_id', 'after_tag_id', 'after_tag_sub_id',
            'after_tag_sub_location_id',
            'after_location', 'maintenance_plan_id', 'maintenance_plan_progress',
        ];

        const [{ data: target, error: targetError }, { data: source, error: sourceError }] = await Promise.all([
            supabase.from('orders_visits_assets').select('id, ov_id, asset_id, processing_id, before_unit_asset_tag_id, before_tag_sub_location_id').eq('id', targetId).single(),
            supabase.from('orders_visits_assets').select(['id', 'processing_id', 'before_tag_sub_location_id', ...REPORT_FIELDS].join(', ')).eq('id', sourceId).single(),
        ]);
        if (targetError || !target) throw new Error('Relatório de destino não encontrado.');
        if (sourceError || !source) throw new Error('Relatório de origem não encontrado.');
        if (Number(target.processing_id) !== 1) throw new Error('Só é possível copiar para um relatório em rascunho.');
        if (Number((source as any).processing_id) === 4) throw new Error('Não é possível copiar de um relatório rejeitado.');

        // 1. Campos do relatório (sem fotos)
        const reportUpdate: Record<string, any> = { updated_at: now, updated_user_id: uid };
        REPORT_FIELDS.forEach(field => { reportUpdate[field] = (source as any)[field]; });
        reportUpdate.after_tag_sub_location_id = copiedSubLocation(source as any, target);
        // O motivo de não ler o registrador vale só para o ativo em que foi informado.
        reportUpdate.recorder_waiver_reason = null;
        const { error: updateError } = await supabase.from('orders_visits_assets').update(reportUpdate).eq('id', targetId);
        if (updateError) throw updateError;

        // 2. Atividades: reaproveita a linha do destino da mesma atividade (como o liga/desliga faz),
        //    insere as que faltam e marca como excluídas as que a origem não tem. Fotos não são copiadas.
        const [{ data: sourceActivities, error: saError }, { data: targetActivities, error: taError }] = await Promise.all([
            supabase.from('orders_visits_assets_activities')
                .select('activity_id, amount, comments, status, maintenance_plan_id')
                .eq('ova_id', sourceId).eq('is_deleted', false),
            supabase.from('orders_visits_assets_activities')
                .select('id, activity_id, is_deleted')
                .eq('ova_id', targetId),
        ]);
        if (saError) throw saError;
        if (taError) throw taError;

        const sourceActivityIds = new Set((sourceActivities || []).map((a: any) => String(a.activity_id)));
        const targetByActivity = new Map<string, any>();
        (targetActivities || []).forEach((a: any) => { if (!targetByActivity.has(String(a.activity_id))) targetByActivity.set(String(a.activity_id), a); });

        const toRemove = (targetActivities || [])
            .filter((a: any) => !a.is_deleted && !sourceActivityIds.has(String(a.activity_id)))
            .map((a: any) => a.id);
        if (toRemove.length > 0) {
            const { error } = await supabase.from('orders_visits_assets_activities')
                .update({ is_deleted: true, updated_at: now, updated_user_id: uid })
                .in('id', toRemove);
            if (error) throw error;
        }

        const toInsert: any[] = [];
        for (const act of sourceActivities || []) {
            const fields = {
                amount: act.amount,
                comments: act.comments,
                status: act.status,
                maintenance_plan_id: act.maintenance_plan_id,
                is_deleted: false,
            };
            const existing = targetByActivity.get(String(act.activity_id));
            if (existing) {
                const { error } = await supabase.from('orders_visits_assets_activities')
                    .update({ ...fields, updated_at: now, updated_user_id: uid })
                    .eq('id', existing.id);
                if (error) throw error;
            } else {
                toInsert.push({ ...fields, ova_id: targetId, activity_id: act.activity_id, created_user_id: uid, created_at: now });
            }
        }
        if (toInsert.length > 0) {
            const { error } = await supabase.from('orders_visits_assets_activities').insert(toInsert);
            if (error) throw error;
        }

        // 3. Materiais: os do destino saem (excluídos) e entram cópias dos da origem.
        const { data: sourceMaterials, error: smError } = await supabase
            .from('orders_visits_assets_materials')
            .select('material_id, amount, value_unit, discount, comments, is_price_manual')
            .eq('ova_id', sourceId).eq('is_deleted', false);
        if (smError) throw smError;

        const { error: removeMaterialsError } = await supabase.from('orders_visits_assets_materials')
            .update({ is_deleted: true, updated_at: now, updated_user_id: uid })
            .eq('ova_id', targetId).eq('is_deleted', false);
        if (removeMaterialsError) throw removeMaterialsError;

        if ((sourceMaterials || []).length > 0) {
            const { error } = await supabase.from('orders_visits_assets_materials').insert(
                (sourceMaterials || []).map((m: any) => ({
                    ova_id: targetId,
                    ov_id: target.ov_id,
                    asset_id: target.asset_id,
                    material_id: m.material_id,
                    amount: m.amount,
                    value_unit: m.value_unit,
                    discount: m.discount,
                    comments: m.comments,
                    // Valor digitado é preservado; os demais voltam a seguir a nota.
                    is_price_manual: !!m.is_price_manual,
                    created_user_id: uid,
                    created_at: now,
                    is_deleted: false,
                })),
            );
            if (error) throw error;
        }

        return { activities: (sourceActivities || []).length, materials: (sourceMaterials || []).length };
    },

    // ── Modo offline: trava do relatório do ativo (migration 20261117) ──────
    // Sem a migration aplicada (RPC/coluna inexistente) devolve supported=false
    // e o app segue sem trava, como hoje.

    async lockOrderVisitAsset(ovaId: string): Promise<OrderVisitAssetLockResult> {
        const { data, error } = await supabase.rpc('ov_asset_lock', { p_ova_id: Number(ovaId) });
        if (error) {
            if (error.code === 'PGRST202' || error.code === '42883') return { supported: false, locked: true };
            throw new Error(error.message || 'Erro ao travar o ativo');
        }
        return {
            supported: true,
            locked: data?.locked === true,
            lockedUserId: data?.locked_user_id != null ? String(data.locked_user_id) : undefined,
            lockedUserName: data?.locked_user_name || undefined,
            lockedAt: data?.locked_at || undefined,
            lockToken: data?.lock_token || undefined,
        };
    },

    async unlockOrderVisitAsset(ovaId: string, force: boolean = false): Promise<OrderVisitAssetUnlockResult> {
        const { data, error } = await supabase.rpc('ov_asset_unlock', { p_ova_id: Number(ovaId), p_force: force });
        if (error) {
            if (error.code === 'PGRST202' || error.code === '42883') return { supported: false, unlocked: true };
            throw new Error(error.message || 'Erro ao liberar o ativo');
        }
        return { supported: true, unlocked: data?.unlocked === true, forced: data?.forced === true };
    },

    async getOrderVisitAssetsLocks(visitId: string): Promise<OrderVisitAssetsLocks> {
        const { data, error } = await supabase
            .from('orders_visits_assets')
            .select('id, locked_user_id, locked_at')
            .eq('ov_id', Number(visitId))
            .not('locked_user_id', 'is', null);
        if (error) {
            if (error.code === '42703' || error.code === 'PGRST204') return { supported: false, locks: {} };
            throw new Error(error.message || 'Erro ao consultar travas');
        }
        const rows = (data || []) as { id: number; locked_user_id: number; locked_at: string | null }[];
        const userIds = Array.from(new Set(rows.map(r => r.locked_user_id)));
        const names: Record<string, string> = {};
        if (userIds.length) {
            const { data: users } = await supabase.from('users').select('id, name_short, name_full').in('id', userIds);
            for (const u of users || []) names[String(u.id)] = u.name_short || u.name_full;
        }
        const locks: OrderVisitAssetsLocks['locks'] = {};
        for (const r of rows) {
            locks[String(r.id)] = {
                userId: String(r.locked_user_id),
                userName: names[String(r.locked_user_id)],
                lockedAt: r.locked_at || undefined,
            };
        }
        return { supported: true, locks };
    },

    async reportedOrderVisitAsset(id: string, userId: string, options?: { reportedAt?: string }): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_assets')
            .update({
                processing_id: 2,
                reported_user_id: userId,
                // Modo offline (F4): hora em que o técnico relatou, não a do envio.
                reported_at: options?.reportedAt || new Date().toISOString(),
                disapproved_user_id: null,
                disapproved_at: null,
                disapproved_notes: null
            })
            .eq('id', parseInt(id));

        if (error) {
            console.error('Error reporting order visit asset:', error);
            throw error;
        }

        // Sync counters
        const visitId = await visitsService.getOrderVisitIdByAssetId(id);
        if (visitId) await visitsService.syncOrderVisitAssetsProcessing(visitId);
    },

    async disapproveOrderVisitAsset(id: string, userId: string, notes: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_assets')
            .update({
                processing_id: 4,
                disapproved_user_id: userId,
                disapproved_at: new Date().toISOString(),
                disapproved_notes: notes
            })
            .eq('id', parseInt(id));

        if (error) {
            console.error('Error disapproving order visit asset:', error);
            throw error;
        }

        // Sync counters
        const visitId = await visitsService.getOrderVisitIdByAssetId(id);
        if (visitId) await visitsService.syncOrderVisitAssetsProcessing(visitId);
    },

    async updateOrderVisitAssetProcessingStatus(id: string, processingId: number, userId: string): Promise<void> {
        const updates: any = {
            processing_id: processingId
        };

        let shouldApplyMovement = false;
        let assetUpdates: any = null;
        let targetAssetId: number | null = null;

        if (processingId === 3) {
            updates.revised_user_id = userId;
            // Coluna sem fuso: horário de São Paulo.
            updates.revised_at = getBrazilNaiveTimestamp();
        }

        if (processingId === 5) {
            updates.approved_user_id = userId;
            updates.approved_at = new Date().toISOString();

            // Verificamos a movimentação
            const { data: ovaData } = await supabase
                .from('orders_visits_assets')
                .select('is_moved, asset_id, ov_id, before_unit_asset_tag_id, before_tag_sub_location_id, after_tag_sub_location_id, after_status_id, after_unit_id, after_tag_id, after_tag_sub_id, after_unit_asset_tag_id, after_priority_id, moved_comments')
                .eq('id', parseInt(id))
                .single();

            if (ovaData?.is_moved && ovaData?.asset_id) {
                shouldApplyMovement = true;
                targetAssetId = ovaData.asset_id;

                const { data: vVisit } = await supabase
                    .from('v_orders_visits')
                    .select('ov_ended_at')
                    .eq('id', ovaData.ov_id)
                    .single();

                const finalStatusAt = vVisit?.ov_ended_at || new Date().toISOString();
                updates.after_status_at = finalStatusAt;

                assetUpdates = {
                    status_id: ovaData.after_status_id,
                    status_at: finalStatusAt,
                    unit_id: ovaData.after_unit_id,
                    tag_id: ovaData.after_tag_id,
                    tag_sub_id: ovaData.after_tag_sub_id,
                    unit_asset_tag_id: ovaData.after_unit_asset_tag_id,
                    priority_id: ovaData.after_priority_id,
                    comments: ovaData.moved_comments
                };

                // Remove campos null/undefined para não apagar o que não mandamos atualizar
                Object.keys(assetUpdates).forEach(k => {
                    if (assetUpdates[k] === null || assetUpdates[k] === undefined) {
                        delete assetUpdates[k];
                    }
                });

                // Depois de remover os nulos: a localização pode precisar ser limpa.
                Object.assign(assetUpdates, subLocationMovementUpdate(ovaData));
            }
        }

        const { error } = await supabase
            .from('orders_visits_assets')
            .update(updates)
            .eq('id', parseInt(id));

        if (error) {
            console.error('Error updating processing status:', error);
            throw error;
        }

        if (shouldApplyMovement && targetAssetId && assetUpdates && Object.keys(assetUpdates).length > 0) {
            const { error: assetError } = await supabase
                .from('assets')
                .update(assetUpdates)
                .eq('id', targetAssetId);

            if (assetError) {
                console.error('Error applying asset movement updates:', assetError);
                throw assetError;
            }
        }

        // Sync counters
        const visitId = await visitsService.getOrderVisitIdByAssetId(id);
        if (visitId) await visitsService.syncOrderVisitAssetsProcessing(visitId);
    },

    // -------------------------------------------------------------------------
    // PHOTOS
    // -------------------------------------------------------------------------

    async uploadOrderVisitAssetPhoto(ovAssetId: string, file: File, type: 'before' | 'after', onProgress?: ((progress: number) => void) | null, options?: { fileName?: string }): Promise<{ path: string, filename: string }> {
        // Add random suffix to prevent duplicate names when uploading multiple files simultaneously
        const randomSuffix = Math.random().toString(36).substring(2, 8);
        // Modo offline (F3): o nome vem definido do aparelho — reenviar a mesma
        // foto sobrescreve o mesmo arquivo no R2 e não duplica na lista.
        const fileName = options?.fileName || `${type}_${Date.now()}_${randomSuffix}.webp`;

        // 1. Fetch current record to get metadata and current lists
        // Note: Fetching from table directly to avoid view lag
        const { data: assetData, error: fetchError } = await supabase
            .from('orders_visits_assets')
            .select('ov_id, asset_id, before_img_files_names, after_img_files_names')
            .eq('id', parseInt(ovAssetId))
            .single();

        if (fetchError || !assetData) throw fetchError || new Error('Asset report not found');

        // Fetch companyId in parallel (visit view + assets fallback)
        const [visitResult, assetInfoResult] = await Promise.all([
            assetData.ov_id
                ? supabase
                    .from('v_orders_visits')
                    .select('o_provider_company_id')
                    .eq('id', assetData.ov_id)
                    .single()
                : Promise.resolve({ data: null as any }),
            assetData.asset_id
                ? supabase
                    .from('assets')
                    .select('company_owner_id')
                    .eq('id', assetData.asset_id)
                    .single()
                : Promise.resolve({ data: null as any }),
        ]);

        const companyId = visitResult.data?.o_provider_company_id || assetInfoResult.data?.company_owner_id;

        if (!companyId) throw new Error('Company ID not found for asset path');

        const column = type === 'before' ? 'before_img_files_names' : 'after_img_files_names';
        const pathColumn = type === 'before' ? 'before_img_file_path' : 'after_img_file_path';

        const assetId = assetData.asset_id;
        const currentList = assetData[column] || [];
        const newList = [...currentList, fileName];

        //  Estrutura ajustada: companies/{companyId}/assets/{assetId}/ (Raiz)
        const folderPath = `companies/${companyId}/assets/${assetId}`;
        const fullPath = `${folderPath}/${fileName}`;

        // 2. Upload original + variantes to Cloudflare R2
        let uploadedFilename = fileName;
        try {
            const uploadResult = await r2Service.uploadImageWithVariants(file, fullPath, onProgress || undefined);
            uploadedFilename = uploadResult.filename;
        } catch (uploadError) {
            console.error('Error uploading to R2:', uploadError);
            throw uploadError;
        }

        const finalList = currentList.includes(uploadedFilename)
            ? currentList
            : uploadedFilename === fileName ? newList : [...currentList, uploadedFilename];

        const { error: dbError } = await supabase
            .from('orders_visits_assets')
            .update({
                [column]: finalList,
                [pathColumn]: folderPath,
                updated_at: new Date().toISOString()
            })
            .eq('id', parseInt(ovAssetId));

        if (dbError) {
            console.error('Error updating asset image list:', dbError);
            throw dbError;
        }

        return { path: folderPath, filename: uploadedFilename };
    },

    async removeOrderVisitAssetPhoto(ovAssetId: string, type: 'before' | 'after', fileName: string): Promise<void> {
        // 1. Fetch current list (e a pasta no R2, antes de o update zerá-la)
        const column = type === 'before' ? 'before_img_files_names' : 'after_img_files_names';
        const pathColumn = type === 'before' ? 'before_img_file_path' : 'after_img_file_path';
        const { data: current, error: fetchError } = await supabase
            .from('orders_visits_assets')
            .select(`${column}, ${pathColumn}`)
            .eq('id', parseInt(ovAssetId))
            .single();

        if (fetchError || !current) throw fetchError || new Error('Asset report not found');

        // 2. Filter out the specific file
        const currentList: string[] = (current as any)[column] || [];
        const newList = currentList.filter(f => f !== fileName);
        const folderPath: string | null = (current as any)[pathColumn] || null;

        // 3. Update DB

        const { error: dbError } = await supabase
            .from('orders_visits_assets')
            .update({
                [column]: newList,
                [pathColumn]: newList.length > 0 ? undefined : null,
                updated_at: new Date().toISOString()
            })
            .eq('id', parseInt(ovAssetId));

        if (dbError) {
            console.error('Error removing asset photo from list:', dbError);
            throw dbError;
        }

        // 4. Move para a lixeira do R2 (original + thumb/medium) só depois do banco: se o R2
        //    falhar, a foto já saiu do relatório e o arquivo fica só órfão.
        //    Só apaga se o arquivo estava mesmo na lista deste relatório e não
        //    é a capa de algum ativo.
        if (folderPath && currentList.includes(fileName)) {
            await trashReportPhotosNotUsedAsCover(folderPath, [fileName])
                .catch((e: unknown) => console.warn('Não foi possível excluir a foto do ativo no R2:', e));
        }
    },

    // -------------------------------------------------------------------------
    // ASSET HELPERS
    // -------------------------------------------------------------------------

    async getOrderVisitIdByAssetId(assetId: string): Promise<string | null> {
        const { data, error } = await supabase
            .from('orders_visits_assets')
            .select('ov_id')
            .eq('id', parseInt(assetId))
            .single();

        if (error) {
            console.error('Error fetching ov_id by assetId:', error);
            return null;
        }
        return data?.ov_id?.toString() || null;
    },

    /**
     * Sincroniza todos os contadores de ativos na visita
     * @param visitId ID da visita
     */
    async syncOrderVisitAssetsProcessing(visitId: string): Promise<void> {
        // 1. Get visit is_filed status
        const { data: visit, error: vErr } = await supabase
            .from('orders_visits')
            .select('ov_is_filed')
            .eq('id', parseInt(visitId))
            .single();

        if (vErr || !visit) {
            console.error('Error fetching visit for asset sync:', vErr);
            return;
        }

        // 2. Only process if not filed
        if (visit.ov_is_filed) return;

        // 3. Get all assets for this visit
        const { data: assets, error: aErr } = await supabase
            .from('orders_visits_assets')
            .select('processing_id, is_filed')
            .eq('ov_id', parseInt(visitId));

        if (aErr) {
            console.error('Error fetching assets for counter update:', aErr);
            return;
        }

        // 4. Calculate counters with type safety
        const stats = {
            ov_assets_amount: assets.length,
            ov_assets_draft_amount: assets.filter(a => Number(a.processing_id) === 1).length,
            ov_assets_reported_amount: assets.filter(a => Number(a.processing_id) === 2).length,
            ov_assets_revised_amount: assets.filter(a => Number(a.processing_id) === 3).length,
            ov_assets_disapproved_amount: assets.filter(a => Number(a.processing_id) === 4).length,
            ov_assets_approved_no_filed_amount: assets.filter(a => Number(a.processing_id) === 5 && !a.is_filed).length,
            ov_assets_approved_filed_amount: assets.filter(a => Number(a.processing_id) === 5 && !!a.is_filed).length,
        };

        // 5. Update visit
        const { error: uErr } = await supabase
            .from('orders_visits')
            .update(stats)
            .eq('id', parseInt(visitId));

        if (uErr) {
            console.error('Error updating visit assets counters:', uErr);
        }
    },

    /**
     * @deprecated Use syncOrderVisitAssetsProcessing instead
     */
    async updateVisitAssetsAmount(visitId: string): Promise<void> {
        return visitsService.syncOrderVisitAssetsProcessing(visitId);
    },

    async addAssetToOrderVisit(visitId: string, assetId: string, userId: string, options?: { offlineUuid?: string; /** fila de APK anterior */ clientUuid?: string }): Promise<void> {
        // 1. Fetch asset details
        const { data: asset, error: assetError } = await supabase
            .from('assets')
            .select('*')
            .eq('id', assetId)
            .single();

        if (assetError || !asset) {
            console.error('Error fetching asset details:', assetError);
            throw new Error('Asset not found');
        }

        // 2. Fetch order details from v_orders_visits (view) to get o_id and op_id
        const { data: visit, error: visitError } = await supabase
            .from('v_orders_visits')
            .select('o_id, op_id')
            .eq('id', visitId)
            .single();

        if (visitError || !visit) {
            console.error('Error fetching visit details:', visitError);
            throw new Error('Visit not found');
        }

        // 3. Prepare payload
        const payload = {
            ov_id: parseInt(visitId),
            asset_id: parseInt(assetId),

            // After values (current asset state at time of insertion)
            after_unit_id: asset.unit_id,
            after_unit_asset_tag_id: asset.unit_asset_tag_id,
            after_tag_id: asset.tag_id,
            after_tag_sub_id: asset.tag_sub_id,
            after_tag_sub_location_id: asset.tag_sub_location_id,
            after_status_id: asset.status_id,
            after_status_at: asset.status_at,
            after_priority_id: asset.priority_id,
            after_client_id: asset.client_id,
            after_location: asset.location,

            // Before values
            before_unit_id: asset.unit_id,
            before_unit_asset_tag_id: asset.unit_asset_tag_id,
            before_tag_id: asset.tag_id,
            before_tag_sub_id: asset.tag_sub_id,
            before_tag_sub_location_id: asset.tag_sub_location_id,
            before_status_id: asset.status_id,
            before_status_at: asset.status_at,
            before_priority_id: asset.priority_id,
            before_client_id: asset.client_id,
            before_location: asset.location,

            is_moved: false,
            processing_id: 1,
            created_user_id: parseInt(userId),
            created_at: new Date().toISOString(),
            o_id: visit.o_id,
            op_id: visit.op_id
        };

        // Modo offline: incluído sem internet → offline_uuid (reenviar não duplica).
        // Se o ativo já estava na visita (incluído antes com internet), a linha
        // existente é assumida — senão "unique_ov_asset" travava a fila para sempre.
        try {
            await insertWithOfflineUuid('orders_visits_assets', payload, offlineUuidOf(options), {
                constraint: 'unique_ov_asset',
                match: { ov_id: payload.ov_id, asset_id: payload.asset_id },
            });
        } catch (error) {
            console.error('Error adding asset to visit:', error);
            throw error;
        }

        // 4. Update ov_assets_amount in orders_visits
        await visitsService.updateVisitAssetsAmount(visitId);
    },

    async removeAssetFromOrderVisit(ovaId: string): Promise<void> {
        // 1. Fetch current record to get metadata for storage deletion AND visitId
        const { data: ova, error: fetchError } = await supabase
            .from('v_orders_visits_assets')
            .select('o_company_id, asset_id, before_img_files_names, after_img_files_names, before_img_file_path, after_img_file_path, ov_id')
            .eq('id', parseInt(ovaId))
            .single();

        if (fetchError || !ova) {
            console.error('Error fetching asset record for removal:', fetchError);
            throw fetchError || new Error('Asset record not found');
        }

        // Pasta gravada no upload (companies/{empresa}/assets/{ativo}); o caminho
        // montado antes ficava sem "/assets" e não apagava nada.
        const fallbackFolder = `companies/${ova.o_company_id}/assets/${ova.asset_id}`;

        // 2. Storage Cleanup R2: before_img_files_names
        const beforePhotos = ova.before_img_files_names || [];
        if (beforePhotos.length > 0) {
            try {
                await trashReportPhotosNotUsedAsCover(ova.before_img_file_path || fallbackFolder, beforePhotos);
            } catch (e) {
                console.warn('Could not delete before photos from R2:', e);
            }
        }

        // 3. Storage Cleanup R2: after_img_files_names
        const afterPhotos = ova.after_img_files_names || [];
        if (afterPhotos.length > 0) {
            try {
                await trashReportPhotosNotUsedAsCover(ova.after_img_file_path || fallbackFolder, afterPhotos);
            } catch (e) {
                console.warn('Could not delete after photos from R2:', e);
            }
        }

        // 4. orders_visits_assets_activities
        const { error: actError } = await supabase
            .from('orders_visits_assets_activities')
            .delete()
            .eq('ova_id', parseInt(ovaId));
        if (actError) {
            console.error('Error deleting asset activities:', actError);
            throw actError;
        }

        // 5. orders_visits_assets_materials
        const { error: matError } = await supabase
            .from('orders_visits_assets_materials')
            .delete()
            .eq('ova_id', parseInt(ovaId));
        if (matError) {
            console.error('Error deleting asset materials:', matError);
            throw matError;
        }

        // 6. orders_visits_assets
        const { error: ovaError } = await supabase
            .from('orders_visits_assets')
            .delete()
            .eq('id', parseInt(ovaId));

        if (ovaError) {
            console.error('Error removing asset main record:', ovaError);
            throw ovaError;
        }

        // 7. Update ov_assets_amount in orders_visits
        await visitsService.updateVisitAssetsAmount(ova.ov_id.toString());
    },

    // -------------------------------------------------------------------------
    // VEHICLE UPDATES
    // -------------------------------------------------------------------------

    async removeVehicleFromOrderVisit(visitVehicleId: string): Promise<void> {
        // select() devolve a linha apagada, com os nomes das fotos do odômetro
        const { data: removed, error } = await supabase
            .from('orders_visits_vehicles')
            .delete()
            .eq('id', visitVehicleId)
            .select();

        if (error) {
            console.error('Error removing vehicle from visit:', error);
            throw error;
        }

        // Fotos só depois da exclusão confirmada; falha no R2 não desfaz a remoção
        const photos: string[] = (removed || []).flatMap((row: any) => ['odometer_start', 'odometer_end']
            .filter(prefix => row[`${prefix}_img_name`])
            .map(prefix => `${row[`${prefix}_img_path`]}/${row[`${prefix}_img_name`]}`));
        await Promise.all(photos.map(path => deleteImageWithVariants(path)
            .catch((e: unknown) => console.warn('Não foi possível excluir a foto do odômetro:', e))));
    },

    /**
     * Troca o ativo de um registro de reporte de visita.
     * Atualiza o ID do ativo e todos os dados cadastrais (before/after) baseados no novo ativo.
     * Mantém os caminhos das fotos originais (para não perder as fotos já tiradas).
     * @param ovaId ID do registro em orders_visits_assets
     * @param newAssetId ID do novo ativo
     * @param userId ID do usuário logado
     */
    async changeOrderVisitAsset(ovaId: string, newAssetId: string, userId: string): Promise<void> {
        // 1. Buscar detalhes do novo ativo (incluindo client_id via join se possível ou via assets)
        const { data: asset, error: assetError } = await supabase
            .from('v_assets')
            .select('*')
            .eq('id', newAssetId)
            .single();

        if (assetError || !asset) {
            console.error('Error fetching new asset details:', assetError);
            throw new Error('Novo ativo não encontrado no sistema.');
        }

        // 2. Buscar o registro atual para pegar o ov_id e asset_id antigo (para atualizar materiais)
        const { data: oldOva, error: oldError } = await supabase
            .from('orders_visits_assets')
            .select('ov_id, asset_id')
            .eq('id', parseInt(ovaId))
            .single();

        if (oldError || !oldOva) {
            throw new Error('Registro de relatório original não encontrado.');
        }

        const oldAssetId = oldOva.asset_id;

        // 3. Preparar o payload de atualização
        // Mantemos before_img_file_path e after_img_file_path para preservar as fotos
        const updates = {
            asset_id: parseInt(newAssetId),

            // Novos dados cadastrais (Origem)
            before_unit_id: asset.unit_id,
            before_tag_id: asset.tag_id,
            before_tag_sub_id: asset.tag_sub_id,
            before_tag_sub_location_id: asset.tag_sub_location_id,
            before_status_id: asset.status_id,
            before_status_at: asset.status_at,
            before_priority_id: asset.priority_id,
            before_unit_asset_tag_id: asset.unit_asset_tag_id,
            before_client_id: asset.client_id, // v_assets mapeia o client_id
            before_location: asset.location,

            is_moved: false,
            moved_comments: null,
            recorder_waiver_reason: null, // motivo era do ativo anterior

            // Novos dados cadastrais (Destino inicializado igual à origem)
            after_unit_id: asset.unit_id,
            after_tag_id: asset.tag_id,
            after_tag_sub_id: asset.tag_sub_id,
            after_tag_sub_location_id: asset.tag_sub_location_id,
            after_status_id: asset.status_id,
            after_status_at: asset.status_at,
            after_priority_id: asset.priority_id,
            after_unit_asset_tag_id: asset.unit_asset_tag_id,
            after_client_id: asset.client_id,
            after_location: asset.location,

            updated_at: new Date().toISOString(),
            updated_user_id: parseInt(userId)
        };

        const { error: updateError } = await supabase
            .from('orders_visits_assets')
            .update(updates)
            .eq('id', parseInt(ovaId));

        if (updateError) {
            console.error('Error updating orders_visits_assets during swap:', updateError);
            throw updateError;
        }

        // 4. Atualizar materiais vinculados para o novo asset_id (se houver)
        const { error: matError } = await supabase
            .from('orders_visits_assets_materials')
            .update({ asset_id: parseInt(newAssetId) })
            .eq('ov_id', oldOva.ov_id)
            .eq('asset_id', oldAssetId)
            .eq('ova_id', parseInt(ovaId)); // Filtramos por ova_id para ser bem específico se possível

        if (matError) {
            console.error('Error updating materials asset_id during swap:', matError);
            // Não bloqueamos o sucesso total por causa dos materiais, mas logamos
        }
    },

    /** A/D da linha de Km; o gatilho recalcula o total e recusa em visita arquivada. */
    async updateVehicleDiscount(visitVehicleId: string, discount: number): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_vehicles')
            .update({ discount, updated_at: new Date().toISOString() })
            .eq('id', visitVehicleId);
        if (error) throw error;
    },

    async updateVehicleKm(visitVehicleId: string, kmInitial?: number | null, kmFinal?: number | null): Promise<void> {
        const dbData: any = {};
        if (kmInitial !== undefined) dbData.recorder_start = kmInitial;
        if (kmFinal !== undefined) dbData.recorder_end = kmFinal;
        dbData.updated_at = new Date().toISOString();

        const { error } = await supabase
            .from('orders_visits_vehicles')
            .update(dbData)
            .eq('id', visitVehicleId);

        if (error) {
            console.error('Error updating vehicle km (attempt 1):', error);

            // Fallback: If migration failed, column might still be km_initial
            if (kmInitial !== undefined && error.message?.includes('recorder_start')) {
                const fallbackData: any = { updated_at: new Date().toISOString() };
                fallbackData.km_initial = kmInitial;
                if (kmFinal !== undefined) fallbackData.recorder_end = kmFinal;

                const { error: error2 } = await supabase
                    .from('orders_visits_vehicles')
                    .update(fallbackData)
                    .eq('id', visitVehicleId);

                if (error2) throw error2; // Throw original or new error
                return; // Success on fallback
            }

            throw error;
        }
    },

    async uploadVehicleOdometerPhoto(
        visitVehicleId: string,
        type: 'initial' | 'final',
        file: File | Blob,
        onProgress?: ((progress: number) => void) | null,
        options?: { /** nome definido no aparelho (fila offline) */ fileName?: string },
    ): Promise<{ path: string; filename: string }> {
        const prefix = type === 'initial' ? 'odometer_start' : 'odometer_end';
        const pathColumn = `${prefix}_img_path`;
        const nameColumn = `${prefix}_img_name`;

        const { data: current, error: fetchError } = await supabase
            .from('orders_visits_vehicles')
            .select(`vehicle_id, ${pathColumn}, ${nameColumn}`)
            .eq('id', parseInt(visitVehicleId))
            .single();
        if (fetchError || !current) throw fetchError || new Error('Veículo da visita não encontrado');
        const row = current as any;

        const { data: vehicle, error: vehicleError } = await supabase
            .from('vehicles')
            .select('company_id')
            .eq('id', row.vehicle_id)
            .single();
        if (vehicleError || !(vehicle as any)?.company_id) throw vehicleError || new Error('Empresa do veículo não encontrada');

        // O Worker de arquivos só aceita áreas conhecidas (companies/<id>/…)
        const folderPath = `companies/${(vehicle as any).company_id}/vehicles/${row.vehicle_id}/odometer`;
        const fileName = options?.fileName
            || `${prefix}_${visitVehicleId}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webp`;
        const uploaded = await r2Service.uploadImageWithVariants(file, `${folderPath}/${fileName}`, onProgress || undefined);

        const { error } = await supabase
            .from('orders_visits_vehicles')
            .update({ [pathColumn]: folderPath, [nameColumn]: uploaded.filename, updated_at: new Date().toISOString() })
            .eq('id', parseInt(visitVehicleId));
        if (error) throw error;

        // Foto substituída: apaga a anterior só depois de gravar a nova
        if (row[nameColumn] && row[nameColumn] !== uploaded.filename) {
            await deleteImageWithVariants(`${row[pathColumn]}/${row[nameColumn]}`)
                .catch((e: unknown) => console.warn('Não foi possível excluir a foto anterior do odômetro:', e));
        }

        return { path: folderPath, filename: uploaded.filename };
    },

    async removeVehicleOdometerPhoto(visitVehicleId: string, type: 'initial' | 'final'): Promise<void> {
        const prefix = type === 'initial' ? 'odometer_start' : 'odometer_end';
        const pathColumn = `${prefix}_img_path`;
        const nameColumn = `${prefix}_img_name`;

        const { data: current, error: fetchError } = await supabase
            .from('orders_visits_vehicles')
            .select(`${pathColumn}, ${nameColumn}`)
            .eq('id', parseInt(visitVehicleId))
            .single();
        if (fetchError || !current) throw fetchError || new Error('Veículo da visita não encontrado');
        const row = current as any;

        const { error } = await supabase
            .from('orders_visits_vehicles')
            .update({ [pathColumn]: null, [nameColumn]: null, updated_at: new Date().toISOString() })
            .eq('id', parseInt(visitVehicleId));
        if (error) throw error;

        if (row[nameColumn]) {
            await deleteImageWithVariants(`${row[pathColumn]}/${row[nameColumn]}`)
                .catch((e: unknown) => console.warn('Não foi possível excluir a foto do odômetro:', e));
        }
    },

    // -------------------------------------------------------------------------
    // ORDER VISIT SERVICES (orders_visits_services)
    // -------------------------------------------------------------------------

    async getOrderVisitServices(visitId: string): Promise<OrderVisitService[]> {
        const { data, error } = await supabase
            .from('v_orders_visits_services')
            .select('*')
            .eq('ov_id', visitId);

        if (error) {
            console.error('Error fetching order visit services:', error);
            return [];
        }

        // A view não traz comments nem service_id: lê direto da tabela.
        const { data: notes, error: notesError } = await supabase
            .from('orders_visits_services')
            .select('id, comments, service_id')
            .eq('ov_id', visitId);
        if (notesError) console.warn('Error fetching visit services comments:', notesError);
        const extraById = new Map<string, any>((notes || []).map((n: any) => [String(n.id), n]));

        return (data || []).map((item: any) => ({
            id: item.id.toString(),
            ovId: item.ov_id.toString(),
            serviceId: (item.service_id ?? extraById.get(String(item.id))?.service_id)?.toString(), // cfg_services.id: marca "Na visita"
            amount: Number(item.amount),
            valueUnit: Number(item.value_unit),
            discount: item.discount != null ? Number(item.discount) : 1, // banco: COALESCE(discount, 1)
            valueTotal: Number(item.value_total),
            comments: extraById.get(String(item.id))?.comments || '',
            versionMode: item.version_mode,
            serviceDescription: item.description,
            serviceCode: item.code,
            serviceUnit: item.unit
        }));
    },

    async addServiceToOrderVisit(visitId: string, contractServiceId: string, userId: string, amount: number = 1, options?: { offlineUuid?: string; /** fila de APK anterior */ clientUuid?: string; /** A/D confirmado no lançamento */ discount?: number }): Promise<void> {
        // Fetch contract service details: value_unit, discount and the actual cfg_services.id (service_id)
        const { data: cs } = await supabase
            .from('contracts_services')
            .select('value_unit, discount, service_id')
            .eq('id', contractServiceId)
            .single();

        const valueUnit = Number(cs?.value_unit || 0);
        const discount = Number(options?.discount ?? (cs?.discount !== undefined ? cs.discount : 1));
        // service_id must reference cfg_services.id so the view v_orders_visits_services resolves correctly
        const serviceId = cs?.service_id ? parseInt(cs.service_id) : parseInt(contractServiceId);

        await insertWithOfflineUuid('orders_visits_services', {
                ov_id: parseInt(visitId),
                service_id: serviceId,
                amount: amount,
                value_unit: valueUnit,
                discount: discount,
                value_total: amount * valueUnit * (discount || 1),
                created_user_id: parseInt(userId),
                created_at: new Date().toISOString()
            }, offlineUuidOf(options));
    },

    async removeServiceFromOrderVisit(ovServiceId: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_services')
            .delete()
            .eq('id', ovServiceId);

        if (error) {
            console.error('Error removing service from visit:', error);
            throw error;
        }
    },

    async updateOrderVisitService(ovServiceId: string, updates: { amount?: number; discount?: number; valueUnit?: number; comments?: string }): Promise<void> {
        // Só observações: não recalcula valores.
        if (updates.comments !== undefined) {
            const { error } = await supabase
                .from('orders_visits_services')
                .update({ comments: updates.comments.trim() || null, updated_at: new Date().toISOString() })
                .eq('id', ovServiceId);
            if (error) {
                console.error('Error updating service comments:', error);
                throw error;
            }
            if (updates.amount === undefined && updates.discount === undefined && updates.valueUnit === undefined) return;
        }

        // Fetch current values to update total
        const { data: current } = await supabase
            .from('orders_visits_services')
            .select('amount, value_unit, discount')
            .eq('id', ovServiceId)
            .single();

        if (!current) return;

        const newAmount = updates.amount !== undefined ? updates.amount : Number(current.amount);
        const newDiscount = updates.discount !== undefined ? updates.discount : Number(current.discount);
        const newValueUnit = updates.valueUnit !== undefined ? updates.valueUnit : Number(current.value_unit || 0);

        // Calculation: amount * value_unit * discount
        const valueTotal = newAmount * newValueUnit * (newDiscount || 1);

        const dbUpdates: any = {
            amount: newAmount,
            discount: newDiscount,
            value_total: valueTotal,
            updated_at: new Date().toISOString(),
            updated_user_id: undefined // Could be added if needed
        };

        if (updates.valueUnit !== undefined) {
            dbUpdates.value_unit = newValueUnit;
        }

        const { error } = await supabase
            .from('orders_visits_services')
            .update(dbUpdates)
            .eq('id', ovServiceId);

        if (error) {
            console.error('Error updating service:', error);
            throw error;
        }
    },

    // -------------------------------------------------------------------------
    // ORDER VISIT ASSET ACTIVITIES (orders_visits_assets_activities)
    // -------------------------------------------------------------------------

    async getActivitiesByOrderType(orderTypeId: string): Promise<Activity[]> {
        // 1. Fetch bridge table records
        const { data: bridgeData, error: bridgeError } = await supabase
            .from('cfg_orders_types_activities')
            .select('activity_id')
            .eq('o_type_id', parseInt(orderTypeId))
            .eq('is_available', true);

        if (bridgeError || !bridgeData || bridgeData.length === 0) {
            if (bridgeError) console.error('Error fetching activities bridge:', bridgeError);
            return [];
        }

        const activityIds = bridgeData.map(b => b.activity_id);

        // 2. Fetch actual activities
        const { data: activitiesData, error: activitiesError } = await supabase
            .from('cfg_activities')
            .select('*')
            .in('id', activityIds)
            .eq('is_available', true)
            .order('description', { ascending: true });

        if (activitiesError) {
            console.error('Error fetching activities:', activitiesError);
            return [];
        }

        return (activitiesData || []).map((item: any) => ({
            id: item.id.toString(),
            description: item.description,
            code: item.code,
            isAvailable: item.is_available
        }));
    },

    async getOrderVisitAssetActivities(ovAssetId: string): Promise<OrderVisitAssetActivity[]> {
        // 1. Fetch bridge records
        const { data: bridgeData, error: bridgeError } = await supabase
            .from('orders_visits_assets_activities')
            .select('*')
            .eq('ova_id', parseInt(ovAssetId))
            .eq('is_deleted', false);

        if (bridgeError || !bridgeData || bridgeData.length === 0) {
            if (bridgeError) console.error('Error fetching asset activities bridge:', bridgeError);
            return [];
        }

        const activityIds = bridgeData.map(b => b.activity_id);

        // 2. Fetch activities to get descriptions
        const { data: activitiesData, error: activitiesError } = await supabase
            .from('cfg_activities')
            .select('id, description, code')
            .in('id', activityIds);

        if (activitiesError) {
            console.error('Error fetching activities for descriptions:', activitiesError);
            return bridgeData.map((item: any) => ({
                id: item.id.toString(),
                orderVisitAssetId: item.order_visit_asset_id.toString(),
                activityId: item.activity_id.toString(),
                isDeleted: item.is_deleted,
                createdUserId: item.created_user_id?.toString(),
                createdAt: item.created_at
            }));
        }

        const activityMap = new Map<string, any>(activitiesData.map((a: any) => [a.id.toString(), a]));

        return bridgeData.map((item: any) => {
            const activity = activityMap.get(item.activity_id.toString());
            return {
                id: item.id.toString(),
                orderVisitAssetId: item.ova_id.toString(),
                activityId: item.activity_id.toString(),
                isDeleted: item.is_deleted,
                createdUserId: item.created_user_id?.toString(),
                createdAt: item.created_at,
                activityDescription: activity?.description,
                activityCode: activity?.code,
                maintenancePlanId: item.maintenance_plan_id?.toString()
            };
        });
    },

    async toggleOrderVisitAssetActivity(ovAssetId: string, activityId: string, userId: string, isSelected: boolean): Promise<void> {
        if (isSelected) {
            // Check if it already exists (could be deleted)
            const { data: existing } = await supabase
                .from('orders_visits_assets_activities')
                .select('id')
                .eq('ova_id', parseInt(ovAssetId))
                .eq('activity_id', parseInt(activityId))
                .maybeSingle();

            if (existing) {
                await supabase
                    .from('orders_visits_assets_activities')
                    .update({ is_deleted: false, updated_at: getBrazilTimestamp(), updated_user_id: parseInt(userId) })
                    .eq('id', existing.id);
            } else {
                await supabase
                    .from('orders_visits_assets_activities')
                    .insert({
                        ova_id: parseInt(ovAssetId),
                        activity_id: parseInt(activityId),
                        created_user_id: parseInt(userId),
                        created_at: getBrazilTimestamp(),
                        is_deleted: false
                    });
            }
        } else {
            await supabase
                .from('orders_visits_assets_activities')
                .update({ is_deleted: true, updated_at: getBrazilTimestamp(), updated_user_id: parseInt(userId) })
                .eq('ova_id', parseInt(ovAssetId))
                .eq('activity_id', parseInt(activityId));
        }
    },

    async getOrderVisitAssetsActivitiesByVisit(visitId: string): Promise<OrderVisitAssetActivity[]> {
        // 1. Get all asset IDs for this visit
        const { data: assets, error: assetsError } = await supabase
            .from('orders_visits_assets')
            .select('id')
            .eq('ov_id', parseInt(visitId));

        if (assetsError || !assets || assets.length === 0) {
            if (assetsError) console.error('Error fetching assets for activities:', assetsError);
            return [];
        }

        const ovaIds = assets.map(a => a.id);

        // 2. Fetch all activities results for these ovaIds (WITHOUT JOINS to avoid PGRST200)
        const { data, error } = await supabase
            .from('orders_visits_assets_activities')
            .select('*')
            .in('ova_id', ovaIds)
            .eq('is_deleted', false);

        if (error) {
            console.error('Error fetching activities records:', error);
            return [];
        }

        // 3. Fetch all cfg_activities to manual merge (to bypass broken FKs in cache)
        const activityIds = Array.from(new Set(data.map(item => item.activity_id)));
        const { data: cfgActivities, error: cfgError } = await supabase
            .from('cfg_activities')
            .select('id, description, code')
            .in('id', activityIds);

        const activitiesMap: Record<string, any> = (cfgActivities || []).reduce((acc, curr) => {
            acc[curr.id.toString()] = curr;
            return acc;
        }, {} as any);

        return (data || []).map((item: any) => {
            const activityInfo = activitiesMap[item.activity_id.toString()];
            return {
                id: item.id.toString(),
                orderVisitAssetId: item.ova_id.toString(),
                activityId: item.activity_id.toString(),
                isDeleted: item.is_deleted,
                createdUserId: item.created_user_id?.toString(),
                createdAt: item.created_at,
                activityDescription: activityInfo?.description,
                activityCode: activityInfo?.code,
                status: item.status,
                comments: item.comments,
                imgFilePath: item.img_file_path,
                imgFilesNames: Array.isArray(item.img_files_names) ? item.img_files_names : (typeof item.img_files_names === 'string' ? JSON.parse(item.img_files_names) : []),
                maintenancePlanId: item.maintenance_plan_id?.toString()
            };
        });
    },

    // -------------------------------------------------------------------------
    // MATERIALS BY VISIT
    // -------------------------------------------------------------------------

    async getOrderVisitAssetsMaterialsByVisit(visitId: string): Promise<OrderVisitAssetMaterial[]> {
        const { data, error } = await supabase
            .from('v_orders_visits_assets_materials')
            .select('*')
            .eq('ov_id', parseInt(visitId));

        if (error) {
            console.error('Error fetching materials by visit:', error);
            return [];
        }

        // A view não traz comments: lê direto da tabela.
        const ovaIds = Array.from(new Set((data || []).map((item: any) => item.ova_id)));
        const { data: notes, error: notesError } = ovaIds.length
            ? await supabase.from('orders_visits_assets_materials').select('id, comments').in('ova_id', ovaIds)
            : { data: [], error: null };
        if (notesError) console.warn('Error fetching visit materials comments:', notesError);
        const commentsById = new Map((notes || []).map((n: any) => [String(n.id), n.comments]));

        return (data || []).map((item: any) => ({
            id: item.id?.toString(),
            ovaId: item.ova_id?.toString(),
            orderVisitAssetId: item.ova_id?.toString(),
            materialId: undefined,
            amount: item.amount || 0,
            valueUnit: item.value_unit || 0,
            discount: item.discount || 0,
            valueTotal: item.value_total || 0,
            comments: commentsById.get(String(item.id)) || '',
            isDeleted: false,
            createdUserId: undefined,
            createdAt: undefined,
            materialDescription: item.description || 'Sem descrição',
            materialCode: item.code || '---',
            materialUnit: item.unit || 'un'
        }));
    },

    // -------------------------------------------------------------------------
    // CLOSE VISIT
    // -------------------------------------------------------------------------

    async closeOrderVisit(
        visitId: string,
        orderId: string,
        statusId: number,
        statusDescription: string,
        suspendedReasonId: string | null,
        causeReasonId: number,
        progress: number,
        user: User,
        endedAt?: string,
        options?: { clientOpId?: string; clientEndedAt?: string }
    ): Promise<void> {
        // Modo offline (F4): encerramento vindo da fila → v4 (hora do aparelho,
        // idempotente, conflito SG409). Sem a v4 no banco, segue a v3 abaixo
        // (a hora gravada vira a do envio).
        if (options?.clientOpId) {
            const { error: v4Error } = await supabase.rpc('flow_order_visit_close_v4', {
                p_visit_id: Number(visitId),
                p_order_id: Number(orderId),
                p_status_id: statusId,
                p_status_description: statusDescription,
                p_suspended_reason_id: suspendedReasonId ? Number(suspendedReasonId) : null,
                p_cause_reason_id: causeReasonId,
                p_progress: progress,
                p_ended_at: endedAt ? toBrazilNaiveDateTime(endedAt) : null,
                p_client_ended_at: options.clientEndedAt || null,
                p_client_op_id: options.clientOpId,
            });
            if (!v4Error) return;
            if (v4Error.code !== 'PGRST202' && v4Error.code !== '42883') {
                const err: any = new Error(v4Error.message || 'Erro ao encerrar visita');
                err.code = v4Error.code;
                throw err;
            }
        }

        // Caminho rápido: tudo numa chamada e numa transação (RPC
        // flow_order_visit_close_v3, migration 20261115). Antes eram 10–15
        // chamadas em sequência (3–7 s no celular) e uma falha no meio deixava
        // visita/OS/SS/equipe inconsistentes. Sem o RPC no banco, segue o
        // caminho antigo abaixo (mesma lógica).
        const { error: rpcError } = await supabase.rpc('flow_order_visit_close_v3', {
            p_visit_id: Number(visitId),
            p_order_id: Number(orderId),
            p_status_id: statusId,
            p_status_description: statusDescription,
            p_suspended_reason_id: suspendedReasonId ? Number(suspendedReasonId) : null,
            p_cause_reason_id: causeReasonId,
            p_progress: progress,
            p_ended_at: endedAt ? toBrazilNaiveDateTime(endedAt) : null,
        });
        if (!rpcError) return;
        if (rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
            // Erro de validação/permissão: mesma mensagem do caminho antigo.
            throw new Error(rpcError.message || 'Erro ao encerrar visita');
        }

        // ── Caminho antigo (RPC ainda não aplicado) ─────────────────────────
        // 1. Validate Vehicles
        const { data: vehicles, error: vehError } = await supabase
            .from('orders_visits_vehicles')
            .select('*')
            .eq('ov_id', visitId);

        if (vehError) throw vehError;

        if (vehicles && vehicles.length > 0) {
            // Registro de ociosidade ('idle') não tem odômetro e não entra
            // na validação de Km.
            const kmVehicles = vehicles.filter(v => v.cost_type !== 'idle');
            const hasInvalid = kmVehicles.some(v =>
                v.recorder_start === null ||
                v.recorder_end === null ||
                Number(v.recorder_start) >= Number(v.recorder_end)
            );

            if (hasInvalid) {
                throw new Error('Existem veículos com apontamento inválido ou incompleto (Km Inicial >= Km Final).');
            }
        }

        const nowTimestamp = getBrazilNaiveTimestamp();
        let endTimestamp = nowTimestamp;

        // Encerramento manual só é aceito quando o contrato da OS permite.
        if (endedAt) {
            const [{ data: visitInfo }, { data: orderInfo }] = await Promise.all([
                supabase.from('orders_visits').select('ov_started_at').eq('id', visitId).maybeSingle(),
                supabase.from('orders').select('contract_id').eq('id', orderId).maybeSingle()
            ]);

            let manualAllowed = false;
            if (orderInfo?.contract_id) {
                const { data: contract, error: contractError } = await supabase
                    .from('contracts')
                    .select('is_manual_visit_start_end')
                    .eq('id', orderInfo.contract_id)
                    .maybeSingle();
                // Enquanto a migration não estiver aplicada, mantém o comportamento antigo.
                if (!contractError) manualAllowed = contract?.is_manual_visit_start_end === true;
            }

            if (manualAllowed) {
                endTimestamp = toBrazilNaiveDateTime(endedAt);

                if (visitInfo?.ov_started_at) {
                    const startedAtNaive = toBrazilNaiveDateTime(String(visitInfo.ov_started_at));
                    if (endTimestamp < startedAtNaive) {
                        throw new Error('Data/hora de encerramento não pode ser anterior ao início da visita.');
                    }
                }
            }
        }

        // 2. Update Order Visit
        const visitUpdate: any = {
            ov_ended_at: endTimestamp,
            ov_status_id: 2, // Encerrada
            ov_o_status_id: statusId,
            ov_o_progress: statusId === 8 ? 1 : (progress / 100)
        };

        if (statusId === 6 && suspendedReasonId) {
            visitUpdate.ov_o_suspended_reason_id = parseInt(suspendedReasonId);
        }

        const { error: visitUpdateError } = await supabase
            .from('orders_visits')
            .update(visitUpdate)
            .eq('id', visitId);
        if (visitUpdateError) throw visitUpdateError;

        // 3. Update Order
        const orderUpdate: any = {
            status_id: statusId,
            status_at: endTimestamp,
            progress: statusId === 8 ? 1 : (progress / 100),
            cause_reason_id: causeReasonId
        };

        const { data: order, error: orderUpdateError } = await supabase
            .from('orders')
            .update(orderUpdate)
            .eq('id', orderId)
            .select('parent_id, order_mask, requested_services, client_id, unit_id, asset_tag_id, asset_tag_sub_id')
            .single();

        if (orderUpdateError) throw orderUpdateError;

        // 3.1 Se for uma OS filha, atualiza a situação da SS pai
        if (order && order.parent_id) {
            await ordersService.updateServiceRequestStatus(order.parent_id.toString());
        }

        // 4. Release Team
        const ovId = parseInt(visitId);
        let { data: team } = await supabase
            .from('orders_visits_teams')
            .select('user_id')
            .eq('ov_id', ovId);

        if (!team || team.length === 0) {
            const { data: stuckUsers } = await supabase
                .from('users')
                .select('id')
                .eq('ov_id_in_progress', ovId);

            if (stuckUsers && stuckUsers.length > 0) {
                team = stuckUsers.map(u => ({ user_id: u.id }));
            }
        }

        if (team && team.length > 0) {
            const userIds = team.map(t => t.user_id);
            const { error: usersError } = await supabase
                .from('users')
                .update({
                    is_available: true,
                    ov_in_progress_leader_id: 0,
                    o_contract_id_in_progress: 0,
                    o_type_id_in_progress: 0,
                    o_type_sub_id_in_progress: 0,
                    o_plan_id_in_progress: 0,
                    o_asset_tag_id_in_progress: 0,
                    o_unit_id_in_progress: 0,
                    o_system_id_in_progress: 0,
                    o_system_parent_id_in_progress: 0,
                    o_unit_type_id_in_progress: 0,
                    o_unit_type_parent_id_in_progress: 0,
                    o_object_id_in_progress: 0,
                    ov_id_in_progress: 0,
                    o_id_in_progress: 0,
                    op_id_in_progress: 0,
                    is_ov_in_progress: false,
                    ov_id_in_progress_mask: null,
                    updated_at: nowTimestamp
                })
                .in('id', userIds);

            if (usersError) throw usersError;
        }

        // 5. Notifications
        if (order && order.parent_id) {
            const { data: followers } = await supabase
                .from('orders_followers')
                .select('user_id')
                .eq('o_id', order.parent_id);

            if (followers && followers.length > 0) {
                const [clientRes, unitRes, tagRes, tagSubRes, followerUsersRes] = await Promise.all([
                    supabase.from('v_companies').select('name:description').eq('id', order.client_id).single(),
                    supabase.from('units').select('description').eq('id', order.unit_id).single(),
                    order.asset_tag_id ? supabase.from('cfg_assets_tags').select('description').eq('id', order.asset_tag_id).single() : { data: null },
                    order.asset_tag_sub_id ? supabase.from('cfg_assets_tags_subs').select('description').eq('id', order.asset_tag_sub_id).single() : { data: null },
                    supabase.from('users').select('id, mobile_whatsapp').in('id', followers.map(f => f.user_id))
                ]);

                const clientName = clientRes.data?.name || 'N/A';
                const unitDesc = unitRes.data?.description || 'N/A';
                const assetTag = tagRes.data?.description || '';
                const assetTagSub = tagSubRes.data?.description || '';
                const followerUsers = followerUsersRes.data || [];

                const notifications = followers.map(f => {
                    const fUser = followerUsers.find(u => u.id === f.user_id);
                    return {
                        user_id_to: f.user_id,
                        user_id_from: user.id,
                        title: 'Visita encerrada.',
                        body: `${user.nameShort || user.nameFull} encerrou a visita:\nOS ${order.order_mask}: ${statusDescription}\nCliente: ${clientName}\nUnidade: ${unitDesc}\nSetor/Posição: ${assetTag}${assetTagSub ? '/' + assetTagSub : ''}\nServicos a realizar: ${order.requested_services || ''}`,
                        type: 'Visita encerrada',
                        created_at: nowTimestamp,
                        is_read: false,
                        user_to_whatsapp: fUser?.mobile_whatsapp
                    };
                });

                await supabase.from('users_notifications').insert(notifications);
            }
        }
    },

    // -------------------------------------------------------------------------
    // BULK MERGED
    // -------------------------------------------------------------------------

    async getOrdersVisitsServicesMerged(ovIds: string[]): Promise<any[]> {
        if (!ovIds.length) return [];
        try {
            return await selectInBatches(ovIds, batch =>
                supabase.from('v_orders_visits_services').select('*').in('ov_id', batch), 'bulk services');
        } catch {
            return [];
        }
    },

    /** Dados mínimos das visitas (máscara, OS, unidade, início) para o detalhamento do resumo consolidado. */
    async getOrdersVisitsBriefByIds(ovIds: string[]): Promise<{ id: string; ovMask: string; orderMask: string; unitDescription: string; ovStartedAt: string | null }[]> {
        if (!ovIds.length) return [];
        try {
            const rows = await selectInBatches(ovIds, batch =>
                supabase.from('v_orders_visits').select('id, ov_mask, o_mask, o_unit_description, ov_started_at').in('id', batch), 'visits brief');
            return rows.map((r: any) => ({
                id: String(r.id),
                ovMask: r.ov_mask || String(r.id),
                orderMask: r.o_mask || '',
                unitDescription: r.o_unit_description || '',
                ovStartedAt: r.ov_started_at || null,
            }));
        } catch {
            return [];
        }
    },

    async getOrdersVisitsMaterialsMerged(ovIds: string[]): Promise<any[]> {
        if (!ovIds.length) return [];
        try {
            return await selectInBatches(ovIds, batch =>
                supabase.from('v_orders_visits_assets_materials').select('*').in('ov_id', batch), 'bulk materials');
        } catch {
            return [];
        }
    },

    async getOrdersVisitsVehiclesMerged(ovIds: string[]): Promise<any[]> {
        if (!ovIds.length) return [];
        try {
            return await selectInBatches(ovIds, batch =>
                supabase.from('v_orders_visits_vehicles').select('*').in('ov_id', batch), 'bulk vehicles');
        } catch {
            return [];
        }
    },

    async getOrdersVisitsAssetsMovedMerged(ovIds: string[]): Promise<any[]> {
        if (!ovIds.length) return [];
        let data: any[];
        try {
            data = await selectInBatches(ovIds, batch =>
                supabase.from('v_orders_visits_assets').select('*').in('ov_id', batch).eq('is_moved', true),
                'moved assets');
        } catch {
            return [];
        }

        const ensureArray = (val: any): string[] => {
            if (Array.isArray(val)) {
                if (val.length === 1 && typeof val[0] === 'string' && val[0].startsWith('[')) {
                    try {
                        const parsed = JSON.parse(val[0]);
                        if (Array.isArray(parsed)) return parsed;
                    } catch (e) {
                        // fallback
                    }
                }
                return val;
            }
            if (typeof val === 'string' && val.trim()) {
                if (val.startsWith('{') && val.endsWith('}')) {
                    return val.substring(1, val.length - 1).split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
                }
                try {
                    const parsed = JSON.parse(val);
                    if (Array.isArray(parsed)) return parsed;
                } catch (e) {
                    return [val];
                }
            }
            return [];
        };

        return (data || []).map((item: any) => {
            const beforeFiles = ensureArray(item.before_img_files_names || item.before_img_file_name);
            const afterFiles = ensureArray(item.after_img_files_names || item.after_img_file_name);
            const oCompanyId = item.o_company_id || item.company_id || '0';
            const assetId = item.asset_id || '0';

            return {
                id: item.id,
                isMoved: item.is_moved,
                assetTypeId: item.asset_type_id,
                assetTypeDescription: item.asset_type_description || 'N/A',
                code: item.code || '',
                description: item.description || '',
                brand: item.brand,
                model: item.model,
                serial: item.serial,
                beforeUnitDescription: item.before_unit_description || '',
                afterUnitDescription: item.after_unit_description || '',
                beforeTagDescription: item.before_tag_description || '',
                afterTagDescription: item.after_tag_description || '',
                beforeTagSubDescription: item.before_tag_sub_description || '',
                afterTagSubDescription: item.after_tag_sub_description || '',
                beforeTagSubLocationId: item.before_tag_sub_location_id?.toString(),
                afterTagSubLocationId: item.after_tag_sub_location_id?.toString(),
                beforeTagSubLocationCode: item.before_tag_sub_location_code,
                afterTagSubLocationCode: item.after_tag_sub_location_code,
                beforeStatusDescription: item.before_status_description || '',
                afterStatusDescription: item.after_status_description || '',
                beforeStatusAt: item.before_status_at,
                afterStatusAt: item.after_status_at,
                beforeStatusColor: item.status_color || item.before_status_color || '',
                afterStatusColor: item.after_status_color || '',
                beforeClientName: item.before_client_name || '',
                afterClientName: item.after_client_name || '',
                movedComments: item.moved_comments || '',
                ovMask: item.ov_mask || '',
                orderMask: item.o_mask || item.order_mask || '',
                imgUrl: beforeFiles.length > 0 ?
                    getPublicImageUrl(item.before_img_file_path || `companies/${oCompanyId}/assets/${assetId}`, beforeFiles[0]) : undefined,
                afterImgUrl: afterFiles.length > 0 ?
                    getPublicImageUrl(item.after_img_file_path || `companies/${oCompanyId}/assets/${assetId}`, afterFiles[0]) : undefined,
            };
        });
    },

    // -------------------------------------------------------------------------
    // REPORT / REVISE / APPROVE
    // -------------------------------------------------------------------------

    async reportOrderVisit(visitId: string, userId: string, options?: { reportedAt?: string; idempotent?: boolean }): Promise<void> {
        // 1. Verificar se a visita existe e está em rascunho (processing_id = 1) ou rejeitada (4)
        const { data: visit, error: visitError } = await supabase
            .from('orders_visits')
            .select('ov_processing_id, ov_reported_user_id')
            .eq('id', visitId)
            .single();

        if (visitError || !visit) {
            throw new Error('Visita não encontrada');
        }

        // Modo offline (F4): reenvio da fila depois de já ter relatado → nada a fazer.

        if (options?.idempotent && visit.ov_processing_id === 2 && String(visit.ov_reported_user_id) === String(userId)) {

            return;

        }


        if (visit.ov_processing_id !== 1 && visit.ov_processing_id !== 4) {
            throw new Error('Apenas visitas em rascunho ou rejeitadas podem ser reportadas');
        }

        // 2. Verificar o status dos ativos baseado no estado da visita
        const { data: assets, error: assetsError } = await supabase
            .from('v_orders_visits_assets')
            .select('processing_id')
            .eq('ov_id', visitId);

        if (assetsError) {
            throw new Error('Erro ao verificar ativos da visita');
        }

        // Se houver ativos, aplicar a regra de validação
        if (assets && assets.length > 0) {
            if (visit.ov_processing_id === 1) {
                // Se a visita for rascunho, TODOS os ativos devem estar reportados (2)
                const hasUnreportedAssets = assets.some((asset: any) => asset.processing_id !== 2);
                if (hasUnreportedAssets) {
                    throw new Error('Todos os ativos devem estar reportados antes de reportar a visita');
                }
            } else if (visit.ov_processing_id === 4) {
                // Se a visita foi rejeitada, NENHUM ativo pode estar rejeitado (4)
                const hasRejectedAssets = assets.some((asset: any) => asset.processing_id === 4);
                if (hasRejectedAssets) {
                    throw new Error('Não é possível reportar a visita enquanto houver ativos rejeitados');
                }
            }
        }

        // 3. Atualizar a visita
        const timestamp = options?.reportedAt || getBrazilTimestamp();
        const { error: updateError } = await supabase
            .from('orders_visits')
            .update({
                ov_processing_id: 2,
                ov_reported_user_id: Number(userId),
                ov_reported_at: timestamp
            })
            .eq('id', visitId);

        if (updateError) {
            console.error('Error reporting visit:', updateError);
            throw new Error('Erro ao reportar visita');
        }
    },

    /**
     * Marca uma visita como REVISADA (3), validando que TODOS os seus ativos já estão REVISADOS.
     * Visível/acionável quando: visita está REPORTADA (2) e ovAssetsAmount === ovAssetsRevisedAmount.
     * @param visitId ID da visita
     * @param userId ID do usuário que está marcando como revisada
     * @param situation Situação da OS conferida pelo revisor (progresso em %)
     */
    async markOrderVisitAsRevised(
        visitId: string,
        userId: string,
        situation: { statusId: number; suspendedReasonId?: number; causeReasonId: number; progress: number }
    ): Promise<void> {
        const visitIdNum = parseInt(visitId, 10);

        // 1. Buscar a visita
        const { data: visit, error: visitError } = await supabase
            .from('v_orders_visits')
            .select('id, o_id, ov_processing_id, ov_mask, ov_team_leader_id, ov_ended_at')
            .eq('id', visitIdNum)
            .single();

        if (visitError || !visit) {
            console.error('markOrderVisitAsRevised: visit not found', { visitId, visitError });
            throw new Error('Visita não encontrada');
        }

        // 2. Só é possível revisar uma visita REPORTADA (2)
        if (Number(visit.ov_processing_id) !== 2) {
            throw new Error('Apenas visitas reportadas podem ser marcadas como revisadas');
        }

        // 3. Validar que TODOS os ativos estão com processing_id = 3 (REVISADA).
        const { data: assets, error: assetsError } = await supabase
            .from('v_orders_visits_assets')
            .select('processing_id')
            .eq('ov_id', visitIdNum);

        if (assetsError) {
            console.error('markOrderVisitAsRevised: assets fetch error', assetsError);
            throw new Error('Erro ao verificar ativos da visita');
        }

        const totalAssets = (assets || []).length;
        const revisedAssets = (assets || []).filter((a: any) => Number(a.processing_id) === 3).length;

        if (totalAssets === 0) {
            throw new Error('A visita não possui ativos para revisar');
        }
        if (revisedAssets !== totalAssets) {
            throw new Error(`Todos os ativos precisam estar revisados (${revisedAssets}/${totalAssets} revisados)`);
        }

        const timestamp = getBrazilTimestamp();
        const progress = situation.statusId === 8 ? 1 : situation.progress / 100;

        // 4. Atualizar a OS (e a SS pai) antes da visita: se falhar, a visita
        // continua REPORTADA e a revisão pode ser refeita
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('status_id, parent_id')
            .eq('id', visit.o_id)
            .single();

        if (orderError || !order) {
            console.error('markOrderVisitAsRevised: order fetch error', orderError);
            throw new Error('Erro ao atualizar a OS');
        }

        // OS na situação 5 não é alterada (mesma regra da aprovação)
        if (Number(order.status_id) !== 5) {
            const { error: orderUpdateError } = await supabase
                .from('orders')
                .update({
                    status_id: situation.statusId,
                    status_at: visit.ov_ended_at,
                    progress,
                    cause_reason_id: situation.causeReasonId,
                    updated_user_id: Number(userId),
                    updated_at: timestamp
                })
                .eq('id', visit.o_id)
                .select('id')
                .single();

            if (orderUpdateError) {
                console.error('markOrderVisitAsRevised: order update error', orderUpdateError);
                throw new Error('Erro ao atualizar a OS');
            }

            if (order.parent_id) {
                await ordersService.updateServiceRequestStatus(String(order.parent_id));
            }
        }

        // 5. Atualizar a visita para processing_id = 3 (REVISADA)
        const { error: updateError } = await supabase
            .from('orders_visits')
            .update({
                ov_o_status_id: situation.statusId,
                ov_o_progress: progress,
                ov_o_suspended_reason_id: situation.statusId === 6 ? (situation.suspendedReasonId ?? null) : null,
                ov_processing_id: 3,
                ov_revised_user_id: Number(userId),
                ov_revised_at: timestamp
            })
            .eq('id', visitIdNum);

        if (updateError) {
            console.error('Error marking visit as revised:', updateError);
            throw new Error('Erro ao marcar visita como revisada');
        }

        // 6. Notificar o líder da equipe
        try {
            if (visit.ov_team_leader_id) {
                const { data: currentUser } = await supabase
                    .from('users')
                    .select('name_short, name_full')
                    .eq('id', userId)
                    .single();

                const reviewerName = currentUser?.name_short || currentUser?.name_full || 'Supervisor';
                const visitMask = visit.ov_mask || 'N/A';

                await supabase.from('users_notifications').insert({
                    user_id_to: visit.ov_team_leader_id,
                    user_id_from: Number(userId),
                    title: 'Visita Revisada',
                    body: `${reviewerName} revisou a visita ${visitMask}. Todos os ativos foram conferidos.`,
                    type: 'Visita Revisada',
                    created_at: timestamp,
                    is_read: false,
                    o_id: visit.o_id
                });
            }
        } catch (notifErr) {
            console.error('Error sending notification for visit revision:', notifErr);
        }
    },

    async updateOrderVisitProcessing(visitId: string, processingId: number, userId: string, extraData?: { statusId: number; progress: number; suspendedReasonId?: number | null; causeReasonId?: number | null }): Promise<void> {
        if (processingId === 5) {
            if (!extraData) {
                throw new Error('Dados da OS são obrigatórios para aprovar a visita');
            }

            const { error } = await supabase.rpc('approve_order_visit_with_maintenance_plans', {
                p_visit_id: parseInt(visitId, 10),
                p_user_id: parseInt(userId, 10),
                p_order_status_id: extraData.statusId,
                p_progress: extraData.progress,
                p_suspended_reason_id: extraData.suspendedReasonId ?? null,
                p_cause_reason_id: extraData.causeReasonId ?? null
            });

            if (error) {
                console.error('Error approving visit and registering maintenance plans:', error);
                throw new Error('Erro ao aprovar visita e registrar planos de manutenção');
            }
            return;
        }

        const payload: any = {
            ov_processing_id: processingId
        };

        if (extraData) {
            payload.ov_o_status_id = extraData.statusId;
            payload.ov_o_progress = extraData.statusId === 8 ? 1 : (extraData.progress / 100);
            payload.ov_o_suspended_reason_id = extraData.statusId === 6 ? (extraData.suspendedReasonId || null) : null;
        }

        const { error } = await supabase
            .from('orders_visits')
            .update(payload)
            .eq('id', parseInt(visitId));

        if (error) {
            console.error('Error updating visit processing:', error);
            throw new Error('Erro ao atualizar processamento da visita');
        }
    },

    async disapproveOrderVisit(visitId: string, userId: string): Promise<void> {
        // 1. Get visit details for notification
        const { data: visit, error: fetchError } = await supabase
            .from('v_orders_visits')
            .select('*')
            .eq('id', visitId)
            .single();

        if (fetchError || !visit) throw fetchError || new Error('Visita não encontrada');

        const now = getBrazilTimestamp();

        // 2. Update the visit status
        const { error: updateError } = await supabase
            .from('orders_visits')
            .update({
                ov_processing_id: 4, // Ajuste / Rejeitado
                ov_disapproved_at: now,
                ov_disapproved_user_id: parseInt(userId)
            })
            .eq('id', parseInt(visitId));

        if (updateError) throw updateError;

        // 3. Send Notification to Team Leader
        try {
            if (visit.ov_team_leader_id) {
                const { data: leaderUser } = await supabase.from('users').select('name_short, mobile_whatsapp').eq('id', visit.ov_team_leader_id).single();
                const { data: currentUser } = await supabase.from('users').select('name_short, name_full').eq('id', userId).single();

                const authorizingUserName = currentUser?.name_short || currentUser?.name_full || 'Supervisor';
                const visitMask = visit.ov_mask || 'N/A';

                await supabase.from('users_notifications').insert({
                    user_id_to: visit.ov_team_leader_id,
                    user_id_from: parseInt(userId),
                    title: 'Visita Rejeitada para Ajuste',
                    body: `${authorizingUserName} rejeitou a visita ${visitMask} para ajustes.\nVerifique os ativos rejeitados no relatório técnico.`,
                    type: 'Visita Rejeitada',
                    created_at: now,
                    is_read: false,
                    o_id: visit.o_id,
                    user_to_whatsapp: leaderUser?.mobile_whatsapp
                });
            }
        } catch (notifErr) {
            console.error('Error sending notification for visit disapproval:', notifErr);
        }
    },

    async checkMovedAssetsForVisit(visitId: string): Promise<number> {
        const { count, error } = await supabase
            .from('orders_visits_assets')
            .select('*', { count: 'exact', head: true })
            .eq('ov_id', parseInt(visitId))
            .eq('is_moved', true);

        if (error) {
            console.error('Error checking moved assets for visit:', error);
            throw new Error('Erro ao verificar ativos movimentados');
        }
        return count || 0;
    },

    async reverseOrderVisitApproval(visitId: string): Promise<void> {
        const { error } = await supabase.rpc('reverse_order_visit_approval', {
            p_visit_id: parseInt(visitId, 10)
        });

        if (error) {
            console.error('Error reversing visit approval and maintenance plans:', error);
            throw new Error('Erro ao reverter aprovação da visita');
        }

        await visitsService.syncOrderVisitAssetsProcessing(visitId);
    },

    // -------------------------------------------------------------------------
    // TRACKER
    // -------------------------------------------------------------------------

    async getUserTrackerInterval(userId: string): Promise<number | null> {
        const { data, error } = await supabase
            .from('users')
            .select('tracker_interval_seconds')
            .eq('id', userId)
            .single();

        if (error) {
            console.error('Error fetching tracker interval:', error);
            return null;
        }

        return data?.tracker_interval_seconds ?? null;
    },

    // -------------------------------------------------------------------------
    // PREVENTIVE MAINTENANCE PLANS
    // -------------------------------------------------------------------------

    async getMaintenancePlans(assetTypeId?: string): Promise<MaintenancePlan[]> {
        let query = supabase.from('maintenances_plans').select('*').eq('is_deleted', false).eq('is_available', true);
        if (assetTypeId) {
            query = query.or(`asset_type_id.eq.${assetTypeId},asset_type_id.is.null`);
        }
        const { data, error } = await query.order('description', { ascending: true });
        if (error) {
            console.error('Error fetching maintenance plans:', error);
            return [];
        }
        return data.map((item: any) => ({
            id: item.id.toString(),
            code: item.code,
            description: item.description,
            assetTypeId: item.asset_type_id?.toString(),
            isAvailable: item.is_available,
            isDeleted: item.is_deleted
        }));
    },

    async getMaintenancePlanById(id: string): Promise<MaintenancePlan | null> {
        const { data, error } = await supabase.from('maintenances_plans').select('*').eq('id', parseInt(id)).single();
        if (error || !data) return null;
        return {
            id: data.id.toString(),
            code: data.code,
            description: data.description,
            assetTypeId: data.asset_type_id?.toString(),
            isAvailable: data.is_available,
            isDeleted: data.is_deleted
        };
    },

    async createMaintenancePlan(plan: Partial<MaintenancePlan>, userId: string): Promise<MaintenancePlan> {
        const { data, error } = await supabase
            .from('maintenances_plans')
            .insert({
                code: plan.code,
                description: plan.description,
                asset_type_id: plan.assetTypeId ? parseInt(plan.assetTypeId) : null,
                is_available: plan.isAvailable !== undefined ? plan.isAvailable : true,
                created_user_id: parseInt(userId)
            })
            .select()
            .single();

        if (error) throw error;
        return {
            id: data.id.toString(),
            code: data.code,
            description: data.description,
            assetTypeId: data.asset_type_id?.toString(),
            isAvailable: data.is_available,
            isDeleted: data.is_deleted
        };
    },

    async updateMaintenancePlan(id: string, plan: Partial<MaintenancePlan>, userId: string): Promise<MaintenancePlan> {
        const payload: any = {
            updated_user_id: parseInt(userId),
            updated_at: getBrazilTimestamp()
        };
        if (plan.code !== undefined) payload.code = plan.code;
        if (plan.description !== undefined) payload.description = plan.description;
        if (plan.assetTypeId !== undefined) payload.asset_type_id = plan.assetTypeId ? parseInt(plan.assetTypeId) : null;
        if (plan.isAvailable !== undefined) payload.is_available = plan.isAvailable;

        const { data, error } = await supabase
            .from('maintenances_plans')
            .update(payload)
            .eq('id', parseInt(id))
            .select()
            .single();

        if (error) throw error;
        return {
            id: data.id.toString(),
            code: data.code,
            description: data.description,
            assetTypeId: data.asset_type_id?.toString(),
            isAvailable: data.is_available,
            isDeleted: data.is_deleted
        };
    },

    async getMaintenancePlanSections(planId: string): Promise<MaintenancePlanSection[]> {
        const { data, error } = await supabase
            .from('maintenances_plans_sections')
            .select('*')
            .eq('maintenance_plan_id', parseInt(planId))
            .eq('is_deleted', false)
            .order('order_index', { ascending: true });
        if (error) throw error;
        return data.map((item: any) => ({
            id: item.id.toString(),
            maintenancePlanId: item.maintenance_plan_id.toString(),
            description: item.description,
            isAvailable: item.is_available,
            isDeleted: item.is_deleted,
            orderIndex: item.order_index
        }));
    },

    async createMaintenancePlanSection(section: Partial<MaintenancePlanSection>, userId: string): Promise<MaintenancePlanSection> {
        if (!section.maintenancePlanId) throw new Error("maintenancePlanId is required");

        const { data, error } = await supabase
            .from('maintenances_plans_sections')
            .insert({
                maintenance_plan_id: parseInt(section.maintenancePlanId),
                description: section.description,
                is_available: section.isAvailable !== undefined ? section.isAvailable : true,
                created_user_id: parseInt(userId),
                order_index: section.orderIndex || 0
            })
            .select()
            .single();

        if (error) throw error;
        return {
            id: data.id.toString(),
            maintenancePlanId: data.maintenance_plan_id.toString(),
            description: data.description,
            isAvailable: data.is_available,
            isDeleted: data.is_deleted,
            orderIndex: data.order_index
        };
    },

    async updateMaintenancePlanSection(id: string, section: Partial<MaintenancePlanSection>, userId: string): Promise<MaintenancePlanSection> {
        const payload: any = {
            updated_user_id: parseInt(userId),
            updated_at: getBrazilTimestamp()
        };
        if (section.description !== undefined) payload.description = section.description;
        if (section.isAvailable !== undefined) payload.is_available = section.isAvailable;
        if (section.orderIndex !== undefined) payload.order_index = section.orderIndex;
        if (section.isDeleted !== undefined) {
             payload.is_deleted = section.isDeleted;
             if(section.isDeleted) payload.deleted_user_id = parseInt(userId);
        }

        const { data, error } = await supabase
            .from('maintenances_plans_sections')
            .update(payload)
            .eq('id', parseInt(id))
            .select()
            .single();

        if (error) throw error;
        return {
            id: data.id.toString(),
            maintenancePlanId: data.maintenance_plan_id.toString(),
            description: data.description,
            isAvailable: data.is_available,
            isDeleted: data.is_deleted,
            orderIndex: data.order_index
        };
    },

    async getMaintenancePlanSectionActivities(sectionId: string): Promise<MaintenancePlanSectionActivity[]> {
        const { data, error } = await supabase
            .from('maintenances_plans_sections_activities')
            .select('*, cfg_activities(description, code)')
            .eq('maintenance_plan_section_id', parseInt(sectionId))
            .eq('is_deleted', false)
            .order('order_index', { ascending: true });
        if (error) return [];
        return data.map((item: any) => ({
            id: item.id.toString(),
            maintenancePlanSectionId: item.maintenance_plan_section_id.toString(),
            activityId: item.activity_id.toString(),
            isAvailable: item.is_available,
            isDeleted: item.is_deleted,
            orderIndex: item.order_index,
            description: item.description,
            commentsDefault: item.comments_default,
            activityDescription: item.cfg_activities?.description,
            activityCode: item.cfg_activities?.code
        }));
    },

    async createMaintenancePlanSectionActivity(sectionId: string, activityId: string, userId: string, orderIndex?: number, description?: string, commentsDefault?: string): Promise<MaintenancePlanSectionActivity> {
        // We use upsert to avoid duplicate keys issues if deleted and re-added
        const payload: any = {
            maintenance_plan_section_id: parseInt(sectionId),
            activity_id: parseInt(activityId),
            created_user_id: parseInt(userId),
            is_deleted: false,
            is_available: true,
            order_index: orderIndex || 0,
            description: description,
            comments_default: commentsDefault
        };

        const { data, error } = await supabase
            .from('maintenances_plans_sections_activities')
            .upsert(payload, { onConflict: 'maintenance_plan_section_id,activity_id' })
            .select('*, cfg_activities(description, code)')
            .single();

        if (error) throw error;
        return {
            id: data.id.toString(),
            maintenancePlanSectionId: data.maintenance_plan_section_id.toString(),
            activityId: data.activity_id.toString(),
            isAvailable: data.is_available,
            isDeleted: data.is_deleted,
            orderIndex: data.order_index,
            description: data.description,
            commentsDefault: data.comments_default,
            activityDescription: data.cfg_activities?.description,
            activityCode: data.cfg_activities?.code
        };
    },

    async updateMaintenancePlanSectionActivity(id: string, payload: Partial<MaintenancePlanSectionActivity>, userId: string): Promise<void> {
        const dbPayload: any = {
            updated_user_id: parseInt(userId),
            updated_at: getBrazilTimestamp()
        };
        if (payload.orderIndex !== undefined) dbPayload.order_index = payload.orderIndex;
        if (payload.description !== undefined) dbPayload.description = payload.description;
        if (payload.commentsDefault !== undefined) dbPayload.comments_default = payload.commentsDefault;
        if (payload.isDeleted !== undefined) {
             dbPayload.is_deleted = payload.isDeleted;
             if(payload.isDeleted) dbPayload.deleted_user_id = parseInt(userId);
        }

        const { error } = await supabase
            .from('maintenances_plans_sections_activities')
            .update(dbPayload)
            .eq('id', parseInt(id));

        if (error) throw error;
    },

    async removeMaintenancePlanSectionActivity(sectionActivityId: string, userId: string): Promise<void> {
        const { error } = await supabase
            .from('maintenances_plans_sections_activities')
            .update({
                is_deleted: true,
                deleted_user_id: parseInt(userId),
                deleted_at: getBrazilTimestamp()
            })
            .eq('id', parseInt(sectionActivityId));

        if (error) throw error;
    },

    // To load checklist for an asset visit (fetch all activities filled out with maintenance_plan_id)
    async getMaintenanceChecklistItemsByVisit(ovAssetId: string): Promise<OrderVisitAssetActivity[]> {
        const { data, error } = await supabase
            .from('orders_visits_assets_activities')
            .select('*')
            .eq('ova_id', parseInt(ovAssetId))
            .not('maintenance_plan_id', 'is', null)
            .neq('maintenance_plan_id', 0)
            .eq('is_deleted', false);

        if (error) {
            console.error('Error fetching visit checklist items:', error);
            return [];
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            orderVisitAssetId: item.ova_id.toString(),
            activityId: item.activity_id.toString(),
            isDeleted: item.is_deleted,
            createdUserId: item.created_user_id?.toString(),
            createdAt: item.created_at,
            maintenancePlanId: item.maintenance_plan_id?.toString(),
            status: item.status,
            imgFilePath: item.img_file_path,
            imgFilesNames: Array.isArray(item.img_files_names) ? item.img_files_names : (typeof item.img_files_names === 'string' ? JSON.parse(item.img_files_names) : []),
            comments: item.comments
        }));
    },

    async getMaintenanceChecklistItems(ovAssetId: string, planId: string): Promise<OrderVisitAssetActivity[]> {
        const { data, error } = await supabase
            .from('orders_visits_assets_activities')
            .select('*')
            .eq('ova_id', parseInt(ovAssetId))
            .eq('maintenance_plan_id', parseInt(planId))
            .eq('is_deleted', false);

        if (error) {
            console.error('Error fetching maintenance checklist items:', error);
            return [];
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            orderVisitAssetId: item.ova_id.toString(),
            activityId: item.activity_id.toString(),
            isDeleted: item.is_deleted,
            createdUserId: item.created_user_id?.toString(),
            createdAt: item.created_at,
            maintenancePlanId: item.maintenance_plan_id?.toString(),
            status: item.status,
            imgFilePath: item.img_file_path,
            imgFilesNames: item.img_files_names,
            comments: item.comments
        }));
    },

    // To load checklist history for an asset across all visits
    async getGlobalMaintenanceChecklistItems(assetId: string, planId: string, currentOvaId?: string): Promise<OrderVisitAssetActivity[]> {
        try {
            // Fetch all OrderVisitAsset records for this asset and plan, ordered by ID DESC (latest first)
            const { data: ovaRecords, error: ovaError } = await supabase
                .from('orders_visits_assets')
                .select('id')
                .eq('asset_id', parseInt(assetId))
                .eq('maintenance_plan_id', parseInt(planId))
                .eq('is_deleted', false)
                .order('id', { ascending: false });

            if (ovaError || !ovaRecords || ovaRecords.length === 0) {
                return [];
            }

            // Exclude current visit
            const previousOvas = currentOvaId
                ? ovaRecords.filter(r => r.id.toString() !== currentOvaId.toString())
                : ovaRecords;

            if (previousOvas.length === 0) return [];

            // Limit to the last 50 visits to avoid huge IN queries
            const previousOvaIds = previousOvas.map(r => r.id).slice(0, 50);

            // Fetch activities for all selected previous OVAs, only where status is filled
            const { data, error } = await supabase
                .from('orders_visits_assets_activities')
                .select('*')
                .in('ova_id', previousOvaIds)
                .eq('maintenance_plan_id', parseInt(planId))
                .not('status', 'is', null)
                .order('ova_id', { ascending: false });

            if (error) {
                console.error('Error fetching global maintenance checklist items:', error);
                return [];
            }

            // Filter to keep only the absolute most recent status for each activity
            const latestActivitiesMap = new Map<number, any>();
            for (const item of data || []) {
                if (!latestActivitiesMap.has(item.activity_id)) {
                    latestActivitiesMap.set(item.activity_id, item);
                }
            }

            return Array.from(latestActivitiesMap.values()).map((item: any) => ({
                id: item.id.toString(),
                orderVisitAssetId: item.ova_id.toString(),
                activityId: item.activity_id.toString(),
                isDeleted: item.is_deleted,
                createdUserId: item.created_user_id?.toString(),
                createdAt: item.created_at,
                maintenancePlanId: item.maintenance_plan_id?.toString(),
                status: item.status,
                imgFilePath: item.img_file_path,
                imgFilesNames: Array.isArray(item.img_files_names) ? item.img_files_names : (typeof item.img_files_names === 'string' ? JSON.parse(item.img_files_names) : []),
                comments: item.comments
            }));
        } catch (error) {
            console.error('Catch in getGlobalMaintenanceChecklistItems:', error);
            return [];
        }
    },

    async updateOrderVisitAssetPlan(ovAssetId: string, planId: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_assets')
            .update({ maintenance_plan_id: planId ? parseInt(planId) : null })
            .eq('id', parseInt(ovAssetId));

        if (error) {
            console.error('Error updating order visit asset plan:', error);
            throw error;
        }
    },

    async updateOrderVisitAssetProgress(ovAssetId: string, progress: number): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_assets')
            .update({ maintenance_plan_progress: progress })
            .eq('id', parseInt(ovAssetId));

        if (error) {
            console.error('Error updating order visit asset progress:', error);
            throw error;
        }
    },

    async upsertMaintenanceChecklistItem(
        ovAssetId: string,
        planId: string,
        activityId: string,
        userId: string,
        updates: {
            status?: 'OK' | 'NOK' | 'NA' | null,
            comments?: string,
            imgFilePath?: string,
            imgFilesNames?: any
        }
    ): Promise<OrderVisitAssetActivity | null> {
        const dbUpdates: any = {
            updated_user_id: parseInt(userId),
            updated_at: getBrazilTimestamp()
        };
        if (updates.status !== undefined) dbUpdates.status = updates.status;
        if (updates.comments !== undefined) dbUpdates.comments = updates.comments;
        if (updates.imgFilePath !== undefined) dbUpdates.img_file_path = updates.imgFilePath;
        if (updates.imgFilesNames !== undefined) dbUpdates.img_files_names = updates.imgFilesNames;

        const { data: existing } = await supabase
            .from('orders_visits_assets_activities')
            .select('id')
            .eq('ova_id', parseInt(ovAssetId))
            .eq('maintenance_plan_id', parseInt(planId))
            .eq('activity_id', parseInt(activityId))
            .maybeSingle();

        let resultData = null;

        if (existing) {
            const { data, error } = await supabase
                .from('orders_visits_assets_activities')
                .update({ ...dbUpdates, is_deleted: false })
                .eq('id', existing.id)
                .select()
                .single();
            if (error) throw error;
            resultData = data;
        } else {
            const { data, error } = await supabase
                .from('orders_visits_assets_activities')
                .insert({
                    ova_id: parseInt(ovAssetId),
                    activity_id: parseInt(activityId),
                    maintenance_plan_id: parseInt(planId),
                    created_user_id: parseInt(userId),
                    created_at: getBrazilTimestamp(),
                    is_deleted: false,
                    ...dbUpdates
                })
                .select()
                .single();
            if (error) throw error;
            resultData = data;
        }

        if (resultData) {
            return {
                id: resultData.id.toString(),
                orderVisitAssetId: resultData.ova_id.toString(),
                activityId: resultData.activity_id.toString(),
                isDeleted: resultData.is_deleted,
                createdUserId: resultData.created_user_id?.toString(),
                createdAt: resultData.created_at,
                maintenancePlanId: resultData.maintenance_plan_id?.toString(),
                status: resultData.status,
                imgFilePath: resultData.img_file_path,
                imgFilesNames: Array.isArray(resultData.img_files_names) ? resultData.img_files_names : (typeof resultData.img_files_names === 'string' ? JSON.parse(resultData.img_files_names) : []),
                comments: resultData.comments
            };
        }
        return null;
    },

    async deleteMaintenanceChecklistItem(ovAssetId: string, planId: string, activityId: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_assets_activities')
            .delete()
            .eq('ova_id', parseInt(ovAssetId))
            .eq('maintenance_plan_id', parseInt(planId))
            .eq('activity_id', parseInt(activityId));

        if (error) {
            console.error('Error deleting maintenance checklist item:', error);
            throw error;
        }
    },

    async uploadChecklistImage(ovAssetId: string, activityId: string, file: File, companyId?: string, assetId?: string, onProgress?: (progress: number) => void): Promise<{ path: string; filename: string }> {
        const uniqueSuffix = Math.random().toString(36).substring(7);

        // Ensure no spaces or special characters in IDs and paths
        const cleanOvAssetId = String(ovAssetId || '').trim().replace(/[^a-zA-Z0-9]/g, '_');
        const cleanActivityId = String(activityId || '').trim().replace(/[^a-zA-Z0-9]/g, '_');
        const cleanCompanyId = String(companyId || '').trim().replace(/[^a-zA-Z0-9]/g, '_');
        const cleanAssetId = String(assetId || '').trim().replace(/[^a-zA-Z0-9]/g, '_');

        const fileName = `checklist_${cleanOvAssetId}_${cleanActivityId}_${Date.now()}_${uniqueSuffix}.webp`;

        // Pattern: companies/{companyId}/assets/{assetId}
        const folderPath = (cleanCompanyId && cleanAssetId && cleanCompanyId !== 'undefined' && cleanAssetId !== 'undefined')
            ? `companies/${cleanCompanyId}/assets/${cleanAssetId}`
            : `checklist/${cleanOvAssetId}/${cleanActivityId}`;

        const fullPath = `${folderPath}/${fileName}`.replace(/\s+/g, '_');

        const result = await r2Service.uploadImageWithVariants(file, fullPath, onProgress);
        return { path: folderPath, filename: result.filename };
    },

    async removeChecklistImage(ovAssetId: string, planId: string, activityId: string, fileName: string, userId: string): Promise<OrderVisitAssetActivity | null> {
        // 1. Fetch current record
        const { data: existing, error: fetchError } = await supabase
            .from('orders_visits_assets_activities')
            .select('*')
            .eq('ova_id', parseInt(ovAssetId))
            .eq('maintenance_plan_id', parseInt(planId))
            .eq('activity_id', parseInt(activityId))
            .maybeSingle();

        if (fetchError || !existing) throw fetchError || new Error('Item de checklist não encontrado');

        // 2. Filter out the specific file
        const currentList: string[] = existing.img_files_names || [];
        const newList = currentList.filter(f => f !== fileName);

        // 3. Try to delete from R2 (original + variantes)
        try {
            // Replicate the path logic from the component/upload to ensure consistency
            const folderPath = existing.img_file_path || `checklist/${ovAssetId}/${activityId}`;
            const fullPath = `${folderPath}/${fileName}`.replace(/\/+/g, '/');
            const { addVariantToPath } = await import('../media/imageUtils');

            await r2Service.deleteFiles([
                fullPath,
                addVariantToPath(fullPath, 'thumb'),
                addVariantToPath(fullPath, 'medium'),
            ]);
        } catch (r2Error) {
            console.warn('Não foi possível excluir do R2, continuando com atualização do Banco:', r2Error);
        }

        // 4. Update DB
        return await visitsService.upsertMaintenanceChecklistItem(ovAssetId, planId, activityId, userId, {
            imgFilesNames: newList
        });
    },

    // -------------------------------------------------------------------------
    // AVAILABILITY
    // -------------------------------------------------------------------------

    async getAssetAvailabilityHistory7Days(unitAssetTagId: string, offsetDays: number = 0): Promise<{ date: string; isAvailable: boolean | null }[]> {
        const endDate = new Date();
        endDate.setDate(endDate.getDate() - offsetDays);
        endDate.setHours(23, 59, 59, 999);

        const startDate = new Date(endDate);
        startDate.setDate(startDate.getDate() - 6); // 7 days total inclusive
        startDate.setHours(0, 0, 0, 0);

        // 1. Obter chaves estrangeiras do ativo
        const { data: tagData, error: tagError } = await supabase
            .from('v_units_assets_tags')
            .select('unit_id, asset_tag_id, asset_tag_sub_id')
            .eq('id', parseInt(unitAssetTagId))
            .single();

        if (tagError || !tagData) {
            console.error('Error fetching asset keys:', tagError);
            return [];
        }

        // 2. Buscar histórico usando as chaves
        let query = supabase
            .from('v_assets_available')
            .select('is_available, reported_at')
            .eq('unit_id', tagData.unit_id)
            .eq('asset_tag_id', tagData.asset_tag_id)
            .gte('reported_at', startDate.toISOString())
            .lte('reported_at', endDate.toISOString());

        if (tagData.asset_tag_sub_id != null) {
            query = query.eq('asset_tag_sub_id', tagData.asset_tag_sub_id);
        } else {
            query = query.is('asset_tag_sub_id', null);
        }

        const { data, error } = await query.order('reported_at', { ascending: false });

        if (error) {
            console.error('Error fetching availability history:', error);
            return [];
        }

        // Process in JS: since data is ordered DESC, the first record for a given day is the latest of that day
        const historyMap = new Map<string, boolean>();

        for (const record of (data || [])) {
            const dateStr = String(record.reported_at).substring(0, 10);
            if (!historyMap.has(dateStr)) {
                historyMap.set(dateStr, record.is_available);
            }
        }

        // Build array of exactly 7 days
        const result = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date(endDate);
            d.setDate(d.getDate() - i);
            const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

            result.push({
                date: dateStr,
                isAvailable: historyMap.has(dateStr) ? historyMap.get(dateStr)! : null
            });
        }

        return result;
    },

    async getAssetAvailabilityForExport(unitId: string, startDate: string, endDate: string, assetTagId?: string, assetTagSubId?: string): Promise<any[]> {
        let query = supabase
            .from('v_assets_available')
            .select('*')
            .eq('unit_id', parseInt(unitId))
            .gte('reported_at', startDate)
            .lte('reported_at', endDate + ' 23:59:59');

        if (assetTagId && assetTagId !== 'all') {
            query = query.eq('asset_tag_id', parseInt(assetTagId));
        }

        if (assetTagSubId && assetTagSubId !== 'all') {
            query = query.eq('asset_tag_sub_id', parseInt(assetTagSubId));
        }

        const { data, error } = await query
            .order('unit_description', { ascending: true })
            .order('tag_description', { ascending: true })
            .order('tag_sub_description', { ascending: true })
            .order('reported_at', { ascending: true });

        if (error) {
            console.error('Error fetching export data:', error);
            return [];
        }

        return data || [];
    },

    // -------------------------------------------------------------------------
    // MANUS INTEGRATION
    // -------------------------------------------------------------------------

    /**
     * Verifica se um contrato usa integração com Manus
     */
    async checkContractUsesManus(contractId: string): Promise<boolean> {
        try {
            const { data, error } = await supabase
                .from('contracts')
                .select('is_use_manus')
                .eq('id', contractId)
                .single();

            if (error) {
                console.error('Error checking contract Manus flag:', error);
                return false;
            }

            return data?.is_use_manus || false;
        } catch (error) {
            console.error('Error checking contract Manus flag:', error);
            return false;
        }
    },

    /**
     * Busca dados de uma visita no sistema Manus
     */
    async getManusVisitData(visitId: string): Promise<any | null> {
        try {
            const { data, error } = await supabase
                .from('manus_visits')
                .select('*')
                .eq('visit_id', visitId)
                .single();

            if (error) {
                console.error('Error fetching Manus visit data:', error);
                return null;
            }

            return data;
        } catch (error) {
            console.error('Error fetching Manus visit data:', error);
            return null;
        }
    },

    /**
     * Envia dados de uma visita para o Manus
     */
    async sendVisitToManus(visitId: string, visitData: any): Promise<boolean> {
        try {
            const { error } = await supabase
                .from('manus_visits')
                .upsert({
                    visit_id: visitId,
                    ...visitData,
                    synced_at: getBrazilTimestamp()
                });

            if (error) {
                console.error('Error sending visit to Manus:', error);
                return false;
            }

            return true;
        } catch (error) {
            console.error('Error sending visit to Manus:', error);
            return false;
        }
    },

    /**
     * Atualiza status de sincronização com Manus
     */
    async updateManusSyncStatus(visitId: string, status: string, message?: string): Promise<boolean> {
        try {
            const { error } = await supabase
                .from('manus_visits')
                .update({
                    sync_status: status,
                    sync_message: message,
                    updated_at: getBrazilTimestamp()
                })
                .eq('visit_id', visitId);

            if (error) {
                console.error('Error updating Manus sync status:', error);
                return false;
            }

            return true;
        } catch (error) {
            console.error('Error updating Manus sync status:', error);
            return false;
        }
    },

    // -------------------------------------------------------------------------
    // CHAT
    // -------------------------------------------------------------------------

    async getVisitChatMessages(visitId: string): Promise<OrderVisitChatMessage[]> {
        const { data, error } = await supabase
            .from('orders_visits_chat')
            .select(`
                *,
                user:users!user_id (
                    name_short,
                    name_full,
                    img_file_path,
                    img_file_name
                )
            `)
            .eq('ov_id', parseInt(visitId))
            .order('created_at', { ascending: true });

        if (error) {
            console.error('Error fetching visit chat messages:', error);
            return [];
        }

        // Fetch read receipts for all messages of this visit
        const messageIds = data.map((item: any) => item.id);
        let readsMap: Record<string, { userId: string; userName: string; userAvatarUrl?: string; readAt: string }[]> = {};

        if (messageIds.length > 0) {
            const { data: readsData } = await supabase
                .from('orders_visits_chat_reads')
                .select(`
                    chat_id,
                    user_id,
                    read_at,
                    user:users!user_id (
                        name_short,
                        name_full,
                        img_file_path,
                        img_file_name
                    )
                `)
                .in('chat_id', messageIds);

            if (readsData) {
                for (const read of readsData as any[]) {
                    const chatId = read.chat_id.toString();
                    if (!readsMap[chatId]) readsMap[chatId] = [];
                    readsMap[chatId].push({
                        userId: read.user_id.toString(),
                        userName: read.user?.name_short || read.user?.name_full || 'Usuário',
                        userAvatarUrl: getPublicImageUrl(read.user?.img_file_path, read.user?.img_file_name, { width: 100, height: 100, resize: 'cover' }),
                        readAt: read.read_at
                    });
                }
            }
        }

        return data.map((item: any) => {
            const userName = item.user?.name_short || item.user?.name_full || 'Usuário';
            const userAvatarUrl = getPublicImageUrl(item.user?.img_file_path, item.user?.img_file_name, { width: 100, height: 100, resize: 'cover' });

            return {
                id: item.id.toString(),
                ovId: item.ov_id.toString(),
                userId: item.user_id.toString(),
                message: item.message,
                isActionItem: item.is_action_item,
                isResolved: item.is_resolved,
                infoRequested: item.info_requested,
                createdAt: item.created_at,
                userName,
                userAvatarUrl,
                readBy: readsMap[item.id.toString()] || []
            };
        });
    },

    async sendVisitChatMessage(messageData: Partial<OrderVisitChatMessage> & { activeUserIds?: string[] }): Promise<OrderVisitChatMessage | null> {
        const { data, error } = await supabase
            .from('orders_visits_chat')
            .insert({
                ov_id: parseInt(messageData.ovId!),
                user_id: parseInt(messageData.userId!),
                message: messageData.message!,
                is_action_item: messageData.isActionItem || false,
                is_resolved: messageData.isResolved || false,
                info_requested: messageData.infoRequested || false,
                created_at: getBrazilTimestamp()
            })
            .select(`
                *,
                user:users!user_id (
                    name_short,
                    name_full,
                    img_file_path,
                    img_file_name
                )
            `)
            .single();

        if (error) {
            console.error('Error sending visit chat message:', error);
            throw error;
        }

        // Trigger notifications to participants
        try {
            await visitsService.sendChatNotifications(
                messageData.ovId!,
                messageData.message!,
                messageData.userId!,
                messageData.isActionItem ? 'action' : (messageData.infoRequested ? 'info' : 'normal'),
                messageData.activeUserIds || []
            );
        } catch (notifErr) {
            console.error('Failed to send chat notifications:', notifErr);
        }

        const userName = data.user?.name_short || data.user?.name_full || 'Usuário';
        const userAvatarUrl = getPublicImageUrl(data.user?.img_file_path, data.user?.img_file_name, { width: 100, height: 100, resize: 'cover' });

        return {
            id: data.id.toString(),
            ovId: data.ov_id.toString(),
            userId: data.user_id.toString(),
            message: data.message,
            isActionItem: data.is_action_item,
            isResolved: data.is_resolved,
            infoRequested: data.info_requested,
            createdAt: data.created_at,
            userName,
            userAvatarUrl
        };
    },

    async toggleResolveChatAction(messageId: string, isResolved: boolean): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_chat')
            .update({ is_resolved: isResolved })
            .eq('id', parseInt(messageId));

        if (error) {
            console.error('Error toggling resolve chat action:', error);
            throw error;
        }
    },

    async getVisitChatParticipants(visitId: string): Promise<OrderVisitChatParticipant[]> {
        const { data, error } = await supabase
            .from('orders_visits_chat_participants')
            .select(`
                *,
                user:users!user_id (
                    name_short,
                    name_full,
                    email,
                    img_file_path,
                    img_file_name
                )
            `)
            .eq('ov_id', parseInt(visitId));

        if (error) {
            console.error('Error fetching chat participants:', error);
            return [];
        }

        return data.map((item: any) => {
            const userName = item.user?.name_short || item.user?.name_full || 'Usuário';
            const userAvatarUrl = getPublicImageUrl(item.user?.img_file_path, item.user?.img_file_name, { width: 100, height: 100, resize: 'cover' });

            return {
                id: item.id.toString(),
                ovId: item.ov_id.toString(),
                userId: item.user_id.toString(),
                createdAt: item.created_at,
                userName,
                userAvatarUrl,
                userEmail: item.user?.email
            };
        });
    },

    async addVisitChatParticipant(visitId: string, userId: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_chat_participants')
            .upsert(
                {
                    ov_id: parseInt(visitId),
                    user_id: parseInt(userId),
                    created_at: getBrazilTimestamp()
                },
                { onConflict: 'ov_id,user_id', ignoreDuplicates: true }
            );

        if (error) {
            console.error('Error adding chat participant:', error);
            throw error;
        }
    },

    async removeVisitChatParticipant(visitId: string, userId: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_chat_participants')
            .delete()
            .eq('ov_id', parseInt(visitId))
            .eq('user_id', parseInt(userId));

        if (error) {
            console.error('Error removing chat participant:', error);
            throw error;
        }
    },

    async sendChatNotifications(
        visitId: string,
        message: string,
        senderId: string,
        type: 'action' | 'info' | 'normal',
        activeUserIds: string[] = []
    ): Promise<void> {
        // 1. Get sender name
        const { data: senderData } = await supabase
            .from('users')
            .select('name_short')
            .eq('id', parseInt(senderId))
            .maybeSingle();

        const senderName = senderData?.name_short || 'Alguém';

        // 2. Get visit details from v_orders_visits (view)
        const { data: visitData } = await supabase
            .from('v_orders_visits')
            .select('ov_mask, o_id, o_provider_company_id, o_unit_id')
            .eq('id', parseInt(visitId))
            .maybeSingle();

        const ovMask = visitData?.ov_mask || '';
        const orderId = visitData?.o_id?.toString();
        const companyId = visitData?.o_provider_company_id?.toString();
        const unitId = visitData?.o_unit_id?.toString();

        // 3. Get extra participants from orders_visits_chat_participants
        const { data: participants, error: partError } = await supabase
            .from('orders_visits_chat_participants')
            .select('user_id')
            .eq('ov_id', parseInt(visitId));

        if (partError || !participants) return;

        const activeUserIdSet = new Set(activeUserIds.map(uid => uid.toString()));

        // 4. Collect user IDs to notify, excluding the sender and users active in this visit chat
        const userIdsToNotify = [...new Set(participants
            .map((p: any) => p.user_id.toString())
            .filter((uid: string) => uid !== senderId.toString() && !activeUserIdSet.has(uid)))];

        if (userIdsToNotify.length === 0) return;

        // 5. Create notifications objects
        let prefix = '';
        if (type === 'action') prefix = '⚠️ [Ação Pendente] ';
        else if (type === 'info') prefix = 'ℹ️ [Pedido de Informação] ';

        const notifications = userIdsToNotify.map((uid: string) => ({
            user_id_to: parseInt(uid),
            user_id_from: parseInt(senderId),
            title: `Nova mensagem na Visita ${ovMask || visitId}`,
            body: `${prefix}${senderName}: ${message}`,
            type: 'visit_chat',
            is_read: false,
            created_at: getBrazilTimestamp(),
            ov_id: parseInt(visitId),
            o_id: orderId ? parseInt(orderId) : null,
            company_id: companyId ? parseInt(companyId) : null,
            table_id: unitId ? parseInt(unitId) : null,
            user_from_name_short: senderName,
            page_target: 'visit'
        }));

        // 6. Insert notifications
        const { error: notifInsertError } = await supabase
            .from('users_notifications')
            .insert(notifications);

        if (notifInsertError) {
            console.error('Error inserting chat notifications:', notifInsertError);
        }
    },

    async markVisitChatMessagesAsRead(messageIds: string[], userId: string): Promise<void> {
        if (!messageIds.length || !userId) return;

        const rows = messageIds.map(chatId => ({
            chat_id: parseInt(chatId),
            user_id: parseInt(userId),
            read_at: getBrazilTimestamp()
        }));

        const { error } = await supabase
            .from('orders_visits_chat_reads')
            .upsert(rows, { onConflict: 'chat_id,user_id', ignoreDuplicates: true });

        if (error) {
            console.error('Error marking chat messages as read:', error);
        }
    },

    /**
     * Ids elegíveis ao arquivamento em lote: visita Aprovada (processamento 5), não arquivada, do
     * contrato (se informado) e com todos os ativos aprovados (processing_id 5). A contagem dos ativos
     * vem de orders_visits_assets: a view v_orders_visits não expõe os totais aprovado/arquivado.
     */
    async getBatchFilingEligibleIds(visitIds: string[], contractId?: string): Promise<string[]> {
        const ids = visitIds.map(Number);
        if (ids.length === 0) return [];

        let query = supabase.from('v_orders_visits').select('id, ov_processing_id, ov_is_filed').in('id', ids);
        if (contractId) query = query.eq('o_contract_id', Number(contractId));
        const { data: rows, error } = await query;
        if (error) throw error;

        const candidates = (rows || []).filter((r: any) => Number(r.ov_processing_id) === 5 && !r.ov_is_filed).map((r: any) => Number(r.id));
        if (candidates.length === 0) return [];

        const { data: assets, error: assetsError } = await supabase
            .from('orders_visits_assets')
            .select('ov_id, processing_id')
            .in('ov_id', candidates);
        if (assetsError) throw assetsError;

        const totals = new Map<number, { total: number; approved: number }>();
        (assets || []).forEach((a: any) => {
            const t = totals.get(Number(a.ov_id)) || { total: 0, approved: 0 };
            t.total += 1;
            if (Number(a.processing_id) === 5) t.approved += 1;
            totals.set(Number(a.ov_id), t);
        });

        return candidates
            .filter(id => isVisitEligibleForBatchFiling({
                ovProcessingId: 5,
                isFiled: false,
                ovAssetsAmount: totals.get(id)?.total || 0,
                ovAssetsApprovedAmount: totals.get(id)?.approved || 0,
            }))
            .map(String);
    },

    /**
     * Arquiva em lote visitas aprovadas de UM contrato, gravando data e documento de pagamento.
     * Reaplica a elegibilidade (getBatchFilingEligibleIds) e faz um único update guardado por
     * `ov_is_filed` não verdadeiro e `ov_processing_id = 5` (um estorno no meio do caminho não arquiva).
     * Exige conexão (não passa pela camada offline).
     */
    async fileOrderVisitsBatch(params: {
        visitIds: string[];
        contractId: string;
        userId: string;
        paymentAt: string;
        paymentDoc?: string;
    }): Promise<{ filedIds: string[]; ignoredCount: number }> {
        if (params.visitIds.length === 0) return { filedIds: [], ignoredCount: 0 };

        const eligibleIds = (await visitsService.getBatchFilingEligibleIds(params.visitIds, params.contractId)).map(Number);
        if (eligibleIds.length === 0) return { filedIds: [], ignoredCount: params.visitIds.length };

        const { data: updated, error } = await supabase
            .from('orders_visits')
            .update({
                ov_is_filed: true,
                ov_approved_filed_user_id: params.userId,
                ov_approved_filed_at: getBrazilTimestamp(),
                ov_payment_at: params.paymentAt,
                ov_payment_doc: normalizePaymentDoc(params.paymentDoc),
            })
            .in('id', eligibleIds)
            .eq('ov_processing_id', 5)
            .not('ov_is_filed', 'is', true)
            .select('id');
        if (error) throw error;

        const filedIds = (updated || []).map((r: any) => String(r.id));
        return { filedIds, ignoredCount: params.visitIds.length - filedIds.length };
    },

    async deleteOrderVisitSignature(visitId: string, type: 'leader' | 'requester'): Promise<void> {
        try {
            const updateData: any = {};
            if (type === 'leader') {
                updateData.ov_signature_leader_path = null;
                updateData.ov_signature_leader_name = null;
                updateData.ov_signature_leader_at = null;
            } else {
                updateData.ov_signature_requester_path = null;
                updateData.ov_signature_requester_name = null;
                updateData.ov_signature_requester_at = null;
            }

            const { error } = await supabase
                .from('orders_visits')
                .update(updateData)
                .eq('id', visitId);

            if (error) throw error;
        } catch (error) {
            console.error('[visitsService] Error deleting signature:', error);
            throw error;
        }
    },

    // -------------------------------------------------------------------------
    // FINANCIAL APPROVAL
    // -------------------------------------------------------------------------

    /**
     * Envia custos para aprovação financeira (pending → waiting)
     */
    async submitVisitCosts(visitId: string, userId: string): Promise<boolean> {
        try {
            const now = getBrazilTimestamp();
            
            const { error } = await supabase
                .from('orders_visits')
                .update({
                    ov_costs_status: 'waiting',
                    ov_costs_waiting_at: now,
                    ov_costs_waiting_user_id: userId,
                    updated_at: now,
                    updated_user_id: userId
                })
                .eq('id', visitId)
                .eq('ov_processing_id', 5); // Só permite quando visita está aprovada

            if (error) throw error;
            return true;
        } catch (error) {
            console.error('[visitsService] Error submitting visit costs:', error);
            throw error;
        }
    },

    /**
     * Aprova custos financeiros (waiting → approved).
     * O snapshot grava os valores aprovados no momento da decisão: quando a
     * visita é aprovada antes do rateio mensal (transporte ainda pendente),
     * o total atual pode subir depois — o delta pós-aprovação é calculado
     * comparando ov_total_value com ov_costs_approved_total.
     */
    async approveVisitFinancial(visitId: string, userId: string, snapshot?: {
        total: number;
        services: number;
        materials: number;
        vehicles: number;
        vehiclePending?: boolean;
        vehicleEstimated?: number;
    }): Promise<boolean> {
        try {
            const now = getBrazilTimestamp();
            const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

            const { error } = await supabase
                .from('orders_visits')
                .update({
                    ov_costs_status: 'approved',
                    ov_costs_approved_at: now,
                    ov_costs_approved_user_id: userId,
                    ov_costs_approved_total: snapshot ? round2(snapshot.total) : null,
                    ov_costs_approved_services: snapshot ? round2(snapshot.services) : null,
                    ov_costs_approved_materials: snapshot ? round2(snapshot.materials) : null,
                    ov_costs_approved_vehicles: snapshot ? round2(snapshot.vehicles) : null,
                    ov_costs_vehicle_pending: snapshot ? !!snapshot.vehiclePending : false,
                    ov_costs_vehicle_estimated: snapshot?.vehicleEstimated != null
                        ? round2(snapshot.vehicleEstimated)
                        : null,
                    updated_at: now,
                    updated_user_id: userId
                })
                .eq('id', visitId)
                .eq('ov_costs_status', 'waiting'); // Só permite quando custos foram enviados

            if (error) throw error;
            return true;
        } catch (error) {
            console.error('[visitsService] Error approving visit financial:', error);
            throw error;
        }
    },

    /**
     * Rejeita custos financeiros (waiting → rejected)
     */
    async rejectVisitFinancial(visitId: string, userId: string, reason: string): Promise<boolean> {
        try {
            const now = getBrazilTimestamp();
            
            const { error } = await supabase
                .from('orders_visits')
                .update({
                    ov_costs_status: 'rejected',
                    ov_costs_rejected_at: now,
                    ov_costs_rejected_user_id: userId,
                    ov_costs_rejection_reason: reason,
                    updated_at: now,
                    updated_user_id: userId
                })
                .eq('id', visitId)
                .eq('ov_costs_status', 'waiting'); // Só permite quando custos foram enviados

            if (error) throw error;
            return true;
        } catch (error) {
            console.error('[visitsService] Error rejecting visit financial:', error);
            throw error;
        }
    },

    /**
     * Reseta status financeiro para pendente (rejected → waiting para correção)
     * Limpa também o snapshot da aprovação anterior (valores e flags de transporte).
     */
    async resetVisitCostsStatus(visitId: string, userId: string): Promise<boolean> {
        try {
            const now = getBrazilTimestamp();

            const { error } = await supabase
                .from('orders_visits')
                .update({
                    ov_costs_status: 'waiting',
                    ov_costs_waiting_at: now,
                    ov_costs_waiting_user_id: userId,
                    ov_costs_rejected_at: null,
                    ov_costs_rejected_user_id: null,
                    ov_costs_rejection_reason: null,
                    ov_costs_approved_total: null,
                    ov_costs_approved_services: null,
                    ov_costs_approved_materials: null,
                    ov_costs_approved_vehicles: null,
                    ov_costs_vehicle_pending: false,
                    ov_costs_vehicle_estimated: null,
                    updated_at: now,
                    updated_user_id: userId
                })
                .eq('id', visitId)
                .eq('ov_costs_status', 'rejected'); // Só permite quando custos foram rejeitados

            if (error) throw error;
            return true;
        } catch (error) {
            console.error('[visitsService] Error resetting visit costs status:', error);
            throw error;
        }
    },

    /**
     * Estorna a aprovação financeira (approved → rejected com motivo).
     * As regras (quem pode, visita arquivada) ficam na função
     * fc_visit_costs_revert; a mensagem de recusa dela chega intacta à tela.
     */
    async revertVisitFinancialApproval(visitId: string, reason: string): Promise<void> {
        const { error } = await supabase.rpc('fc_visit_costs_revert', {
            p_ov_id: Number(visitId),
            p_reason: reason,
        });
        if (error) throw new Error(error.message);
    },

    /** Último estorno da aprovação financeira; null se a visita nunca foi estornada. */
    async getVisitCostsRevert(visitId: string): Promise<VisitCostsRevert | null> {
        const { data, error } = await supabase
            .from('orders_visits')
            .select('ov_costs_reverted_at, ov_costs_reverted_user_id, ov_costs_reverted_reason')
            .eq('id', Number(visitId))
            .maybeSingle();
        if (error) throw error;
        if (!data?.ov_costs_reverted_at) return null;
        return {
            revertedAt: data.ov_costs_reverted_at,
            revertedUserId: data.ov_costs_reverted_user_id?.toString() ?? null,
            reason: data.ov_costs_reverted_reason ?? null,
        };
    },

    /**
     * Busca status financeiro de uma visita
     */
    async getVisitFinancialStatus(visitId: string): Promise<{
        ov_costs_status: string | null;
        ov_costs_waiting_at: string | null;
        ov_costs_approved_at: string | null;
        ov_costs_rejected_at: string | null;
        ov_costs_rejection_reason: string | null;
    } | null> {
        try {
            const { data, error } = await supabase
                .from('orders_visits')
                .select('ov_costs_status, ov_costs_waiting_at, ov_costs_approved_at, ov_costs_rejected_at, ov_costs_rejection_reason')
                .eq('id', visitId)
                .single();

            if (error) throw error;
            return data;
        } catch (error) {
            console.error('[visitsService] Error getting visit financial status:', error);
            return null;
        }
    },

    /**
     * Verifica se a visita tem transporte (linhas de Km) cujo rateio de
     * aluguel/despesas ainda NÃO foi injetado na visita (período da
     * competência ainda sem alocação). Usa a mesma âncora de competência
     * do RPC de rateio: o mês da visita (vehicleCompetence).
     * Estimativa = soma de rental+variable previstos (fc_vehicle_rental_detail).
     */
    async getVisitVehiclePending(visitId: string): Promise<{ pending: boolean; estimated: number }> {
        const result = { pending: false, estimated: 0 };
        try {
            const { data: visit, error: visitError } = await supabase
                .from('orders_visits')
                .select('id, ov_started_at, ov_created_at')
                .eq('id', visitId)
                .single();
            if (visitError || !visit) return result;

            const { data: lines, error: linesError } = await supabase
                .from('orders_visits_vehicles')
                .select('vehicle_id, amount, cost_type, created_at')
                .eq('ov_id', visitId)
                .eq('is_deleted', false)
                .in('cost_type', ['odometer', 'rate'])
                .gt('amount', 0);
            if (linesError || !lines?.length) return result;

            // Agrupa Km por veículo+competência (âncora do rateio)
            const byKey = new Map<string, { vehicleId: string; month: string }>();
            for (const line of lines as any[]) {
                // 'rate' = Km já apropriado: nada pendente
                if (line.cost_type === 'rate') continue;
                const month = vehicleCompetence(visit, line.created_at);
                if (!month) continue;
                const vehicleId = String(line.vehicle_id);
                byKey.set(`${vehicleId}:${month}`, { vehicleId, month });
            }

            const periodsCache = new Map<string, Map<string, string>>();
            const detailsCache = new Map<string, Awaited<ReturnType<typeof vehicleRentalService.getDetail>>>();
            let estimated = 0;
            let pending = false;

            for (const { vehicleId, month } of byKey.values()) {
                let periodStatusByVehicle = periodsCache.get(month);
                if (!periodStatusByVehicle) {
                    const periods = await vehicleRentalService.getPeriods(month);
                    periodStatusByVehicle = new Map(
                        periods.map(p => [p.vehicleId, p.status])
                    );
                    periodsCache.set(month, periodStatusByVehicle);
                }
                const status = periodStatusByVehicle.get(vehicleId);

                // Só existe lacuna quando a competência ainda não foi ALOCADA:
                // depois de alocar, fc_vehicle_rental_allocate injeta as linhas
                // rental/variable na visita preservando ov_costs_status (decisão #4).
                if (status === 'ALLOCATED' || status === 'CLOSED') continue;

                pending = true;
                const detailKey = `${vehicleId}:${month}`;
                let detail = detailsCache.get(detailKey);
                if (!detail) {
                    detail = await vehicleRentalService.getDetail(vehicleId, month);
                    detailsCache.set(detailKey, detail);
                }
                for (const row of detail) {
                    if (row.ovId === visitId) {
                        estimated += (row.rentalValue || 0) + (row.variableValue || 0);
                    }
                }
            }

            result.pending = pending;
            result.estimated = Math.round(estimated * 100) / 100;
            return result;
        } catch (error) {
            console.error('[visitsService] Error checking visit vehicle pending:', error);
            return result;
        }
    },

    /**
     * Exclusão completa (soft delete) de uma visita técnica.
     * Marca is_deleted=true na visita e em todas as tabelas filhas
     * (assets, services, vehicles, activities, materials, teams, chat,
     * participants, reads, evaluations). Guards: visita encerrada, não
     * arquivada/aprovada e sem ativos avaliados. Não toca em orders/users.
     * Depois de marcar o banco, apaga do R2 os arquivos da visita: fotos
     * antes/depois dos ativos, fotos de checklist e assinaturas (originais +
     * variantes thumb/medium). A limpeza roda em segundo plano (são vários
     * pedidos por foto; a tela não espera). Falha ao apagar arquivo NÃO desfaz a
     * exclusão: a visita já está excluída e o arquivo órfão não aparece em nenhuma
     * tela; `filesCleanup` informa quantos arquivos ficaram para a tela avisar.
     * Plano: docs/plano-exclusao-visita-is-deleted.md
     */
    async deleteOrderVisit(visitId: string | number, currentUser: User): Promise<{ filesCleanup: Promise<number> }> {
        const ovId = Number(visitId);

        const { data: visit, error: visitError } = await supabase
            .from('orders_visits')
            .select('id, o_id, ov_status_id, ov_ended_at, is_deleted, ov_is_filed, ov_approved_at, ov_approved_filed_at, ov_costs_status')
            .eq('id', ovId)
            .maybeSingle();

        if (visitError) throw visitError;
        if (!visit) throw new Error('Visita não encontrada.');

        if (currentUser?.isAdminSuper !== true) {
            throw new Error('Apenas o Admin Super pode excluir visitas.');
        }
        if (visit.is_deleted) throw new Error('Visita já foi excluída.');
        if (Number(visit.ov_status_id) === 1 || !visit.ov_ended_at) {
            throw new Error('Visita em andamento. Encerre-a antes de excluir.');
        }
        if (visit.ov_is_filed) throw new Error('Visita arquivada não pode ser excluída.');
        if (visit.ov_approved_at || visit.ov_approved_filed_at) {
            throw new Error('Visita aprovada não pode ser excluída.');
        }
        if (visit.ov_costs_status === 'approved') {
            throw new Error('Financeiro aprovado. Não é possível excluir a visita.');
        }

        const { count: evaluatedAssets, error: evaluatedAssetsError } = await supabase
            .from('orders_visits_assets')
            .select('id', { count: 'exact', head: true })
            .eq('ov_id', ovId)
            .eq('is_deleted', false)
            .or('reported_at.not.is.null,revised_at.not.is.null,disapproved_at.not.is.null,approved_at.not.is.null,is_filed.eq.true');

        if (evaluatedAssetsError) throw evaluatedAssetsError;
        if ((evaluatedAssets ?? 0) > 0) {
            throw new Error('A visita possui ativos avaliados e não pode ser excluída.');
        }

        const [assetIdsRes, chatIdsRes] = await Promise.all([
            supabase.from('orders_visits_assets').select('id').eq('ov_id', ovId),
            supabase.from('orders_visits_chat').select('id').eq('ov_id', ovId)
        ]);
        if (assetIdsRes.error) throw assetIdsRes.error;
        if (chatIdsRes.error) throw chatIdsRes.error;

        const assetIds = (assetIdsRes.data || []).map(a => a.id);
        const chatIds = (chatIdsRes.data || []).map(c => c.id);

        const deletedAt = getBrazilTimestamp();
        const deletedUserId = Number(currentUser.id);
        const softDelete = { is_deleted: true, deleted_at: deletedAt, deleted_user_id: deletedUserId };

        const updates: Promise<any>[] = [
            supabase.from('orders_visits').update({
                is_deleted: true,
                deleted_at: deletedAt,
                ov_deleted_user_id: deletedUserId,
                ov_updated_at: deletedAt,
                ov_updated_user_id: deletedUserId
            }).eq('id', ovId).eq('is_deleted', false),
            supabase.from('orders_visits_assets').update(softDelete).eq('ov_id', ovId).eq('is_deleted', false),
            supabase.from('orders_visits_services').update(softDelete).eq('ov_id', ovId).eq('is_deleted', false),
            supabase.from('orders_visits_vehicles').update(softDelete).eq('ov_id', ovId).eq('is_deleted', false),
            supabase.from('orders_visits_teams').update(softDelete).eq('ov_id', ovId).eq('is_deleted', false),
            supabase.from('orders_visits_chat').update(softDelete).eq('ov_id', ovId).eq('is_deleted', false),
            supabase.from('orders_visits_chat_participants').update(softDelete).eq('ov_id', ovId).eq('is_deleted', false),
            supabase.from('orders_visits_evaluations').update(softDelete).eq('ov_id', ovId).eq('is_deleted', false)
        ];

        if (assetIds.length > 0) {
            updates.push(
                supabase.from('orders_visits_assets_activities').update(softDelete).in('ova_id', assetIds).eq('is_deleted', false),
                supabase.from('orders_visits_assets_materials').update(softDelete).in('ova_id', assetIds).eq('is_deleted', false)
            );
        }
        if (chatIds.length > 0) {
            updates.push(
                supabase.from('orders_visits_chat_reads').update(softDelete).in('chat_id', chatIds).eq('is_deleted', false)
            );
        }

        const results = await Promise.all(updates);
        for (const result of results) {
            if (result.error) {
                console.error('[visitsService] Error soft-deleting visit:', result.error);
                throw result.error;
            }
        }

        // A OS não pode manter a situação dada pela visita apagada.
        let orderError: unknown = null;
        try {
            await visitsService.syncOrderAfterVisitDeleted(visit.o_id, deletedUserId);
        } catch (e) {
            orderError = e;
            console.error('[visitsService] Visita excluída, mas a situação da OS não foi atualizada:', e);
        }

        // Banco marcado: agora libera o armazenamento (melhor esforço), sem segurar a tela.
        const filesCleanup = visitsService.deleteVisitFiles(ovId, assetIds);
        if (orderError) {
            throw new Error('Visita excluída, mas não foi possível atualizar a situação da OS. Ajuste a OS manualmente.');
        }
        return { filesCleanup };
    },

    /**
     * Apaga do R2 os arquivos de uma visita excluída. Nunca rejeita: devolve
     * quantos arquivos NÃO foram apagados.
     */
    async deleteVisitFiles(ovId: number, assetIds: Array<number | string>): Promise<number> {
        try {
            const paths = await visitsService.collectVisitFilePaths(ovId, assetIds);
            // Vai para a lixeira do R2 (trash/), em lotes de 30 (limite do worker).
            const batches: string[][] = [];
            for (let i = 0; i < paths.length; i += 30) batches.push(paths.slice(i, i + 30));
            const outcomes = await Promise.allSettled(batches.map(batch => r2Service.trashFiles(batch)));
            const failed = outcomes.reduce((acc, o, i) => acc + (o.status === 'rejected' ? batches[i].length : 0), 0);
            if (failed > 0) console.warn(`[visitsService] Visita excluída, mas ${failed} arquivo(s) não foram para a lixeira do R2.`);
            return failed;
        } catch (e) {
            // Não deu nem para listar os arquivos: o total é desconhecido (conta como 1 falha).
            console.warn('[visitsService] Visita excluída, mas não foi possível listar/apagar os arquivos do R2:', e);
            return 1;
        }
    },

    /**
     * Depois de excluir uma visita: a OS assume a situação da visita encerrada mais
     * recente que sobrou; sem nenhuma, volta a Autorizada com a data/hora da
     * autorização (último log de situação 3). Equipe e líder não são alterados.
     */
    async syncOrderAfterVisitDeleted(orderId: number | string | null | undefined, userId: number): Promise<void> {
        if (!orderId) return;
        const { data: order, error: orderErr } = await supabase
            .from('orders')
            .select('id, status_id, parent_id')
            .eq('id', orderId)
            .maybeSingle();
        if (orderErr) throw orderErr;
        if (!order) return;

        const { data: rows, error: visitsErr } = await supabase
            .from('orders_visits')
            .select('id, ov_status_id, ov_o_status_id, ov_o_progress, ov_ended_at')
            .eq('o_id', orderId)
            .eq('is_deleted', false);
        if (visitsErr) throw visitsErr;

        const plan = planOrderAfterVisitDeletion(
            Number(order.status_id),
            (rows || []).map(r => ({
                id: r.id,
                ovStatusId: r.ov_status_id != null ? Number(r.ov_status_id) : null,
                ovOStatusId: r.ov_o_status_id != null ? Number(r.ov_o_status_id) : null,
                ovOProgress: r.ov_o_progress != null ? Number(r.ov_o_progress) : null,
                ovEndedAt: r.ov_ended_at ?? null,
            })),
        );
        if (!plan) return;

        let statusAt = plan.statusAt;
        if (!statusAt) {
            const { data: log, error: logErr } = await supabase
                .from('orders_statuses_logs')
                .select('order_status_at')
                .eq('order_id', orderId)
                .eq('order_status_id', ORDER_STATUS_AUTHORIZED)
                .order('order_status_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (logErr) throw logErr;
            statusAt = log?.order_status_at ?? null;
            if (!statusAt) {
                console.warn('[visitsService] OS sem log de autorização; usando a data/hora atual.');
                statusAt = getBrazilTimestamp();
            }
        }

        const update: Record<string, unknown> = {
            status_id: plan.statusId,
            status_at: statusAt,
            progress: plan.progress,
            updated_user_id: userId,
        };
        if (plan.clearCause) update.cause_reason_id = null;

        const { error: updErr } = await supabase
            .from('orders')
            .update(update)
            .eq('id', orderId)
            .eq('status_id', order.status_id);
        if (updErr) throw updErr;

        if (order.parent_id) {
            await ordersService.updateServiceRequestStatus(order.parent_id.toString());
        }
    },

    /**
     * Caminhos no R2 de todos os arquivos de uma visita (originais e variantes
     * thumb/medium das fotos; assinaturas não têm variantes). Só o que a visita
     * gravou: nomes têm data e sufixo aleatório, então não são de outro registro.
     */
    async collectVisitFilePaths(ovId: number, assetIds: Array<number | string>): Promise<string[]> {
        const { addVariantToPath } = await import('../media/imageUtils');
        const paths = new Set<string>();

        // Lista de nomes pode vir como array, JSON em texto ou array com JSON dentro.
        const toNames = (value: unknown): string[] => {
            const out: string[] = [];
            const walk = (v: unknown) => {
                if (Array.isArray(v)) return v.forEach(walk);
                if (typeof v !== 'string' || !v.trim()) return;
                const t = v.trim();
                if (t.startsWith('[')) {
                    try { return walk(JSON.parse(t)); } catch { /* nome comum */ }
                }
                out.push(t);
            };
            walk(value);
            return out;
        };
        // Fotos que são capa de ativo ("usar como capa" aponta para o arquivo do relatório).
        const covers = new Set<string>();
        const addPhotos = (folder: unknown, names: unknown) => {
            const dir = typeof folder === 'string' ? folder.replace(/\/+$/, '') : '';
            if (!dir) return;
            for (const name of toNames(names)) {
                if (covers.has(`${dir}/${name}`)) continue;
                const full = `${dir}/${name}`.replace(/\/+/g, '/');
                paths.add(full);
                paths.add(addVariantToPath(full, 'thumb'));
                paths.add(addVariantToPath(full, 'medium'));
            }
        };

        const [visitRes, assetsRes, checklistRes] = await Promise.all([
            supabase
                .from('orders_visits')
                .select('ov_signature_leader_path, ov_signature_leader_name, ov_signature_requester_path, ov_signature_requester_name')
                .eq('id', ovId)
                .maybeSingle(),
            supabase
                .from('orders_visits_assets')
                .select('before_img_file_path, before_img_files_names, after_img_file_path, after_img_files_names')
                .eq('ov_id', ovId),
            assetIds.length > 0
                ? supabase
                    .from('orders_visits_assets_activities')
                    .select('img_file_path, img_files_names')
                    .in('ova_id', assetIds)
                : Promise.resolve({ data: [] as any[], error: null }),
        ]);
        if (visitRes.error) throw visitRes.error;
        if (assetsRes.error) throw assetsRes.error;
        if (checklistRes.error) throw checklistRes.error;

        const visit: any = visitRes.data || {};
        for (const kind of ['leader', 'requester'] as const) {
            const folder = visit[`ov_signature_${kind}_path`];
            const name = visit[`ov_signature_${kind}_name`];
            if (folder && name) paths.add(`${String(folder).replace(/\/+$/, '')}/${name}`.replace(/\/+/g, '/'));
        }
        const reportFolders = Array.from(new Set((assetsRes.data || [])
            .flatMap((a: any) => [a.before_img_file_path, a.after_img_file_path])
            .filter((f: unknown): f is string => typeof f === 'string' && f.trim() !== '')
            .map(f => f.replace(/\/+$/, ''))));
        if (reportFolders.length > 0) {
            // Erro aqui interrompe a limpeza inteira: melhor sobrar arquivo do que apagar a capa.
            const { data: coverRows, error: coverErr } = await supabase
                .from('assets')
                .select('img_file_path, img_file_name')
                .in('img_file_path', reportFolders);
            if (coverErr) throw coverErr;
            for (const c of (coverRows as any[]) || []) {
                if (c.img_file_path && c.img_file_name) covers.add(`${String(c.img_file_path).replace(/\/+$/, '')}/${c.img_file_name}`);
            }
        }
        for (const a of assetsRes.data || []) {
            addPhotos(a.before_img_file_path, a.before_img_files_names);
            addPhotos(a.after_img_file_path, a.after_img_files_names);
        }
        for (const c of (checklistRes.data as any[]) || []) addPhotos(c.img_file_path, c.img_files_names);

        return Array.from(paths);
    },

};
