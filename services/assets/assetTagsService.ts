import { supabase } from '../core/supabase';
import { r2Service } from '../media/r2Service';
import { AssetTag, AssetTagSub, AssetTagSubLocation, Company, UnitStructureNode } from '../../types';
import { getBrazilTimestamp } from '../../utils/dateUtils';
import { getPublicImageUrl } from '../media/imageUtils';
import { formatDateTime, formatRelativeTime } from '../../utils/formatters';
import { companiesService } from '../companies/companiesService';
import { collectUnitStructureDescendants } from '../../utils/unitStructureGraph';

export const assetTagsService = {
    // ── Asset Tags ───────────────────────────────────────────────
    async getAssetTags(status: 'all' | 'active' | 'inactive' = 'all', search?: string): Promise<AssetTag[]> {
        let query = supabase.from('v_assets_tags').select('*');

        if (status === 'active') query = query.eq('is_available', true);
        if (status === 'inactive') query = query.eq('is_available', false);
        if (search) query = query.ilike('description', `%${search}%`);

        const { data, error } = await query.order('description');
        if (error) throw error;

        return data.map(item => ({
            id: String(item.id ?? ''),
            code: item.code || '',
            description: item.description || '',
            isAvailable: !!item.is_available,
            unit_id: 0,
            asset_tag_id: item.id || 0
        })) as AssetTag[];
    },

    async createAssetTag(tag: Omit<AssetTag, 'id'>): Promise<AssetTag> {
        const { data, error } = await supabase
            .from('cfg_assets_tags')
            .insert({
                code: tag.code,
                description: tag.description,
                is_available: tag.isAvailable
            })
            .select()
            .single();

        if (error) throw error;
        return {
            ...tag,
            id: String(data.id ?? '')
        };
    },

    async updateAssetTag(id: string, tag: Partial<AssetTag>): Promise<AssetTag> {
        const dbData: any = {};
        if (tag.code !== undefined) dbData.code = tag.code;
        if (tag.description !== undefined) dbData.description = tag.description;
        if (tag.isAvailable !== undefined) dbData.is_available = tag.isAvailable;

        const { data, error } = await supabase
            .from('cfg_assets_tags')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return {
            ...tag,
            id: String(data.id ?? '')
        } as AssetTag;
    },

    async deleteAssetTag(id: string): Promise<void> {
        const { error } = await supabase
            .from('cfg_assets_tags')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    // ── Asset Tag Subs ───────────────────────────────────────────
    async getAssetTagSubs(parentId?: string, status: 'all' | 'active' | 'inactive' = 'all', search?: string): Promise<AssetTagSub[]> {
        let query = supabase.from('cfg_assets_tags_subs').select('*');

        query = query.eq('is_deleted', false);
        if (parentId) query = query.eq('parent_id', parentId);
        if (status === 'active') query = query.eq('is_available', 'true');
        if (status === 'inactive') query = query.eq('is_available', 'false');
        if (search) query = query.ilike('description', `%${search}%`);

        const { data, error } = await query.order('description');
        if (error) throw error;

        return data.map(item => ({
            id: String(item.id ?? ''),
            parentId: String(item.parent_id ?? ''),
            code: item.code || '',
            description: item.description || '',
            isAvailable: !!item.is_available
        }));
    },

    async createAssetTagSub(tagSub: Omit<AssetTagSub, 'id'>): Promise<AssetTagSub> {
        const { data, error } = await supabase
            .from('cfg_assets_tags_subs')
            .insert({
                parent_id: tagSub.parentId,
                code: tagSub.code,
                description: tagSub.description,
                is_available: tagSub.isAvailable
            })
            .select()
            .single();

        if (error) throw error;
        return {
            ...tagSub,
            id: String(data.id ?? '')
        };
    },

    async updateAssetTagSub(id: string, tagSub: Partial<AssetTagSub>): Promise<AssetTagSub> {
        const dbData: any = {};
        if (tagSub.code !== undefined) dbData.code = tagSub.code;
        if (tagSub.description !== undefined) dbData.description = tagSub.description;
        if (tagSub.isAvailable !== undefined) dbData.is_available = tagSub.isAvailable;
        if (tagSub.parentId !== undefined) dbData.parent_id = tagSub.parentId;

        const { data, error } = await supabase
            .from('cfg_assets_tags_subs')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return {
            ...tagSub,
            id: String(data.id ?? '')
        } as AssetTagSub;
    },

    async deleteAssetTagSub(id: string): Promise<void> {
        const { error } = await supabase
            .from('cfg_assets_tags_subs')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    // ── Asset Tag Sub Locations (Localizações) ───────────────────
    async getAssetTagSubLocations(status: 'all' | 'active' | 'inactive' = 'all', search?: string): Promise<AssetTagSubLocation[]> {
        let query = supabase.from('cfg_assets_tags_subs_locations').select('*').eq('is_deleted', false);
        if (status === 'active') query = query.eq('is_available', true);
        if (status === 'inactive') query = query.eq('is_available', false);
        // Vírgula e parênteses são separadores do filtro `or` do PostgREST.
        const term = search?.replace(/[,()]/g, ' ').trim();
        if (term) query = query.or(`code.ilike.%${term}%,description.ilike.%${term}%`);

        const { data, error } = await query.order('code');
        if (error) throw error;

        return (data || []).map(item => ({
            id: String(item.id),
            code: item.code || '',
            description: item.description || '',
            isAvailable: !!item.is_available
        }));
    },

    async createAssetTagSubLocation(item: Omit<AssetTagSubLocation, 'id'>): Promise<AssetTagSubLocation> {
        const { data, error } = await supabase
            .from('cfg_assets_tags_subs_locations')
            .insert({ code: item.code, description: item.description, is_available: item.isAvailable })
            .select()
            .single();

        if (error) throw error;
        return { ...item, id: String(data.id) };
    },

    async updateAssetTagSubLocation(id: string, item: Partial<AssetTagSubLocation>): Promise<AssetTagSubLocation> {
        const dbData: { code?: string; description?: string; is_available?: boolean } = {};
        if (item.code !== undefined) dbData.code = item.code;
        if (item.description !== undefined) dbData.description = item.description;
        if (item.isAvailable !== undefined) dbData.is_available = item.isAvailable;

        const { data, error } = await supabase
            .from('cfg_assets_tags_subs_locations')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return { ...item, id: String(data.id) } as AssetTagSubLocation;
    },

    // ── Unit Asset Tags ──────────────────────────────────────────
    async getUnitsAssetsByUnit(unitId: string): Promise<AssetTag[]> {
        if (!unitId || unitId === 'null') {
            return [];
        }

        const { data, error } = await supabase
            .from('cfg_units_assets_tags')
            .select('id, asset_tag_tag_sub_description, is_active, asset_tag_id, asset_tag_sub_id, unit_id')
            .eq('unit_id', unitId)
            .eq('is_active', 'true')
            .eq('is_deleted', 'false')
            .order('asset_tag_tag_sub_description');

        if (error) {
            console.error('Error fetching units assets by unit:', error);
            throw error;
        }

        return data.map(item => ({
            id: String(item.id ?? ''),
            code: '',
            description: item.asset_tag_tag_sub_description || '',
            isAvailable: !!item.is_active,
            unit_id: item.unit_id || 0,
            asset_tag_id: item.asset_tag_id || 0,
            asset_tag_sub_id: item.asset_tag_sub_id
        })) as AssetTag[];
    },

    async getUniqueSectorsByUnit(unitId: string): Promise<AssetTag[]> {
        if (!unitId) return [];

        const { data: relations, error } = await supabase
            .from('cfg_units_assets_tags')
            .select('asset_tag_id')
            .eq('unit_id', unitId)
            .eq('is_active', 'true')
            .eq('is_deleted', 'false');

        if (error) {
            console.error('Error fetching unit sectors:', error);
            return [];
        }

        const uniqueTagIds = [...new Set(relations.map((r: any) => r.asset_tag_id).filter(Boolean))];

        if (uniqueTagIds.length === 0) return [];

        const { data: tags, error: tagsError } = await supabase
            .from('cfg_assets_tags')
            .select('*')
            .in('id', uniqueTagIds)
            .order('description');

        if (tagsError) {
            console.error('Error fetching asset tags for sectors:', error);
            return [];
        }

        return (tags || []).map(item => ({
            id: String(item.id ?? ''),
            code: item.code || '',
            description: item.description || '',
            isAvailable: !!item.is_available,
            unit_id: 0,
            asset_tag_id: item.id || 0
        })) as AssetTag[];
    },

    async getUnitAssetTagsItems(unitId: string, assetTagId: string): Promise<any[]> {
        const [tagsData, companies, reasonsData] = await Promise.all([
            supabase
                .from('cfg_units_assets_tags')
                .select('*')
                .eq('unit_id', unitId)
                .eq('asset_tag_id', assetTagId)
                .eq('is_deleted', 'false')
                .order('asset_tag_tag_sub_description', { ascending: true }),
            companiesService.getCompanies(),
            this.getAssetsUnavailableReasons()
        ]);

        const { data, error } = tagsData;

        if (error) {
            console.error('Error fetching unit asset tags items', error);
            throw error;
        }

        const companyMap = new Map<string, Company>(companies.map(c => [String(c.id), c]));
        const reasonsMap = new Map<string, string>(reasonsData.map(r => [String(r.id), r.description]));

        const userIdsToFetch = [...new Set(data.map((i: any) => i.last_reported_user_id).filter((id: any) => id))];
        let usersMap = new Map();
        if (userIdsToFetch.length > 0) {
            const { data: usersData } = await supabase
                .from('users')
                .select('id, name_short')
                .in('id', userIdsToFetch);
            
            if (usersData) {
                usersMap = new Map(usersData.map((u: any) => [u.id, u]));
            }
        }

        const items = data.map((item: any) => {
            let details = '';
            if (item.flow_rate_is_visible && item.last_flow_rate !== null) {
                details += `${item.last_flow_rate}${item.flow_rate_unit || 'l/s'} `;
            }
            if (item.power_is_visible && item.last_power !== null) {
                details += `${item.last_power}${item.power_unit || 'CV'} `;
            }

            const companyId = item.last_provider_company_id;
            const company = companyId ? companyMap.get(String(companyId)) : null;

            const reportedUser = item.last_reported_user_id ? usersMap.get(item.last_reported_user_id) : null;
            const unavailableReason = item.last_asset_unavailable_reason_id ? reasonsMap.get(String(item.last_asset_unavailable_reason_id)) : null;

            return {
                id: String(item.id),
                name: item.asset_tag_tag_sub_description || 'Desconhecido',
                details: details.trim(),
                subtitle: item.last_comments || '',
                unavailableReason: unavailableReason || null,
                status: item.last_is_available ? 'ready' : 'not_ready',
                time: item.last_reported_at ? formatDateTime(item.last_reported_at) : 'N/A',
                relativeTime: item.last_reported_at ? formatRelativeTime(item.last_reported_at) : '',
                companyAvatar: company?.logoUrl || null,
                reportedUserShortName: reportedUser?.name_short || 'N/D',
                reportedImage: item.last_file_path && item.last_file_name
                    ? getPublicImageUrl(item.last_file_path, item.last_file_name, { width: 100, height: 100, resize: 'cover', format: 'origin' })
                    : null,
                reportedImageOriginal: item.last_file_path && item.last_file_name
                    ? getPublicImageUrl(item.last_file_path, item.last_file_name, { format: 'origin' })
                    : null,
                isActive: item.is_active === true || item.is_active === 'true',
                originalData: item
            };
        });

        // Cascata: um ancestral raiz de cascata ativa (cascade_parent_id = próprio
        // id) dirige o estado dos descendentes — o informe manual fica bloqueado
        // até o pai voltar. RPC em lote; degrada para false se ainda não aplicado.
        const cascadeInfos = await Promise.all(
            items.map(it => this.getUnitAssetTagCascadeInfo(it.id))
        );

        return items.map((it, i) => ({
            ...it,
            underCascade: cascadeInfos[i].underCascade,
            cascadeRootName: cascadeInfos[i].cascadeRootName,
        }));
    },

    async getUnitAssetTagItemById(id: string): Promise<any> {
        const { data: viewData, error: viewError } = await supabase
            .from('v_units_assets_tags')
            .select('*')
            .eq('id', id)
            .single();

        if (viewError) {
            console.error('Error fetching unit asset tag detail from view', viewError);
        }

        const item = viewData as any;
        if (!item) return null;

        const { data: unitData } = item.unit_id
            ? await supabase.from('units').select('latitude, longitude, client_id').eq('id', item.unit_id).single()
            : { data: null };

        let clientName: string | null = null;
        const clientId = item.client_id ?? unitData?.client_id ?? null;
        if (clientId) {
            const { data: clientData } = await supabase
                .from('clients')
                .select('name')
                .eq('id', clientId)
                .single();
            clientName = clientData?.name ?? null;
        }

        const companyLogoUrl = item.last_provider_company_file_path && item.last_provider_company_file_name
            ? getPublicImageUrl(item.last_provider_company_file_path, item.last_provider_company_file_name, { width: 100, height: 100, resize: 'contain' })
            : null;

        return {
            ...item,
            client_id: clientId,
            client_name: clientName,
            isAvailable: item.last_is_available ?? null,
            last_reported_by_name: item.last_user_full_name || item.last_user_name,
            last_reported_user_name_short: item.last_reported_user_name_short,
            last_reported_by_company_logo: companyLogoUrl,
            last_reported_image: item.last_file_path && item.last_file_name
                ? getPublicImageUrl(item.last_file_path, item.last_file_name, { width: 400, height: 400, resize: 'cover' })
                : null,
            unit_latitude: unitData?.latitude ?? null,
            unit_longitude: unitData?.longitude ?? null,
        };
    },

    async updateUnitAssetTagAvailability(id: string, payload: { 
        isAvailable: boolean, 
        reasonId?: string, 
        comments?: string, 
        reportedById: string,
        images?: { path: string, filename: string }[],
        unitId: number,
        assetTagId: number,
        assetTagSubId?: number | null,
        operationRecord?: number | string,
        reportedLatitude?: number | null,
        reportedLongitude?: number | null,
        unitLatitude?: number | null,
        unitLongitude?: number | null,
        unitReportedDistance?: number | null,
        providerCompanyId?: number,
        isWeb: boolean
    }): Promise<number> {
        const dtStr = getBrazilTimestamp();

        const rpcArgs = {
            p_unit_asset_tag_id: parseInt(id),
            p_is_available: payload.isAvailable,
            p_reason_id: payload.reasonId ? parseInt(payload.reasonId) : null,
            p_comments: payload.comments || null,
            p_reported_by_id: parseInt(payload.reportedById),
            p_file_path: payload.images?.[0]?.path || null,
            p_file_name: payload.images?.[0]?.filename || null,
            p_unit_id: payload.unitId,
            p_asset_tag_id: payload.assetTagId,
            p_asset_tag_sub_id: payload.assetTagSubId || null,
            p_operation_record: payload.operationRecord ? Number(payload.operationRecord) : null,
            p_created_at: dtStr,
            p_reported_at: dtStr,
            p_reported_latitude: payload.reportedLatitude ?? null,
            p_reported_longitude: payload.reportedLongitude ?? null,
            p_unit_latitude: payload.unitLatitude ?? null,
            p_unit_longitude: payload.unitLongitude ?? null,
            p_unit_reported_distance: payload.unitReportedDistance ?? null,
            p_provider_company_id: payload.providerCompanyId ?? null,
            p_is_web: payload.isWeb
        };

        const callRpc = async (fnName: string) => {
            const { data, error } = await supabase.rpc(fnName, rpcArgs as any);
            return { data, error };
        };

        // RPC novo (com cascata pai → filhos). Cai para o antigo se ainda
        // não existir no servidor (PGRST202 = não encontrado no schema cache).
        let { data, error: rpcError } = await callRpc('report_unit_asset_tag_availability');

        if (rpcError && (rpcError.code === 'PGRST202' || (rpcError as any).details?.includes('report_unit_asset_tag_availability'))) {
            console.warn('[UnitAssetTag] RPC de cascata indisponível, usando RPC original...');
            ({ data, error: rpcError } = await callRpc('update_unit_asset_tag_availability'));
        }

        // Guarda do servidor: nó descendente sob cascata de ancestral indisponível
        if (rpcError && typeof rpcError.message === 'string' && rpcError.message.includes('NODE_UNDER_CASCADE')) {
            const friendly = new Error(
                'Este setor está indisponível em cascata pelo setor pai. Informe a disponibilidade pelo setor pai para liberar todos os setores filhos.'
            );
            (friendly as any).code = 'NODE_UNDER_CASCADE';
            throw friendly;
        }

        if (rpcError?.code === 'PGRST202') {
            console.warn('Schema cache desatualizado, recarregando...');
            try {
                await fetch(
                    `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/`,
                    {
                        method: 'GET',
                        headers: {
                            'apikey': import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY,
                            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY}`,
                            'Cache-Control': 'no-cache',
                            'Pragma': 'no-cache'
                        }
                    }
                );
            } catch (_) { }

            await new Promise(resolve => setTimeout(resolve, 1500));
            const { data: retryData, error: retryError } = await callRpc('report_unit_asset_tag_availability');
            if (retryError) {
                console.error('Erro após retry do RPC:', retryError);
                throw retryError;
            }
            return retryData as number;
        }

        if (rpcError) {
            console.error('Error executing report_unit_asset_tag_availability RPC', rpcError);
            throw rpcError;
        }

        return data as number;
    },

    async updateUnitAssetTagImageRefs(unitAssetTagId: number, assetAvailableId: number, path: string, filename: string): Promise<void> {
        const history = await supabase.from('assets_available')
            .update({ file_path: path, file_name: filename })
            .eq('id', assetAvailableId);
        if (history.error) throw history.error;

        // Só se este ainda for o informe atual: foto de informe antigo não substitui a recente.
        const current = await supabase.from('cfg_units_assets_tags')
            .update({ last_file_path: path, last_file_name: filename })
            .eq('id', unitAssetTagId)
            .eq('last_asset_available_id', assetAvailableId);
        if (current.error) throw current.error;
    },

    async uploadAssetAvailableImageAfterInsert(assetAvailableId: number, unitId: number, file: File, onProgress?: (progress: number) => void): Promise<{ path: string, filename: string }> {
        const filename = `${assetAvailableId}.webp`;
        const path = `companies/1/units/${unitId}/assets_available`;

        try {
            const result = await r2Service.uploadImageWithVariants(file, `${path}/${filename}`, onProgress);
            return { path, filename: result.filename };
        } catch (error) {
            console.error('Error uploading generated asset available image to R2', error);
            throw error;
        }
    },

    async getUnitAssetTagAvailabilityHistory(unitAssetTagId: string): Promise<any[]> {
        const { data, error } = await supabase
            .from('assets_available')
            .select(`
                *,
                reported_user: users!reported_user_id(name_short, name_full, img_file_path),
                reason: cfg_assets_unavailable_reasons!asset_unavailable_reason_id(description)
            `)
            .eq('unit_asset_tag_id', parseInt(unitAssetTagId))
            .order('reported_at', { ascending: false });

        if (error) {
            console.error('Error fetching unit asset tag availability history', error);
            return [];
        }

        return (data || []).map((item: any) => ({
            ...item,
            reported_by_name: item.reported_user?.name_short || item.reported_user?.name_full,
            reason_description: item.reason?.description
        }));
    },

    async uploadUnitAssetTagImage(unitAssetTagId: string, file: File, onProgress?: (progress: number) => void): Promise<{ path: string, filename: string }> {
        const filename = `${Math.random().toString(36).substring(2)}_${Date.now()}.webp`;
        const path = `units_assets_tags/${unitAssetTagId}/${filename}`;

        try {
            const result = await r2Service.uploadImageWithVariants(file, path, onProgress);
            return { path, filename: result.filename };
        } catch (error) {
            console.error('Error uploading unit asset tag image to R2', error);
            throw error;
        }
    },

    // ── Unavailable Reasons ──────────────────────────────────────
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

    // ── Simple asset tags list ───────────────────────────────────
    async getAssetsTags(): Promise<any[]> {
        const { data, error } = await supabase.from('cfg_assets_tags').select('*').eq('is_available', 'true').order('description');
        if (error) { console.error('Error fetching asset tags:', error); return []; }
        return data || [];
    },
    async getUnitAssetTags(unitId: string): Promise<any[]> {
        const { data, error } = await supabase
            .from('v_units_assets_tags')
            .select('*')
            .eq('unit_id', unitId);

        if (error) {
            console.error('Error fetching unit asset tags', error);
            throw error;
        }

        const groups: Record<string, {
            id: string,
            name: string,
            totalRate: number,
            count: number,
            lastUpdate: string
        }> = {};

        data.forEach((row: any) => {
            const tagId = row.asset_tag_id;
            if (!tagId) return;

            if (!groups[tagId]) {
                let sectorName = row.tag_description;
                if (sectorName && sectorName.includes(' - ')) {
                    sectorName = sectorName.split(' - ')[0];
                }
                if (!sectorName && row.asset_tag_tag_sub_description) {
                    sectorName = row.asset_tag_tag_sub_description.split(' > ')[0];
                }

                groups[tagId] = {
                    id: String(tagId),
                    name: sectorName || 'Setor Indefinido',
                    totalRate: 0,
                    count: 0,
                    lastUpdate: row.last_reported_at
                };
            }

            const rate = Number(row.last_asset_available_rate) || 0;
            groups[tagId].totalRate += rate;
            groups[tagId].count += 1;

            if (row.last_reported_at && (!groups[tagId].lastUpdate || new Date(row.last_reported_at) > new Date(groups[tagId].lastUpdate))) {
                groups[tagId].lastUpdate = row.last_reported_at;
            }
        });

        return Object.values(groups)
            .map(g => ({
                id: g.id,
                name: g.name,
                subtitle: `${g.count} Posiç${g.count === 1 ? 'ão' : 'ões'}`,
                progress: Math.round(g.totalRate * 100),
                lastUpdate: formatRelativeTime(g.lastUpdate),
                isAvailable: true
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
    },

    async createUnitAssetTag(payload: {
        unitId: number;
        assetTagId: number;
        assetTagSubId?: number | null;
        assetTagTagSubDescription?: string;
        operationUnit?: string;
        assetAvailableRate?: number;
        flowRateIsVisible?: boolean;
        flowRateUnit?: string;
        flowRateMin?: number;
        flowRateMax?: number;
        powerIsVisible?: boolean;
        powerUnit?: string;
        powerMin?: number;
        powerMax?: number;
        pressureIsVisible?: boolean;
        pressureUnit?: string;
        pressureMin?: number;
        pressureMax?: number;
        voltageIsVisible?: boolean;
        voltageUnit?: string;
        voltageMin?: number;
        voltageMax?: number;
        amperageIsVisible?: boolean;
        amperageUnit?: string;
        amperageMin?: number;
        amperageMax?: number;
        createdUserId?: number;
    }): Promise<any> {
        const { data, error } = await supabase
            .from('cfg_units_assets_tags')
            .insert({
                unit_id: payload.unitId,
                asset_tag_id: payload.assetTagId,
                asset_tag_sub_id: payload.assetTagSubId || null,
                asset_tag_tag_sub_description: payload.assetTagTagSubDescription || null,
                operation_unit: payload.operationUnit || null,
                asset_available_rate: payload.assetAvailableRate ?? 0,
                flow_rate_is_visible: payload.flowRateIsVisible ?? false,
                flow_rate_unit: payload.flowRateUnit || null,
                flow_rate_min: payload.flowRateMin ?? 0,
                flow_rate_max: payload.flowRateMax ?? 0,
                power_is_visible: payload.powerIsVisible ?? false,
                power_unit: payload.powerUnit || null,
                power_min: payload.powerMin ?? 0,
                power_max: payload.powerMax ?? 0,
                pressure_is_visible: payload.pressureIsVisible ?? false,
                pressure_unit: payload.pressureUnit || null,
                pressure_min: payload.pressureMin ?? 0,
                pressure_max: payload.pressureMax ?? 0,
                voltage_is_visible: payload.voltageIsVisible ?? false,
                voltage_unit: payload.voltageUnit || null,
                voltage_min: payload.voltageMin ?? 0,
                voltage_max: payload.voltageMax ?? 0,
                amperage_is_visible: payload.amperageIsVisible ?? false,
                amperage_unit: payload.amperageUnit || null,
                amperage_min: payload.amperageMin ?? 0,
                amperage_max: payload.amperageMax ?? 0,
                is_active: true,
                is_deleted: false,
                last_created_at: getBrazilTimestamp(),
                created_at: getBrazilTimestamp(),
                created_user_id: payload.createdUserId || null,
            })
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    async updateUnitAssetTag(id: number, payload: {
        unitId?: number;
        assetTagId?: number;
        assetTagSubId?: number | null;
        parentId?: number | null;
        assetTagTagSubDescription?: string;
        operationUnit?: string;
        assetAvailableRate?: number;
        flowRateIsVisible?: boolean;
        flowRateUnit?: string;
        flowRateMin?: number;
        flowRateMax?: number;
        powerIsVisible?: boolean;
        powerUnit?: string;
        powerMin?: number;
        powerMax?: number;
        pressureIsVisible?: boolean;
        pressureUnit?: string;
        pressureMin?: number;
        pressureMax?: number;
        isActive?: boolean;
        updatedUserId?: number;
    }): Promise<any> {
        const updateData: any = {};

        if (payload.unitId !== undefined) updateData.unit_id = payload.unitId;
        if (payload.assetTagId !== undefined) updateData.asset_tag_id = payload.assetTagId;
        if (payload.assetTagSubId !== undefined) updateData.asset_tag_sub_id = payload.assetTagSubId;
        if (payload.parentId !== undefined) updateData.parent_id = payload.parentId;
        if (payload.assetTagTagSubDescription !== undefined) updateData.asset_tag_tag_sub_description = payload.assetTagTagSubDescription;
        if (payload.operationUnit !== undefined) updateData.operation_unit = payload.operationUnit;
        if (payload.assetAvailableRate !== undefined) updateData.asset_available_rate = payload.assetAvailableRate;
        if (payload.flowRateIsVisible !== undefined) updateData.flow_rate_is_visible = payload.flowRateIsVisible;
        if (payload.flowRateUnit !== undefined) updateData.flow_rate_unit = payload.flowRateUnit;
        if (payload.flowRateMin !== undefined) updateData.flow_rate_min = payload.flowRateMin;
        if (payload.flowRateMax !== undefined) updateData.flow_rate_max = payload.flowRateMax;
        if (payload.powerIsVisible !== undefined) updateData.power_is_visible = payload.powerIsVisible;
        if (payload.powerUnit !== undefined) updateData.power_unit = payload.powerUnit;
        if (payload.powerMin !== undefined) updateData.power_min = payload.powerMin;
        if (payload.powerMax !== undefined) updateData.power_max = payload.powerMax;
        if (payload.pressureIsVisible !== undefined) updateData.pressure_is_visible = payload.pressureIsVisible;
        if (payload.pressureUnit !== undefined) updateData.pressure_unit = payload.pressureUnit;
        if (payload.pressureMin !== undefined) updateData.pressure_min = payload.pressureMin;
        if (payload.pressureMax !== undefined) updateData.pressure_max = payload.pressureMax;
        if (payload.isActive !== undefined) updateData.is_active = payload.isActive;

        updateData.updated_at = getBrazilTimestamp();
        if (payload.updatedUserId !== undefined) updateData.updated_user_id = payload.updatedUserId;

        const { data, error } = await supabase
            .from('cfg_units_assets_tags')
            .update(updateData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    async deleteUnitAssetTag(id: number, deletedUserId?: number | null): Promise<void> {
        const { error } = await supabase
            .from('cfg_units_assets_tags')
            .update({
                is_deleted: true,
                deleted_at: getBrazilTimestamp(),
                deleted_user_id: deletedUserId || null,
            })
            .eq('id', id);

        if (error) throw error;
    },

    // ── Unit Structure (organograma de setores da unidade) ───────

    /**
     * Busca todos os nós de estrutura da unidade (linhas ativas de
     * cfg_units_assets_tags) já com parent_id/sort_order (migration 20260929).
     */
    async getUnitStructureNodes(unitId: string): Promise<UnitStructureNode[]> {
        if (!unitId || unitId === 'null') return [];

        const buildQuery = (selectStr: string) =>
            supabase
                .from('cfg_units_assets_tags')
                .select(selectStr)
                .eq('unit_id', unitId)
                .eq('is_active', 'true')
                .eq('is_deleted', 'false')
                .order('sort_order', { ascending: true })
                .order('id', { ascending: true });

        const SELECT_FULL = `
                id,
                unit_id,
                asset_tag_id,
                asset_tag_sub_id,
                asset_tag_tag_sub_description,
                parent_id,
                sort_order,
                is_active,
                last_is_available,
                cascade_parent_id,
                tag:cfg_assets_tags ( code, description ),
                sub:cfg_assets_tags_subs ( description )
            `;

        const SELECT_NO_CASCADE = `
                id,
                unit_id,
                asset_tag_id,
                asset_tag_sub_id,
                asset_tag_tag_sub_description,
                parent_id,
                sort_order,
                is_active,
                last_is_available,
                tag:cfg_assets_tags ( code, description ),
                sub:cfg_assets_tags_subs ( description )
            `;

        let { data, error } = await buildQuery(SELECT_FULL);

        // 42703 = coluna indefinida / PGRST204 = schema cache divergente:
        // a migration de cascata ainda não foi aplicada no servidor.
        // Degrada graciosamente carregando sem as colunas de cascata.
        if (error && (error.code === '42703' || error.code === 'PGRST204')) {
            console.warn('[UnitStructure] Colunas de cascata ausentes no servidor; carregando sem elas (aplique a migration para habilitar a cascata).');
            ({ data, error } = await buildQuery(SELECT_NO_CASCADE));
        }

        if (error) {
            console.error('Error fetching unit structure nodes:', error);
            throw error;
        }

        const nodes: UnitStructureNode[] = (data || []).map((item: any) => {
            const name =
                item.asset_tag_tag_sub_description ||
                (item.asset_tag_sub_id && item.sub?.description ? item.sub.description : null) ||
                item.tag?.description ||
                `Setor ${item.id}`;

            return {
                id: String(item.id),
                unitId: String(item.unit_id),
                assetTagId: item.asset_tag_id ?? null,
                assetTagSubId: item.asset_tag_sub_id ?? null,
                name,
                code: item.tag?.code ?? null,
                parentId: item.parent_id ? String(item.parent_id) : null,
                sortOrder: typeof item.sort_order === 'number' ? item.sort_order : 0,
                isActive: item.is_active === true || item.is_active === 'true',
                isAvailable: item.last_is_available ?? null,
                cascadeParentId: item.cascade_parent_id != null ? String(item.cascade_parent_id) : null,
            } as UnitStructureNode;
        });

        // Vínculos secundários (pais além do primário) — migration 20261001.
        // Degrade graciosamente se a tabela ainda não existir no servidor.
        try {
            const ids = nodes.map(n => parseInt(n.id, 10)).filter(n => !isNaN(n));
            if (ids.length > 0) {
                const { data: linksData, error: linksError } = await supabase
                    .from('cfg_units_assets_tags_links')
                    .select('unit_asset_tag_id, parent_id, sort_order')
                    .in('unit_asset_tag_id', ids);
                if (linksError) throw linksError;

                const byChild = new Map<number, Array<{ parentId: string; sortOrder: number }>>();
                (linksData || []).forEach((l: any) => {
                    const child = parseInt(l.unit_asset_tag_id, 10);
                    const parent = parseInt(l.parent_id, 10);
                    if (isNaN(child) || isNaN(parent) || child === parent) return;
                    if (!byChild.has(child)) byChild.set(child, []);
                    byChild.get(child)!.push({
                        parentId: String(parent),
                        sortOrder: typeof l.sort_order === 'number' ? l.sort_order : 0,
                    });
                });

                nodes.forEach(n => {
                    const links = byChild.get(parseInt(n.id, 10));
                    if (links && links.length > 0) {
                        // Ignora link que duplica o pai primário (resíduo de promoção)
                        const filtered = links.filter(l => l.parentId !== n.parentId);
                        if (filtered.length > 0) {
                            n.secondaryLinks = filtered;
                            n.secondaryParentIds = filtered.map(l => l.parentId);
                        }
                    }
                });
            }
        } catch (err: any) {
            console.warn(
                '[UnitStructure] Tabela de vínculos secundários indisponível; carregando sem ela (aplique a migration 20261001):',
                err?.message || err
            );
        }

        return nodes;
    },

    /**
     * Informa se um nó (por id) está sob cascata de disponibilidade de um
     * ancestral. Usado pelo formulário de disponibilidade para bloquear o
     * informe manual em filhos de setor pai indisponível.
     */
    async getUnitAssetTagCascadeInfo(nodeId: string): Promise<{ underCascade: boolean; cascadeRootName: string | null }> {
        if (!nodeId) return { underCascade: false, cascadeRootName: null };

        const { data, error } = await supabase.rpc('get_unit_asset_tag_cascade_info', {
            p_node_id: parseInt(nodeId, 10)
        });

        if (error) {
            // RPC ainda não aplicado no servidor → tratar como "sem cascata"
            console.warn('[UnitAssetTag] get_unit_asset_tag_cascade_info indisponível:', error.message);
            return { underCascade: false, cascadeRootName: null };
        }

        const row = Array.isArray(data) ? data[0] : data;
        return {
            underCascade: !!row?.under_cascade,
            cascadeRootName: row?.cascade_root_name ?? null
        };
    },

    /**
     * Re-parent de um nó do organograma (drag-and-drop).
     * A validação de ciclos/descendentes é feita na UI antes de chamar este método.
     */
    async updateUnitStructureParent(nodeId: string, parentId: string | null, sortOrder?: number): Promise<void> {
        const doUpdate = async (): Promise<void> => {
            const updateData: any = {
                parent_id: parentId ? parseInt(parentId, 10) : null,
                updated_at: getBrazilTimestamp(),
            };
            if (sortOrder !== undefined) updateData.sort_order = sortOrder;

            const { error } = await supabase
                .from('cfg_units_assets_tags')
                .update(updateData)
                .eq('id', parseInt(nodeId, 10));

            if (error) throw error;

            // Promoção: se o novo pai primário já era um vínculo secundário,
            // remove o link para não duplicar a relação (primário + secundário).
            if (parentId) {
                const { error: linkError } = await supabase
                    .from('cfg_units_assets_tags_links')
                    .delete()
                    .eq('unit_asset_tag_id', parseInt(nodeId, 10))
                    .eq('parent_id', parseInt(parentId, 10));
                if (linkError) {
                    // Tabela de links ainda não existe → ignora (migração pendente)
                    console.warn('[UnitStructure] Não foi possível limpar vínculo promovido:', linkError.message);
                }
            }
        };

        try {
            await doUpdate();
        } catch (err: any) {
            // PGRST002 / 503: PostgREST recarregando o schema cache (ex.: logo após DDL).
            // Transiente — mesmo padrão de retry usado em updateUnitAssetTagAvailability.
            const isSchemaCacheError =
                err?.code === 'PGRST002' ||
                (typeof err?.message === 'string' && err.message.includes('schema cache'));

            if (!isSchemaCacheError) throw err;

            console.warn('[UnitStructure] Schema cache reload detectado, tentando novamente em 1.5s...');
            await new Promise(resolve => setTimeout(resolve, 1500));
            await doUpdate();
        }
    },

    /**
     * Reordena nós de um mesmo nível do organograma: grava o sort_order de
     * vários nós de uma vez (renumeração do grupo após drag entre gaps).
     */
    async updateUnitStructureOrder(items: Array<{ id: string; sortOrder: number }>): Promise<void> {
        if (!items || items.length === 0) return;

        const results = await Promise.all(
            items.map(item =>
                supabase
                    .from('cfg_units_assets_tags')
                    .update({ sort_order: item.sortOrder, updated_at: getBrazilTimestamp() })
                    .eq('id', parseInt(item.id, 10))
            )
        );

        const firstError = results.find(r => r?.error)?.error;
        if (firstError) throw firstError;
    },

    /**
     * Descendentes de um nó no DAG: percorre pai primário (parent_id) E
     * vínculos secundários (cfg_units_assets_tags_links). Inclui o próprio nó.
     * Usado na validação de ciclo antes de criar vínculo/re-parent.
     */
    async collectUnitStructureDescendants(unitId: string, nodeId: string): Promise<Set<string>> {
        const nodes = await this.getUnitStructureNodes(unitId);
        return this.collectDescendantsFromNodes(nodes, nodeId);
    },

    /** Versão pura (testável): descendentes no DAG a partir de uma lista de nós. */
    collectDescendantsFromNodes(nodes: UnitStructureNode[], nodeId: string): Set<string> {
        return collectUnitStructureDescendants(nodes, nodeId);
    },

    /**
     * Cria um vínculo secundário (nó ganha um pai adicional).
     * Validations: nó ≠ pai, pai pertence à mesma unidade, pai não é o primário
     * atual, vínculo não existe, e pai NÃO é descendente do nó (ciclo no DAG).
     */
    async linkUnitStructureNode(unitId: string, nodeId: string, parentId: string): Promise<void> {
        if (!unitId || !nodeId || !parentId) throw new Error('Parâmetros de vínculo ausentes.');
        if (nodeId === parentId) throw new Error('Um setor não pode ser pai de si mesmo.');

        const nodes = await this.getUnitStructureNodes(unitId);
        const node = nodes.find(n => n.id === nodeId);
        const parent = nodes.find(n => n.id === parentId);
        if (!node) throw new Error('Setor não encontrado nesta unidade.');
        if (!parent) throw new Error('Setor pai não encontrado nesta unidade.');
        if (node.parentId === parentId) throw new Error('Este setor já é o pai primário.');
        if ((node.secondaryLinks || []).some(l => l.parentId === parentId)) return; // idempotente

        // Ciclo: o novo pai não pode ser o próprio nó nem um descendente dele
        if (this.collectDescendantsFromNodes(nodes, nodeId).has(parentId)) {
            throw new Error('Não é possível vincular: criaria um ciclo na hierarquia (o pai já é descendente do setor).');
        }

        // sort_order: anexa no fim do grupo de filhos do novo pai secundário
        const siblingLinks = nodes
            .filter(n => (n.secondaryLinks || []).some(l => l.parentId === parentId))
            .flatMap(n => (n.secondaryLinks || []).filter(l => l.parentId === parentId).map(l => l.sortOrder));
        const nextSort = siblingLinks.length > 0 ? Math.max(...siblingLinks) + 1 : 0;

        const doInsert = async () => {
            const { error } = await supabase
                .from('cfg_units_assets_tags_links')
                .insert({
                    unit_asset_tag_id: parseInt(nodeId, 10),
                    parent_id: parseInt(parentId, 10),
                    sort_order: nextSort,
                });
            if (error) throw error;
        };

        try {
            await doInsert();
        } catch (err: any) {
            // 23505 = unique violation (já vinculado) → idempotente
            if (err?.code === '23505') return;
            const isSchemaCacheError =
                err?.code === 'PGRST002' ||
                err?.code === '42P01' ||
                (typeof err?.message === 'string' && (err.message.includes('schema cache') || err.message.includes('does not exist')));
            if (!isSchemaCacheError) throw err;
            console.warn('[UnitStructure] Schema cache reload, tentando vínculo novamente em 1.5s...');
            await new Promise(resolve => setTimeout(resolve, 1500));
            await doInsert();
        }
    },

    /** Remove um vínculo secundário (não afeta o pai primário). */
    async unlinkUnitStructureNode(nodeId: string, parentId: string): Promise<void> {
        if (!nodeId || !parentId) return;

        const doDelete = async () => {
            const { error } = await supabase
                .from('cfg_units_assets_tags_links')
                .delete()
                .eq('unit_asset_tag_id', parseInt(nodeId, 10))
                .eq('parent_id', parseInt(parentId, 10));
            if (error) throw error;
        };

        try {
            await doDelete();
        } catch (err: any) {
            const isSchemaCacheError =
                err?.code === 'PGRST002' ||
                err?.code === '42P01' ||
                (typeof err?.message === 'string' && (err.message.includes('schema cache') || err.message.includes('does not exist')));
            if (!isSchemaCacheError) throw err;
            console.warn('[UnitStructure] Schema cache reload, tentando remover vínculo novamente em 1.5s...');
            await new Promise(resolve => setTimeout(resolve, 1500));
            await doDelete();
        }
    }

};
