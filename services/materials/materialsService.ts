import { supabase } from '../core/supabase';
import { insertWithOfflineUuid } from '../core/offlineUuidInsert';
import { offlineUuidOf } from '../offline/offlineUuid';
import { Material, AssetMaterial } from '../../types';
import { usersService } from '../users/usersService';
import { getPublicImageUrl } from '../media/imageUtils';
import { getBrazilTimestamp } from '../../utils/dateUtils';

// Regras da busca: services/materials/materialSearchTerms.ts (sem dependências — a busca
// offline do catálogo usa as mesmas).
export { splitMaterialSearchTerms } from './materialSearchTerms';
import { splitMaterialSearchTerms } from './materialSearchTerms';

/** Valor entre aspas para filtros or() do PostgREST (vírgula/parêntese no termo). */
const quotePostgrestValue = (value: string): string =>
    `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

export const materialsService = {
    async getMaterials(filter: number | 'all' = 'all', search: string = '', companyId?: string, page: number = 1, pageSize: number = 50, providerFilter?: string): Promise<{ materials: Material[]; total: number }> {
        const currentUser = await usersService.getCurrentUser();
        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        // Empresa escolhida no filtro (leitura é liberada pela RLS); sem escolha, a do usuário.
        const chosen = providerFilter || currentUser?.companyId;
        const providerCompanyId = chosen ? parseInt(chosen) : null;

        let query = supabase
            .from('v_materials')
            .select('id, code, description, unit, price_unit, company_id, balance, finger_print, is_deleted, status_id, status_description, type_id, type_description', { count: 'exact' })
            .order('description');

        // Escopo por empresa prestadora do material (não aplicável se o usuário
        // não estiver vinculado a uma empresa — antes filtrava por 0 e retornava vazio)
        if (providerCompanyId) {
            query = query.eq('provider_company_id', providerCompanyId);
        }

        if (filter !== 'all') {
            query = query.eq('status_id', filter);
        }

        if (companyId) {
            query = query.eq('company_id', parseInt(companyId));
        }

        if (search) {
            const terms = search.trim().split(/\s+/);
            for (const term of terms) {
                query = query.ilike('searchable', `%${term}%`);
            }
        }

        query = query.range(from, to);

        const { data, error, count } = await query;

        if (error) {
            console.error('Error fetching materials:', error);
            throw error;
        }

        let materials = (data || []).map((item: any) => ({
                id: item.id.toString(),
                code: item.code || '',
                description: item.description || '',
                unit: item.unit || '',
                priceUnit: item.price_unit || 0,
                companyId: item.company_id?.toString(),
                balance: item.balance || 0,
                fingerPrint: item.finger_print,
                isAvailable: !item.is_deleted,
                statusId: item.status_id || 1,
                statusDescription: item.status_description || (item.is_deleted ? 'Inativo' : 'Ativo'),
                typeId: item.type_id || null,
                typeDescription: item.type_description || null
            })) as Material[];

        // Enrich with type data from materials table (view may not have columns cached in PostgREST)
        const missingTypes = materials.filter(m => !m.typeDescription && m.id);
        if (missingTypes.length > 0) {
            const ids = missingTypes.map(m => parseInt(m.id));
            const { data: typeData } = await supabase
                .from('materials')
                .select('id, type_id')
                .in('id', ids);

            if (typeData && typeData.length > 0) {
                const typeIds = [...new Set(typeData.map((t: any) => t.type_id).filter(Boolean))];
                if (typeIds.length > 0) {
                    const { data: typesData } = await supabase
                        .from('cfg_materials_types')
                        .select('id, description')
                        .in('id', typeIds);

                    const typesMap = new Map<number, string>((typesData || []).map((t: any) => [t.id, t.description]));
                    const materialTypesMap = new Map<number, number>(typeData.filter((t: any) => t.type_id).map((t: any) => [t.id, t.type_id]));

                    materials.forEach(m => {
                        const typeId = materialTypesMap.get(parseInt(m.id));
                        if (typeId) {
                            m.typeId = typeId;
                            m.typeDescription = typesMap.get(typeId) || null;
                        }
                    });
                }
            }
        }

        return {
            materials,
            total: count || 0
        };
    },

    /** Opções do filtro: empresas dos contratos em que o usuário é manager ou viewer, mais a dele. */
    async getMaterialProviderCompanies(): Promise<{ id: string; name: string; logoUrl?: string }[]> {
        const currentUser = await usersService.getCurrentUser();
        if (!currentUser) return [];

        const { data: managed, error: managedError } = await supabase
            .from('contracts_managers')
            .select('contract:contracts!inner(provider_company_id, is_deleted)')
            .eq('manager_id', parseInt(currentUser.id))
            .eq('is_deleted', false)
            .in('role', ['manager', 'viewer']);
        if (managedError) throw managedError;

        const ids = new Set<string>(currentUser.companyId ? [currentUser.companyId] : []);
        for (const row of (managed || []) as any[]) {
            if (!row.contract?.is_deleted && row.contract?.provider_company_id != null) {
                ids.add(String(row.contract.provider_company_id));
            }
        }
        if (ids.size === 0) return [];

        const { data, error } = await supabase
            .from('v_companies')
            .select('id, description, img_file_path, img_file_name')
            .in('id', [...ids].map(Number))
            .order('description');
        if (error) throw error;

        return (data || []).map((c: any) => ({
            id: String(c.id),
            name: c.description as string,
            logoUrl: getPublicImageUrl(c.img_file_path, c.img_file_name, { width: 200, height: 200, resize: 'contain' }) || undefined,
        }));
    },

    /** Empresa do material e se é a do usuário (só esses podem ser alterados na tela). */
    async getMaterialOwnership(materialId: string): Promise<{ isOwn: boolean; providerCompanyId: string | null }> {
        const currentUser = await usersService.getCurrentUser();
        const { data, error } = await supabase
            .from('materials')
            .select('provider_company_id')
            .eq('id', parseInt(materialId))
            .single();
        if (error) throw error;
        const providerCompanyId = data?.provider_company_id != null ? String(data.provider_company_id) : null;
        return { isOwn: !!providerCompanyId && providerCompanyId === currentUser?.companyId, providerCompanyId };
    },

    async checkMaterialCodeExists(code: string, excludeId?: string): Promise<boolean> {
        let query = supabase
            .from('materials')
            .select('id')
            .eq('code', code)
            .eq('is_deleted', false);

        if (excludeId) {
            query = query.neq('id', parseInt(excludeId));
        }

        const { data, error } = await query;

        if (error) {
            console.error('Error checking material code:', error);
            return false;
        }

        return (data && data.length > 0);
    },

    async createMaterial(material: Partial<Material>): Promise<Material> {
        const currentUser = await usersService.getCurrentUser();
        const dbData: any = {
            code: material.code,
            description: material.description,
            unit: material.unit,
            price_unit: material.priceUnit || 0,
            status_id: material.statusId || 1,
            type_id: material.typeId || null,
            company_id: 1,
            provider_company_id: currentUser?.companyId ? parseInt(currentUser.companyId) : null,
            created_user_id: currentUser ? parseInt(currentUser.id) : null,
            created_at: getBrazilTimestamp(),
            is_deleted: false
        };

        const { data, error } = await supabase
            .from('materials')
            .insert(dbData)
            .select()
            .single();

        if (error) throw error;

        if (material.warehouseId) {
            const wmData: any = {
                warehouse_id: parseInt(material.warehouseId),
                material_id: data.id,
                quantity: material.initialQuantity || 0,
                min_stock: material.minStock || 0,
                cost_avg: material.costAvg || 0
            };

            const { error: wmError } = await supabase
                .from('warehouses_materials')
                .insert(wmData);

            if (wmError) throw wmError;
        }

        let typeDescription: string | null = null;
        if (data.type_id) {
            const { data: typeRow } = await supabase.from('cfg_materials_types').select('description').eq('id', data.type_id).single();
            typeDescription = typeRow?.description || null;
        }

        return {
            id: data.id.toString(),
            code: data.code,
            description: data.description || '',
            unit: data.unit || '',
            priceUnit: data.price_unit || 0,
            companyId: data.company_id?.toString(),
            balance: data.balance || 0,
            fingerPrint: data.finger_print,
            isAvailable: !data.is_deleted,
            statusId: data.status_id || 1,
            typeId: data.type_id || null,
            typeDescription
        } as Material;
    },

    async getMaterialsStatuses(): Promise<{ id: number; code: string; description: string }[]> {
        const { data, error } = await supabase
            .from('cfg_materials_statuses')
            .select('id, code, description')
            .order('id');

        if (error) {
            console.error('Error fetching materials statuses:', error);
            throw error;
        }

        return (data || []).map((item: any) => ({
            id: item.id,
            code: item.code,
            description: item.description
        }));
    },

    async getMaterialsTypes(): Promise<{ id: number; code: string; description: string }[]> {
        const { data, error } = await supabase
            .from('cfg_materials_types')
            .select('id, code, description')
            .order('id');

        if (error) {
            console.error('Error fetching materials types:', error);
            throw error;
        }

        return (data || []).map((item: any) => ({
            id: item.id,
            code: item.code,
            description: item.description
        }));
    },

    async getMaterialById(id: string): Promise<Material | null> {
        const { data, error } = await supabase
            .from('v_materials')
            .select('*')
            .eq('id', parseInt(id))
            .single();

        if (error || !data) {
            console.error('Error fetching material:', error);
            return null;
        }

        const material: Material = {
            id: data.id?.toString(),
            code: data.code || '',
            description: data.description || '',
            unit: data.unit || '',
            priceUnit: data.price_unit || 0,
            companyId: data.company_id?.toString(),
            balance: data.balance || 0,
            fingerPrint: data.finger_print,
            isAvailable: !data.is_deleted,
            statusId: data.status_id || 1,
            statusDescription: data.status_description || (data.is_deleted ? 'Inativo' : 'Ativo'),
            typeId: data.type_id || null,
            typeDescription: data.type_description || null
        };

        return material;
    },

    async updateMaterial(id: string, material: Partial<Material>): Promise<Material> {
        const dbData: any = {};
        if (material.code !== undefined) dbData.code = material.code;
        if (material.description !== undefined) dbData.description = material.description;
        if (material.unit !== undefined) dbData.unit = material.unit;
        if (material.priceUnit !== undefined) dbData.price_unit = material.priceUnit;
        if (material.statusId !== undefined) dbData.status_id = material.statusId;
        if (material.typeId !== undefined) dbData.type_id = material.typeId;
        if (material.companyId !== undefined) dbData.company_id = material.companyId ? parseInt(material.companyId) : null;
        if (material.isAvailable !== undefined) dbData.is_deleted = !material.isAvailable;

        const { data, error } = await supabase
            .from('materials')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        const { data: statusRow } = await supabase.from('cfg_materials_statuses').select('description').eq('id', data.status_id).single();

        let typeDescription: string | null = null;
        if (data.type_id) {
            const { data: typeRow } = await supabase.from('cfg_materials_types').select('description').eq('id', data.type_id).single();
            typeDescription = typeRow?.description || null;
        }

        return {
            id: data.id.toString(),
            code: data.code,
            description: data.description || '',
            unit: data.unit || '',
            priceUnit: data.price_unit || 0,
            companyId: data.company_id?.toString(),
            balance: data.balance || 0,
            fingerPrint: data.finger_print,
            isAvailable: !data.is_deleted,
            statusId: data.status_id || 1,
            statusDescription: statusRow?.description || (data.is_deleted ? 'Inativo' : 'Ativo'),
            typeId: data.type_id || null,
            typeDescription
        } as Material;
    },

    async getOrderVisitAssetMaterials(ovAssetId: string): Promise<any[]> {
        const { data, error } = await supabase
            .from('v_orders_visits_assets_materials')
            .select('*')
            .eq('ova_id', parseInt(ovAssetId));

        if (error) {
            console.error('Error fetching asset materials:', error);
            return [];
        }

        // A view não traz comments nem os campos de estoque: lê direto da tabela.
        const { data: notes, error: notesError } = await supabase
            .from('orders_visits_assets_materials')
            .select('id, comments, stock_pending_qty, is_price_manual')
            .eq('ova_id', parseInt(ovAssetId));
        if (notesError) console.warn('Error fetching asset materials comments:', notesError);
        const extraById = new Map<string, any>((notes || []).map((n: any) => [String(n.id), n]));

        return (data || []).map((item: any) => ({
            id: item.id?.toString(),
            ovaId: item.ova_id?.toString(),
            materialId: item.material_id?.toString(),
            amount: item.amount || 0,
            valueUnit: item.value_unit || 0,
            valueTotal: item.value_total || 0,
            discount: item.discount ?? 1, // banco: COALESCE(discount, 1)
            comments: extraById.get(String(item.id))?.comments || '',
            stockPendingQty: Number(extraById.get(String(item.id))?.stock_pending_qty || 0),
            isPriceManual: !!extraById.get(String(item.id))?.is_price_manual,
            isDeleted: !!item.is_deleted || !!item.is_deteted, // Handle both just in case
            createdUserId: item.created_user_id?.toString(),

            createdAt: item.created_at,
            // Check both aliased and original column names just in case
            materialDescription: item.material_description || item.description || 'Sem descrição',
            materialCode: item.material_code || item.code || '---',
            materialUnit: item.material_unit || item.unit || 'un'
        }));
    },

    async addMaterialToAsset(ovAssetId: string, materialId: string, amount: number, valueUnit: number, userId: string, options?: { offlineUuid?: string; /** fila de APK anterior */ clientUuid?: string; /** A/D confirmado no lançamento */ discount?: number }): Promise<void> {
        // 1. Get the visit ID (ov_id) and asset original ID (asset_id) first
        const { data: ova, error: ovaError } = await supabase
            .from('orders_visits_assets')
            .select('ov_id, asset_id')
            .eq('id', parseInt(ovAssetId))
            .single();

        if (ovaError) {
            console.error('Error fetching asset visit info:', ovaError);
            throw ovaError;
        }

        // 2. Perform insert with ova_id, ov_id and asset_id
        await insertWithOfflineUuid('orders_visits_assets_materials', {
                ova_id: parseInt(ovAssetId),
                ov_id: ova.ov_id,
                asset_id: ova.asset_id, // Mandatory column in some versions of the schema
                material_id: parseInt(materialId),
                amount: amount,
                value_unit: valueUnit,
                ...(options?.discount !== undefined && { discount: options.discount }),
                created_user_id: parseInt(userId),
                is_deleted: false
            }, offlineUuidOf(options));
    },

    async updateMaterialInAsset(id: string, updates: { amount?: number, discount?: number, valueUnit?: number, comments?: string }): Promise<void> {
        const payload: any = {};
        if (updates.amount !== undefined) payload.amount = updates.amount;
        if (updates.discount !== undefined) payload.discount = updates.discount;
        if (updates.valueUnit !== undefined) payload.value_unit = updates.valueUnit;
        if (updates.comments !== undefined) payload.comments = updates.comments.trim() || null;

        // Ensure record is active if we are updating it
        // Check if is_deteted exists in schema based on error, but trying is_deleted as requested
        payload.is_deleted = false;

        const { error } = await supabase
            .from('orders_visits_assets_materials')
            .update(payload)
            .eq('id', parseInt(id));

        if (error) throw error;
    },

    async removeMaterialFromAsset(id: string, userId: string): Promise<void> {
        const { error } = await supabase
            .from('orders_visits_assets_materials')
            .update({ is_deleted: true, updated_at: getBrazilTimestamp(), updated_user_id: parseInt(userId) })
            .eq('id', parseInt(id));

        if (error) throw error;
    },
    async getAvailableMaterials(search: string = '', page: number = 0, pageSize: number = 20, providerCompanyId?: string): Promise<Material[]> {
        const from = page * pageSize;
        const to = from + pageSize - 1;

        // Empresa prestadora do catálogo: a informada pelo chamador (ex.: relatório
        // do ativo usa v_orders.provider_company_id da OS); senão, a do usuário logado.
        let providerId = providerCompanyId ? parseInt(providerCompanyId) : null;
        if (!providerId) {
            const currentUser = await usersService.getCurrentUser();
            providerId = currentUser?.companyId ? parseInt(currentUser.companyId) : null;
        }

        let query = supabase
            .from('v_materials')
            .select('*')
            .eq('is_deleted', false)
            .order('description', { ascending: true })
            .range(from, to);

        if (providerId) {
            query = query.eq('provider_company_id', providerId);
        }

        // Cada termo precisa aparecer (em qualquer ordem) no código + descrição
        // (v_materials.searchable). "pvc 50mm" encontra "Tubo PVC PBA DN 50MM"
        // e "Tubo de PVC Soldavel DN: 50 mm".
        for (const variants of splitMaterialSearchTerms(search)) {
            if (variants.length === 1) {
                query = query.ilike('searchable', `%${variants[0]}%`);
            } else {
                query = query.or(
                    variants.map(v => `searchable.ilike.${quotePostgrestValue(`%${v}%`)}`).join(',')
                );
            }
        }

        const { data, error } = await query;
        if (error) {
            console.error('Error fetching materials catalog from v_materials:', error);
            return [];
        }

        return (data || []).map((item: any) => ({
            id: item.id?.toString(),
            code: item.code,
            description: item.description,
            unit: item.unit,
            priceUnit: item.price_unit || item.value_unit || 0,
            isAvailable: true,
            statusDescription: item.status_description || 'Ativo',
            totalStock: item.total_stock != null ? Number(item.total_stock) : undefined
        }));
    },

    async getMaterialsBelowMinStock(): Promise<{
        material_id: number;
        material_code: string;
        material_description: string;
        material_unit: string;
        warehouse_id: string;
        warehouse_description: string;
        quantity: number;
        min_stock: number;
        cost_avg: number;
        deficit: number;
        deficit_value: number;
    }[]> {
        const { data, error } = await supabase
            .from('warehouses_materials')
            .select('quantity, min_stock, cost_avg, material_id, warehouse_id, materials(id, code, description, unit, is_deleted), warehouses(id, description)');

        if (error) {
            console.error('Error fetching materials below min stock:', error);
            return [];
        }

        const results: any[] = [];
        for (const row of data || []) {
            const mat = (row as any).materials;
            if (mat?.is_deleted) continue;
            const wh = (row as any).warehouses;
            const qty = row.quantity || 0;
            const minStock = row.min_stock || 0;
            if (minStock > 0 && qty <= minStock) {
                const deficit = minStock - qty;
                results.push({
                    material_id: row.material_id,
                    material_code: mat?.code || '',
                    material_description: mat?.description || '',
                    material_unit: mat?.unit || '',
                    warehouse_id: row.warehouse_id,
                    warehouse_description: wh?.description || '',
                    quantity: qty,
                    min_stock: minStock,
                    cost_avg: row.cost_avg || 0,
                    deficit,
                    deficit_value: deficit * (row.cost_avg || 0),
                });
            }
        }

        return results.sort((a, b) => b.deficit_value - a.deficit_value);
    },

    async getMaterialsStockSummary(): Promise<{
        total_stock_value: number;
        total_materials: number;
        materials_without_stock: number;
        materials_below_min: number;
    }> {
        const { data, error } = await supabase
            .from('warehouses_materials')
            .select('quantity, min_stock, cost_avg, material_id, materials(id, is_deleted)');

        if (error) {
            console.error('Error fetching stock summary:', error);
            return { total_stock_value: 0, total_materials: 0, materials_without_stock: 0, materials_below_min: 0 };
        }

        let totalStockValue = 0;
        let totalMaterials = 0;
        let materialsWithoutStock = 0;
        let materialsBelowMin = 0;
        const seenMaterials = new Set<number | string>();
        const belowMinMats = new Set<number>();

        for (const row of data || []) {
            const mat = (row as any).materials;
            if (mat?.is_deleted) continue;

            const matId = row.material_id;
            if (!seenMaterials.has(matId)) {
                seenMaterials.add(matId);
                totalMaterials++;
            }

            const qty = row.quantity || 0;
            const costAvg = row.cost_avg || 0;
            totalStockValue += qty * costAvg;

            if (qty === 0 && !seenMaterials.has(matId + '_nostock')) {
                seenMaterials.add(matId + '_nostock');
                materialsWithoutStock++;
            }
            if (row.min_stock > 0 && qty <= row.min_stock && !belowMinMats.has(matId)) {
                belowMinMats.add(matId);
                materialsBelowMin++;
            }
        }

        return { total_stock_value: totalStockValue, total_materials: totalMaterials, materials_without_stock: materialsWithoutStock, materials_below_min: materialsBelowMin };
    },

    // -------------------------------------------------------------------------
    // ASSET COMPONENTS (assets_materials)
    // -------------------------------------------------------------------------

    async getAssetComponents(assetId: string): Promise<AssetMaterial[]> {
        const { data, error } = await supabase
            .from('v_assets_materials')
            .select('*')
            .eq('asset_id', parseInt(assetId));

        if (error) {
            console.error('Error fetching asset components:', error);
            throw error;
        }

        return (data || []).map((item: any) => ({
            id: item.id?.toString(),
            assetId: item.asset_id?.toString(),
            materialId: item.material_id?.toString(),
            amount: item.amount || 1,
            brandModel: item.brand_model || '',
            serial: item.serial || '',
            location: item.location || '',
            isOriginal: item.is_original ?? true,
            materialCode: item.material_code || '',
            materialDescription: item.material_description || '',
            materialUnit: item.material_unit || ''
        }));
    },

    async addComponentToAsset(
        assetId: string,
        materialId: string,
        amount: number = 1,
        brandModel: string = '',
        isOriginal: boolean = true,
        location: string = '',
        serial: string = ''
    ): Promise<void> {
        const { error } = await supabase
            .from('assets_materials')
            .insert({
                asset_id: parseInt(assetId),
                material_id: parseInt(materialId),
                amount,
                brand_model: brandModel,
                is_original: isOriginal,
                location,
                serial,
                is_deleted: false,
                created_at: getBrazilTimestamp()
            });

        if (error) throw error;
    },

    async removeComponentFromAsset(componentId: string): Promise<void> {
        const { error } = await supabase
            .from('assets_materials')
            .update({ is_deleted: true })
            .eq('id', parseInt(componentId));

        if (error) throw error;
    },

    async updateAssetComponent(
        componentId: string,
        updates: {
            amount?: number;
            brandModel?: string;
            serial?: string;
            isOriginal?: boolean;
            location?: string;
        }
    ): Promise<void> {
        const dbUpdates: any = {};
        if (updates.amount !== undefined) dbUpdates.amount = updates.amount;
        if (updates.brandModel !== undefined) dbUpdates.brand_model = updates.brandModel;
        if (updates.serial !== undefined) dbUpdates.serial = updates.serial;
        if (updates.isOriginal !== undefined) dbUpdates.is_original = updates.isOriginal;
        if (updates.location !== undefined) dbUpdates.location = updates.location;
        dbUpdates.updated_at = getBrazilTimestamp();

        const { error } = await supabase
            .from('assets_materials')
            .update(dbUpdates)
            .eq('id', parseInt(componentId));

        if (error) throw error;
    }
};
