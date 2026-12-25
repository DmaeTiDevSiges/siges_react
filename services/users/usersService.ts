import { supabase } from '../core/supabase';
import { resolveCurrentUserOffline, clearOfflineData } from '../offline/offlineAuth';
import { apiN8nService } from '../core/apiN8nService';
import { User, UserStatus, Permission, Team, Department, Vehicle, VehicleCompanyInfo } from '../../types';
import { getPublicImageUrl } from '../media/imageUtils';
import { r2Service } from '../media/r2Service';
import { compressPng } from '../media/imageCompressionService';
import { getBrazilTimestamp } from '../../utils/dateUtils';
import { applyTrackerPositions, reportSessionLocation } from './userTrackerService';
import { getBrazilDateTimeInputValue } from '../../utils/formatters';

let currentUserPromise: Promise<User | null> | null = null;

/**
 * Cache curto do usuário logado. Antes cada getCurrentUser() ia ao servidor
 * (auth.getUser + users com joins): ~144 mil chamadas no pg_stat_statements.
 * Invalidado no login/logout (onAuthStateChange), nas gravações do próprio
 * usuário (wrapper no fim do arquivo) e ignorado com { force: true }.
 */
const CURRENT_USER_TTL_MS = 30_000;
let currentUserCache: { user: User; at: number } | null = null;
/** Incrementa a cada invalidação: resposta de busca iniciada antes não é cacheada. */
let currentUserGeneration = 0;

export const invalidateCurrentUserCache = () => {
    currentUserCache = null;
    currentUserPromise = null;
    currentUserGeneration++;
};

// (opcional: nos testes o cliente supabase é um mock sem auth)
supabase.auth?.onAuthStateChange?.((event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        invalidateCurrentUserCache();
    }
});

export const usersService = {
    async getUsers(): Promise<User[]> {
        const { data, error } = await supabase
            .from('users')
            .select(`
                *,
                cfg_users_statuses (
                     id,
                     description
                ),
                cfg_profiles (
                    description
                ),
                cfg_teams (
                    description,
                    company_id,
                    department_id
                )
            `)
            .order('name_full');

        if (error) {
            console.error('Error fetching users:', error);
            throw error;
        }

        // Manually fetch companies to avoid potential Relation error if FK is missing
        const { data: companies } = await supabase.from('cfg_companies').select('id, description, code, img_file_path, img_file_name');
        const companyMap = new Map<any, { name: string; logoUrl: string | undefined }>((companies || []).map((c: any) => [c.id, {
            name: c.description,
            logoUrl: getPublicImageUrl(c.img_file_path, c.img_file_name, { width: 100, height: 100, resize: 'contain' })
        }]));

        return (data || []).map((item: any) => ({
            id: item.id.toString(),
            uuid: item.uuid,
            email: item.email,
            nameFull: item.name_full,
            nameShort: item.name_short,
            statusId: item.status_id,
            statusName: item.cfg_users_statuses?.description || 'Desconhecido',
            profileId: item.profile_id?.toString(),
            profileName: item.cfg_profiles?.description,
            mobile: item.mobile,
            mobileMask: item.mobile_mask,
            phone: item.phone,
            avatarUrl: getPublicImageUrl(item.img_file_path, item.img_file_name || 'noImageUser.png', { width: 70, height: 70, resize: 'cover' }),
            hasPhoto: !!item.img_file_name && item.img_file_name !== 'noImageUser.png',
            avatarCheckUrl: item.img_file_name && item.img_file_name !== 'noImageUser.png'
                ? getPublicImageUrl(item.img_file_path, item.img_file_name, { width: 480, height: 480, resize: 'contain' })
                : undefined,
            imgFaceVerified: item.img_face_verified ?? null,
            imgFaceReason: item.img_face_reason ?? null,

            companyId: item.cfg_teams?.company_id?.toString(),
            departmentId: item.cfg_teams?.department_id?.toString(),
            name: item.name_full,
            createdAt: item.created_at,
            teamId: item.team_id?.toString(),
            teamName: item.cfg_teams?.description,
            companyName: companyMap.get(item.cfg_teams?.company_id)?.name || 'N/A',
            companyLogoUrl: companyMap.get(item.cfg_teams?.company_id)?.logoUrl,
            vehicleId: item.vehicle_id?.toString(),
            isTeamLeader: item.is_team_leader,
            isAvailable: item.is_available,
            shiftStart: item.shift_start,
            shiftEnd: item.shift_end,
            workRegime: item.work_regime,
            shiftReferenceDate: item.shift_reference_date,
            ovIdInProgress: item.ov_id_in_progress,
            signatureImagePath: item.signature_image_path,
            signatureImageName: item.signature_image_name
        })) as User[];
    },

    async getDepartments(): Promise<Department[]> {
        const { data, error } = await supabase
            .from('cfg_departments')
            .select(`*`);

        if (error) {
            console.error('Error fetching departments:', error);
            throw error;
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            companyId: item.company_id.toString(),
            name: item.description,
            code: item.code,
            status: item.is_available ? 'active' : 'inactive',
            parentId: item.parent_id?.toString(),
            companyName: item.cfg_companies?.description || 'Desconhecida'
        })) as Department[];
    },

    async getDepartmentById(id: string): Promise<Department | null> {
        if (!id) return null;
        const { data, error } = await supabase
            .from('cfg_departments')
            .select('*')
            .eq('id', id)
            .maybeSingle();
        if (error) {
            console.error('Error fetching department by id:', error);
            return null;
        }
        if (!data) return null;
        return {
            id: data.id.toString(),
            companyId: data.company_id.toString(),
            name: data.description,
            code: data.code,
            status: data.is_available ? 'active' : 'inactive',
            parentId: data.parent_id?.toString()
        } as Department;
    },

    async getTeamById(id: string): Promise<Team | null> {
        if (!id) return null;
        const { data, error } = await supabase
            .from('cfg_teams')
            .select('*')
            .eq('id', id)
            .maybeSingle();
        if (error) {
            console.error('Error fetching team by id:', error);
            return null;
        }
        if (!data) return null;
        return {
            id: data.id.toString(),
            departmentId: data.department_id?.toString(),
            parentId: data.parent_id?.toString(),
            name: data.description,
            code: data.code,
            status: data.is_available ? 'active' : 'inactive',
            sortOrder: data.sort_order ?? undefined,
            companyId: data.company_id?.toString(),
            isEvaluable: data.is_evaluable ?? true
        } as Team;
    },

    async getDepartmentsByCompany(companyId: string): Promise<Department[]> {
        const { data, error } = await supabase
            .from('cfg_departments')
            .select('*')
            .eq('company_id', companyId);

        if (error) {
            console.error('Error fetching departments by company:', error);
            throw error;
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            companyId: item.company_id.toString(),
            name: item.description,
            code: item.code,
            status: item.is_available ? 'active' : 'inactive',
            parentId: item.parent_id?.toString()
        })) as Department[];
    },

    /**
     * `cfg_departments.clients_ids` do departamento — escopo de cliente do
     * usuário logado (Fase 1D do plano de escopos por cliente).
     * Departamento sem vínculo (NULL) devolve lista vazia = sem escopo.
     */
    async getDepartmentClientsIds(departmentId: string): Promise<string[]> {
        if (!departmentId) return [];

        const { data, error } = await supabase
            .from('cfg_departments')
            .select('clients_ids')
            .eq('id', departmentId)
            .maybeSingle();

        if (error) {
            console.error('Error fetching department clients_ids:', error);
            throw error;
        }

        const ids = data?.clients_ids;
        if (!Array.isArray(ids)) return [];

        return ids
            .filter((id: any) => id !== null && id !== undefined && id !== '')
            .map(String);
    },

    async createDepartment(department: Partial<Department>): Promise<Department> {
        const dbData = {
            company_id: department.companyId,
            description: department.name,
            code: department.code,
            is_available: department.status === 'active',
            parent_id: department.parentId || null
        };

        const { data, error } = await supabase
            .from('cfg_departments')
            .insert(dbData)
            .select()
            .single();

        if (error) throw error;

        return {
            ...department,
            id: data.id.toString()
        } as Department;
    },

    async updateDepartment(id: string, department: Partial<Department>): Promise<Department> {
        const dbData = {
            description: department.name,
            code: department.code,
            is_available: department.status === 'active',
            parent_id: department.parentId || null
        };

        const { data, error } = await supabase
            .from('cfg_departments')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        return {
            ...department,
            id: data.id.toString()
        } as Department;
    },

    async deleteDepartment(id: string): Promise<void> {
        const { error } = await supabase
            .from('cfg_departments')
            .delete()
            .eq('id', id);

        if (error) throw error;
    },

    async getTeams(companyId?: string, departmentId?: string): Promise<Team[]> {
        let query = supabase.from('cfg_teams').select('*').eq('is_available', 'true');
        if (companyId) query = query.eq('company_id', companyId);
        if (departmentId) query = query.eq('department_id', departmentId);

        const { data, error } = await query.order('sort_order', { ascending: true }).order('description');
        if (error) { console.error('Error fetching teams:', error); return []; }

        return (data || []).map((item: any) => ({
            id: item.id.toString(),
            departmentId: item.department_id?.toString(),
            parentId: item.parent_id?.toString(),
            name: item.description,
            code: item.code,
            status: item.is_available ? 'active' : 'inactive',
            sortOrder: item.sort_order ?? undefined,
            companyId: item.company_id?.toString(),
            isEvaluable: item.is_evaluable ?? true
        })) as Team[];
    },

    async getTeamsByDepartment(departmentId: string): Promise<Team[]> {
        const { data, error } = await supabase
            .from('cfg_teams')
            .select('*')
            .eq('department_id', departmentId)
            .eq('is_available', true)
            .order('sort_order', { ascending: true })
            .order('description');

        if (error) {
            console.error('Error fetching teams by department:', error);
            throw error;
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            departmentId: item.department_id.toString(),
            parentId: item.parent_id?.toString(),
            name: item.description,
            code: item.code,
            status: item.is_available ? 'active' : 'inactive',
            sortOrder: item.sort_order ?? undefined,
            isEvaluable: item.is_evaluable ?? true
        })) as Team[];
    },

    /**
     * Turno (shift_start/shift_end) do líder de cada equipe informada.
     * Usado na base de cálculo de ociosidade das equipes (aba OCIOSIDADE):
     * o getTeamLeader existente não retorna os campos de turno.
     * Sem líder com turno cadastrado, o consumidor aplica o default 08:00–18:00.
     */
    async getTeamLeadersShifts(teamIds: string[]): Promise<Array<{ teamId: string; shiftStart: string; shiftEnd: string }>> {
        const numericIds = teamIds.map(Number).filter(id => Number.isInteger(id) && id > 0);
        if (numericIds.length === 0) return [];

        const { data, error } = await supabase
            .from('users')
            .select('team_id, shift_start, shift_end')
            .eq('is_team_leader', true)
            .in('team_id', numericIds)
            .order('id', { ascending: true });

        if (error) {
            console.error('Error fetching team leaders shifts:', error);
            return [];
        }

        const seen = new Set<string>();
        const result: Array<{ teamId: string; shiftStart: string; shiftEnd: string }> = [];
        for (const row of data || []) {
            const teamId = row.team_id?.toString();
            if (!teamId || seen.has(teamId)) continue;
            seen.add(teamId);
            result.push({
                teamId,
                shiftStart: row.shift_start || '',
                shiftEnd: row.shift_end || ''
            });
        }
        return result;
    },

    async createTeam(team: Partial<Team>): Promise<Team> {
        let companyId = team.companyId;

        // If companyId is missing but departmentId is present, fetch it from department
        if (!companyId && team.departmentId) {
            const { data: dept } = await supabase
                .from('cfg_departments')
                .select('company_id')
                .eq('id', team.departmentId)
                .single();
            if (dept) companyId = dept.company_id.toString();
        }

        // Get next sort_order for this department
        let nextSortOrder = 0;
        if (team.departmentId) {
            const { data: existingTeams } = await supabase
                .from('cfg_teams')
                .select('sort_order')
                .eq('department_id', team.departmentId)
                .order('sort_order', { ascending: false })
                .limit(1);
            
            if (existingTeams && existingTeams.length > 0 && existingTeams[0].sort_order != null) {
                nextSortOrder = existingTeams[0].sort_order + 1;
            }
        }

        const dbData = {
            department_id: team.departmentId,
            company_id: companyId,
            description: team.name,
            code: team.code,
            is_available: true,
            sort_order: nextSortOrder,
            is_evaluable: team.isEvaluable ?? true,
            users_total: 0
        };

        const { data, error } = await supabase
            .from('cfg_teams')
            .insert(dbData)
            .select()
            .single();

        if (error) throw error;

        return {
            ...team,
            id: data.id.toString()
        } as Team;
    },

    async updateTeam(id: string, team: Omit<Partial<Team>, 'parentId'> & { parentId?: string | null }): Promise<Team> {
        const dbData: Record<string, any> = {};
        if (team.name !== undefined) dbData.description = team.name;
        if (team.code !== undefined) dbData.code = team.code;
        if (team.status !== undefined) dbData.is_available = team.status === 'active';
        if (team.parentId !== undefined) dbData.parent_id = team.parentId || null;
        if (team.departmentId !== undefined) dbData.department_id = team.departmentId;
        if (team.sortOrder !== undefined) dbData.sort_order = team.sortOrder;
        if (team.isEvaluable !== undefined) dbData.is_evaluable = team.isEvaluable;

        const { data, error } = await supabase
            .from('cfg_teams')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        return {
            ...team,
            ...(team.parentId === null ? { parentId: undefined } : {}),
            id: data.id.toString()
        } as Team;
    },

    async deleteTeam(id: string): Promise<void> {
        const { count, error: membersError } = await supabase
            .from('users')
            .select('id', { count: 'exact', head: true })
            .eq('team_id', id);

        if (membersError) {
            console.error('Error checking team members before deletion:', membersError);
            throw membersError;
        }

        if (count && count > 0) {
            throw new Error('Não é possível excluir uma equipe que possui usuários associados.');
        }

        const { error } = await supabase
            .from('cfg_teams')
            .delete()
            .eq('id', id);

        if (error) throw error;
    },

    async updateTeamOrders(updates: { id: string; sortOrder: number }[]): Promise<void> {
        const promises = updates.map(({ id, sortOrder }) =>
            supabase
                .from('cfg_teams')
                .update({ sort_order: sortOrder })
                .eq('id', id)
        );

        const results = await Promise.all(promises);
        const errors = results.filter(r => r.error);
        if (errors.length > 0) {
            console.error('Error updating team orders:', errors);
            throw errors[0].error;
        }
    },

    async getUsersByCompany(companyId: string): Promise<User[]> {
        const { data, error } = await supabase
            .from('users')
            .select(`
                *,
                cfg_users_statuses (
                     id,
                     description
                ),
                cfg_profiles (
                    description
                ),
                cfg_teams!inner (
                    description,
                    company_id
                )
            `)
            .eq('cfg_teams.company_id', companyId)
            .order('name_full');

        if (error) {
            console.error('Error fetching users by company:', error);
            throw error;
        }

        // Posição atual vem de users_tracker (fora do Realtime de users).
        await applyTrackerPositions(data || []);

        return data.map((item: any) => ({
            id: item.id.toString(),
            uuid: item.uuid,
            email: item.email,
            latitude: item.latitude,
            longitude: item.longitude,
            trackerHeartbeatAt: item.tracker_heartbeat_at,
            trackerAccuracy: item.tracker_accuracy != null ? Number(item.tracker_accuracy) : undefined,
            nameFull: item.name_full,
            nameShort: item.name_short,
            statusId: item.status_id,
            statusName: item.cfg_users_statuses?.description || 'Desconhecido',
            profileId: item.profile_id?.toString(),
            profileName: item.cfg_profiles?.description,
            mobile: item.mobile,
            mobileMask: item.mobile_mask,
            phone: item.phone,

            // Avatar logic
            avatarUrl: item.img_file_name
                ? getPublicImageUrl(item.img_file_path, item.img_file_name, { width: 400, height: 400, resize: 'cover' })
                : undefined,

            companyId: item.cfg_teams?.company_id?.toString(),
            name: item.name_full,
            createdAt: item.created_at,
            teamId: item.team_id?.toString(),
            teamName: item.cfg_teams?.description,
            vehicleId: item.vehicle_id?.toString(),
            isTeamLeader: item.is_team_leader,
            isAvailable: item.is_available,
            shiftStart: item.shift_start,
            shiftEnd: item.shift_end,
            workRegime: item.work_regime,
            shiftReferenceDate: item.shift_reference_date,
            ovIdInProgress: item.ov_id_in_progress
        })) as User[];
    },

    async getUsersByProfile(profileId: string, companyId: string): Promise<User[]> {
        const { data, error } = await supabase
            .from('users')
            .select(`
                *,
                cfg_users_statuses (
                     id,
                     description
                ),
                cfg_profiles (
                    description
                ),
                cfg_teams!inner (
                    description,
                    company_id
                )
            `)
            .eq('profile_id', profileId)
            .eq('cfg_teams.company_id', companyId)
            .order('name_full');

        if (error) {
            console.error('Error fetching users by profile:', error);
            throw error;
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            uuid: item.uuid,
            email: item.email,
            nameFull: item.name_full,
            nameShort: item.name_short,
            statusId: item.status_id,
            statusName: item.cfg_users_statuses?.description || 'Desconhecido',
            profileId: item.profile_id?.toString(),
            profileName: item.cfg_profiles?.description,
            avatarUrl: item.img_file_name
                ? getPublicImageUrl(item.img_file_path, item.img_file_name, { width: 70, height: 70, resize: 'cover' })
                : undefined,
            companyId: item.cfg_teams?.company_id?.toString(),
            teamId: item.team_id?.toString(),
            teamName: item.cfg_teams?.description,
            name: item.name_full
        })) as User[];
    },

    async getTeamsByCompany(companyId: string): Promise<Team[]> {
        const { data, error } = await supabase
            .from('cfg_teams')
            .select('*')
            .eq('company_id', companyId)
            .order('sort_order', { ascending: true })
            .order('description');

        if (error) {
            console.error('Error fetching teams by company:', error);
            throw error;
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            departmentId: item.department_id.toString(),
            parentId: item.parent_id?.toString(),
            name: item.description,
            code: item.code,
            status: item.is_available ? 'active' : 'inactive',
            sortOrder: item.sort_order ?? undefined,
            isEvaluable: item.is_evaluable ?? true
        })) as Team[];
    },

    async getTeamMembers(teamId: string): Promise<User[]> {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('team_id', teamId);

        if (error) {
            console.error('Error fetching team members:', error);
            throw error;
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            uuid: item.uuid,
            nameFull: item.name_full,
            nameShort: item.name_short,
            email: item.email,
            avatarUrl: item.img_file_name
                ? getPublicImageUrl(item.img_file_path, item.img_file_name, { width: 400, height: 400, resize: 'cover' })
                : undefined,
            isAvailable: item.is_available,
            isTeamLeader: item.is_team_leader,
            ovIdInProgress: item.ov_id_in_progress
        })) as User[];
    },

    async searchUsers(query: string, companyId: string, excludeTeamId?: string): Promise<User[]> {
        let queryBuilder = supabase
            .from('users')
            .select(`
                *,
                cfg_teams!inner (
                    company_id
                )       
            `)
            .eq('cfg_teams.company_id', companyId)
            .ilike('name_full', `%${query}%`)
            .order('name_full');

        if (excludeTeamId) {
            queryBuilder = queryBuilder.neq('team_id', excludeTeamId);
        }

        const { data, error } = await queryBuilder;

        if (error) {
            console.error('Error searching users:', error);
            throw error;
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            uuid: item.uuid,
            nameFull: item.name_full,
            nameShort: item.name_short,
            email: item.email,
            avatarUrl: item.img_file_name
                ? getPublicImageUrl(item.img_file_path, item.img_file_name, { width: 400, height: 400, resize: 'cover' })
                : undefined,
            teamId: item.team_id?.toString(),
            isAvailable: item.is_available,
            shiftStart: item.shift_start,
            shiftEnd: item.shift_end,
            workRegime: item.work_regime,
            shiftReferenceDate: item.shift_reference_date,
            ovIdInProgress: item.ov_id_in_progress
        })) as User[];
    },

    async searchVehicles(query: string, companyId?: string, limit: number = 50): Promise<Vehicle[]> {
        let q = supabase
            .from('v_vehicles')
            .select('*')
            .eq('is_available', 'true');

        if (query && query.trim()) {
            q = q.or(`description.ilike.%${query.trim()}%,plates.ilike.%${query.trim()}%`);
        }

        if (companyId) {
            const numericCompanyId = parseInt(companyId, 10);
            q = q.eq('company_id', Number.isFinite(numericCompanyId) ? numericCompanyId : companyId);
        }

        q = q.limit(limit);

        const { data, error } = await q;

        if (error) {
            console.error('Error searching vehicles:', error);
            throw error;
        }

        return (data || []).map((item: any) => ({
            id: item.id.toString(),
            description: item.description,
            plates: item.plates,
            model: item.model,
            brand: item.brand,
            color: item.color,
            year: item.year,
            isAvailable: item.is_available,
            companyId: item.company_id?.toString() || undefined
        })) as Vehicle[];
    },

    async getVehicle(id: string): Promise<Vehicle | null> {
        const { data, error } = await supabase
            .from('vehicles')
            .select('*')
            .eq('id', id)
            .single();

        if (error) {
            console.error('Error fetching vehicle:', error);
            return null;
        }

        return {
            id: data.id.toString(),
            description: data.description,
            plates: data.plates,
            model: data.model,
            brand: data.brand,
            color: data.color,
            year: data.year,
            isAvailable: data.is_available,
            companyId: data.company_id?.toString() || undefined
        } as Vehicle;
    },

    /**
     * Company (nome + logo) dos veículos informados — usada para exibir o
     * avatar da empresa nos cards de apuração/contratos. A company é a do
     * veículo (vehicles.company_id), nunca a do usuário logado.
     */
    async getVehiclesCompaniesInfo(vehicleIds: string[]): Promise<VehicleCompanyInfo[]> {
        const ids = [...new Set((vehicleIds || []).filter(Boolean))]
            .map(id => parseInt(String(id), 10))
            .filter(id => Number.isFinite(id));
        if (ids.length === 0) return [];

        const { data: vehicles, error } = await supabase
            .from('vehicles')
            .select('id, company_id')
            .in('id', ids);

        if (error) {
            console.error('Error fetching vehicles companies:', error);
            return [];
        }

        const companyIds = [...new Set(
            (vehicles || []).map(v => v.company_id).filter(Boolean)
        )];

        const companiesById = new Map<number, { name?: string; logoUrl?: string }>();
        if (companyIds.length > 0) {
            const { data: companies, error: compError } = await supabase
                .from('v_companies')
                .select('id, description, img_file_path, img_file_name')
                .in('id', companyIds);

            if (compError) {
                console.error('Error fetching companies for vehicles:', compError);
            } else {
                for (const c of companies || []) {
                    companiesById.set(c.id, {
                        name: c.description || undefined,
                        logoUrl: getPublicImageUrl(c.img_file_path, c.img_file_name, {
                            width: 200, height: 200, resize: 'contain'
                        }) || undefined
                    });
                }
            }
        }

        return (vehicles || []).map(v => {
            const info = v.company_id ? companiesById.get(v.company_id) : undefined;
            return {
                vehicleId: v.id.toString(),
                companyId: v.company_id?.toString() || undefined,
                companyName: info?.name,
                companyLogoUrl: info?.logoUrl
            };
        });
    },

    async updateUserVehicle(userId: string, vehicleId: string | null): Promise<void> {
        const { error } = await supabase
            .from('users')
            .update({ vehicle_id: vehicleId ? parseInt(vehicleId) : null })
            .eq('uuid', userId);

        if (error) {
            console.error('Error updating user vehicle:', error);
            throw error;
        }
    },

    /**
     * "Empresta" o usuário para a equipe do líder. team_id_previous guarda SEMPRE a
     * equipe de CASA (um nível só): se ele já estava emprestado, a origem não é
     * sobrescrita (X → Y → Z volta direto para X); se está voltando para a própria
     * equipe de origem, a origem é apagada (voltou para casa).
     */
    async addUserToTeam(userId: string, newTeamId: string): Promise<void> {
        const { data: user, error: fetchError } = await supabase
            .from('users')
            .select('team_id, team_id_previous')
            .eq('uuid', userId)
            .single();

        if (fetchError) throw fetchError;

        const targetTeamId = parseInt(newTeamId);
        const homeTeamId = user.team_id_previous ?? user.team_id;
        const teamIdPrevious = homeTeamId === targetTeamId ? null : homeTeamId;

        const { error: updateError } = await supabase
            .from('users')
            .update({
                team_id_previous: teamIdPrevious,
                team_id: targetTeamId
            })
            .eq('uuid', userId);

        if (updateError) throw updateError;
    },

    /**
     * Remove o membro da equipe atual DEVOLVENDO-O à equipe de origem (team_id_previous,
     * gravada por addUserToTeam). Todo usuário precisa ter equipe, então:
     *   - sem equipe de origem → erro code 'NO_ORIGIN_TEAM' (só admin transfere, em Departamentos);
     *   - com visita em andamento → erro code 'MEMBER_IN_VISIT'.
     * O banco confere as mesmas regras (migration 20261120).
     */
    async removeUserFromTeam(userId: string): Promise<void> {
        const { data: user, error: fetchError } = await supabase
            .from('users')
            .select('team_id, team_id_previous, is_ov_in_progress, ov_id_in_progress')
            .eq('uuid', userId)
            .single();

        if (fetchError) throw fetchError;

        if (user.is_ov_in_progress || Number(user.ov_id_in_progress || 0) > 0) {
            throw Object.assign(new Error('O membro está com uma visita em andamento.'), { code: 'MEMBER_IN_VISIT' });
        }

        const previousTeamId = user.team_id_previous;
        if (previousTeamId == null || previousTeamId === user.team_id) {
            throw Object.assign(new Error('O membro não tem equipe de origem para onde voltar.'), { code: 'NO_ORIGIN_TEAM' });
        }
        const teamId = previousTeamId;
        const { data: updatedUser, error } = await supabase
            .from('users')
            .update({ team_id: teamId, team_id_previous: null })
            .eq('uuid', userId)
            .select('uuid, team_id')
            .maybeSingle();

        if (error) throw error;
        if (!updatedUser || updatedUser.team_id === user.team_id) {
            throw new Error('The team membership could not be removed.');
        }
    },

    /**
     * Transferência DEFINITIVA (admin, Departamentos): a equipe nova vira a de casa e a
     * origem de empréstimo é apagada. Todo usuário precisa ter equipe — sem destino, recusa.
     */
    async updateUserTeam(userId: string, teamId: string | null): Promise<void> {
        if (!teamId) throw new Error('Todo usuário precisa estar em uma equipe: informe a equipe de destino.');
        const { error } = await supabase
            .from('users')
            .update({ team_id: parseInt(teamId), team_id_previous: null })
            .eq('uuid', userId);

        if (error) {
            console.error('Error updating user team:', error);
            throw error;
        }
    },

    async createUser(user: Partial<User>, password: string): Promise<void> {
        // Todo usuário precisa estar em uma equipe (também conferido no banco, 20261120).
        if (!user.teamId) throw new Error('Selecione a equipe do usuário.');

        // O login é criado no banco, só por administrador (20261261). Não usa
        // auth.signUp: o cadastro público do GoTrue fica fechado.
        const { data: newUuid, error: authError } = await supabase.rpc('fc_admin_create_auth_user', {
            p_email: user.email!,
            p_password: password,
            p_name: user.nameFull ?? null,
        });

        if (authError) throw new Error(authError.message);
        if (!newUuid) throw new Error("Usuário não criado no Auth");
        const authData = { user: { id: newUuid as string } };

        const updateData = {
            name_full: user.nameFull,
            name_short: user.nameShort,
            mobile: user.mobile,
            team_id: (user.teamId && user.teamId !== '') ? parseInt(user.teamId) : null,
            company_id: (user.companyId && user.companyId !== '') ? parseInt(user.companyId) : null,
            profile_id: (user.profileId && user.profileId !== '') ? parseInt(user.profileId) : null,
            status_id: 1,
            img_file_path: 'settings/images',
            img_file_name: 'noImageUser.png',
            shift_start: user.shiftStart || '08:00:00',
            shift_end: user.shiftEnd || '18:00:00',
            work_regime: user.workRegime || 'SEG_SEX',
            shift_reference_date: user.shiftReferenceDate || null
        };

        const mobileClean = user.mobile?.replace(/\D/g, '') || '';
        if (mobileClean.length >= 10 && mobileClean.length <= 11) {
            (updateData as any).mobile_full = '55' + mobileClean;
            (updateData as any).mobile_mask = user.phone || user.mobile || null;
            (updateData as any).mobile_whatsapp = ('55' + mobileClean).slice(0, 4) + ('55' + mobileClean).slice(5) + '@s.whatsapp.net';
        }

        const { error: updateError } = await supabase
            .from('users')
            .update(updateData)
            .eq('uuid', authData.user.id);

        if (updateError) {
            console.error("Error updating user profile", updateError);
            throw updateError;
        }

        // Notify all super admins about the new user registration (fire-and-forget)
        try {
            const now = new Date().toISOString();

            // Fetch the newly created user's internal id
            const { data: newUserRow } = await supabase
                .from('users')
                .select('id')
                .eq('uuid', authData.user.id)
                .single();

            // Fetch company name for the notification body
            const companyId = user.companyId ? parseInt(user.companyId) : null;
            let companyName = '';
            if (companyId) {
                const { data: companyRow } = await supabase
                    .from('cfg_companies')
                    .select('description')
                    .eq('id', companyId)
                    .single();
                companyName = companyRow?.description || '';
            }

            // Fetch all super admins
            const { data: superAdmins } = await supabase
                .from('users')
                .select('id')
                .eq('is_admin_super', true);

            if (superAdmins && superAdmins.length > 0) {
                const notifications = superAdmins.map((admin: { id: number }) => ({
                    user_id_to: admin.id,
                    user_id_from: newUserRow?.id ?? null,
                    title: 'Novo usuário cadastrado',
                    body: `${user.nameFull || user.email} foi cadastrado${companyName ? ` na empresa ${companyName}` : ''}.`,
                    type: 'new_user',
                    created_at: now,
                    is_read: false,
                    company_id: companyId
                }));

                const { error: notifError } = await supabase
                    .from('users_notifications')
                    .insert(notifications);

                if (notifError) {
                    console.error('Error sending new user notifications:', notifError);
                }
            }
        } catch (notifErr) {
            console.error('Error in new user notification flow:', notifErr);
        }
    },

    async getCurrentUser(options?: { force?: boolean }): Promise<User | null> {
        if (!options?.force) {
            if (currentUserCache && Date.now() - currentUserCache.at < CURRENT_USER_TTL_MS) {
                return currentUserCache.user;
            }
            if (currentUserPromise) return currentUserPromise;
        }

        const generation = currentUserGeneration;
        // Modo offline: sem rede, devolve o perfil guardado da sessão salva.
        const request = resolveCurrentUserOffline<User>(async () => {
            try {
                const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();

                if (authError || !authUser) {
                    if (authError) {
                        const status = authError.status;
                        const isNetworkError = !status || status === 0 || 
                                               authError.message?.toLowerCase().includes('fetch') ||
                                               authError.message?.toLowerCase().includes('network') ||
                                               authError.message?.toLowerCase().includes('timeout') ||
                                               authError.message?.toLowerCase().includes('load failed') ||
                                               authError.message?.toLowerCase().includes('connection');

                        if (isNetworkError) {
                            console.warn('[getCurrentUser] Erro de rede/conexão detectado durante a validação da sessão. Ignorando signOut e propagando o erro:', authError);
                            throw authError; 
                        }

                        console.warn('[getCurrentUser] Erro de autenticação (sessão pode estar expirada):', authError);
                    }
                    return null;
                }

                const { data, error } = await supabase
                    .from('users')
                    .select(`
                        *,
                        cfg_users_statuses (
                             id,
                             description
                        ),
                        cfg_profiles!left (
                            description
                        ),
                        cfg_teams!left (
                            description,
                            company_id,
                            department_id,
                            is_evaluable
                        )
                    `)
                    .eq('uuid', authUser.id)
                    .single();

                if (error) {
                    if (error.code !== 'PGRST116') {
                        console.error('Error fetching current user:', error);
                    }
                    return null;
                }

                await applyTrackerPositions([data]);

                let company: any = null;
                const teamCompanyId = data.cfg_teams?.company_id;

                if (teamCompanyId) {
                    const { data: companyData } = await supabase
                        .from('cfg_companies')
                        .select('id, description, img_file_path, img_file_name')
                        .eq('id', teamCompanyId)
                        .single();
                    company = companyData;
                }

                let permissions: Permission[] = [];
                if (data.profile_id) {
                    const { data: permsData, error: permsError } = await supabase
                        .rpc('fc_get_user_permissions', { p_user_id: data.id });

                    if (!permsError && permsData) {
                        permissions = permsData.map((item: any) => ({
                            id: '',
                            profileId: data.profile_id.toString(),
                            routeId: item.route_id?.toString(),
                            routeKey: item.route_key,
                            routePath: item.route_path,
                            routeDescription: item.route_description,
                            canView: item.can_view,
                            canCreate: item.can_create,
                            canEdit: !!item.can_edit,
                            canDelete: !!item.can_delete,
                            canSearch: item.can_search !== undefined ? !!item.can_search : true
                        }));
                    }
                }

                return {
                    id: data.id.toString(),
                    uuid: data.uuid,
                    email: data.email,
                    nameFull: data.name_full,
                    nameShort: data.name_short,
                    mobile: data.mobile,
                    mobileMask: data.mobile_mask,
                    phone: data.phone,
                    statusId: data.status_id,
                    statusName: data.cfg_users_statuses?.description || 'Desconhecido',
                    profileId: data.profile_id?.toString(),
                    profileName: data.cfg_profiles?.description,
                    avatarUrl: data.img_file_name
                        ? getPublicImageUrl(data.img_file_path, data.img_file_name, { width: 400, height: 400, resize: 'cover' })
                        : undefined,

                    companyId: teamCompanyId?.toString(),
                    companyName: company?.description,
                    companyLogoUrl: company
                        ? getPublicImageUrl(company.img_file_path, company.img_file_name, { width: 400, height: 400, resize: 'contain' })
                        : undefined,
                    teamId: data.team_id?.toString(),
                    teamName: data.cfg_teams?.description,
                    departmentId: data.cfg_teams?.department_id?.toString(),
                    teamIsEvaluable: data.cfg_teams?.is_evaluable !== false,
                    isAdminSuper: data.is_admin_super,
                    isAdmin: data.is_admin,
                    notificationsAmount: data.notifications_amount || 0,
                    createdAt: data.created_at,
                    vehicleId: data.vehicle_id?.toString(),
                    isTeamLeader: data.is_team_leader,
                    isAvailable: data.is_available,
                    isOvInProgress: data.is_ov_in_progress,
                    ovIdInProgress: data.ov_id_in_progress?.toString(),
                    oIdInProgress: data.o_id_in_progress?.toString(),
                    opIdInProgress: data.op_id_in_progress?.toString(),
                    ovIdInProgressMask: data.ov_id_in_progress_mask,
                    ovInProgressLeaderId: data.ov_in_progress_leader_id,
                    oContractIdInProgress: data.o_contract_id_in_progress,
                    oTypeIdInProgress: data.o_type_id_in_progress,
                    oTypeSubIdInProgress: data.o_type_sub_id_in_progress,
                    oPlanIdInProgress: data.o_plan_id_in_progress,
                    oAssetTagIdInProgress: data.o_asset_tag_id_in_progress,
                    oUnitIdInProgress: data.o_unit_id_in_progress,
                    oSystemIdInProgress: data.o_system_id_in_progress,
                    oSystemParentIdInProgress: data.o_system_parent_id_in_progress,
                    oUnitTypeIdInProgress: data.o_unit_type_id_in_progress,
                    oUnitTypeParentIdInProgress: data.o_unit_type_parent_id_in_progress,
                    oObjectIdInProgress: data.o_object_id_in_progress,
                    ovIdInProgressBigInt: data.ov_id_in_progress,
                    oIdInProgressBigInt: data.o_id_in_progress,
                    opIdInProgressBigInt: data.op_id_in_progress,
                    isLoggedOutWithVisit: data.is_logged_out_with_visit,
                    latitude: data.latitude,
                    longitude: data.longitude,
                    shiftStart: data.shift_start,
                    shiftEnd: data.shift_end,
                    workRegime: data.work_regime,
                    shiftReferenceDate: data.shift_reference_date,
                    trackerIntervalSeconds: data.tracker_interval_seconds ?? null,
                    signatureImagePath: data.signature_image_path,
                    signatureImageName: data.signature_image_name,
                    permissions: permissions
                } as User;
            } catch (error) {
                throw error;
            }
        });

        currentUserPromise = request;
        request
            .then(user => {
                if (generation !== currentUserGeneration) return;
                currentUserCache = user ? { user, at: Date.now() } : null;
            })
            .catch(() => {
                if (generation === currentUserGeneration) currentUserCache = null;
            })
            .finally(() => {
                if (currentUserPromise === request) currentUserPromise = null;
            });

        return request;
    },

    async updateProfile(userUuid: string, user: Partial<User>, onProgress?: (progress: number) => void): Promise<void> {
        const mobileClean = user.mobile?.replace(/\D/g, '') || '';
        let mobileFull: string | null = null;
        let mobileMask: string | null = null;
        let mobileWhatsapp: string | null = null;

        if (mobileClean.length >= 10 && mobileClean.length <= 11) {
            mobileFull = '55' + mobileClean;
            mobileMask = user.phone || user.mobile || null;
            mobileWhatsapp = mobileFull.slice(0, 4) + mobileFull.slice(5) + '@s.whatsapp.net';
        }

        const updateData: any = {
            name_full: user.nameFull,
            name_short: user.nameShort,
            mobile: user.mobile,
            phone: user.phone,
            profile_id: (user.profileId && user.profileId !== '') ? parseInt(user.profileId) : undefined,
            team_id: (user.teamId && user.teamId !== '') ? parseInt(user.teamId) : undefined,
            company_id: (user.companyId && user.companyId !== '') ? parseInt(user.companyId) : undefined,
            shift_start: user.shiftStart,
            shift_end: user.shiftEnd,
            work_regime: user.workRegime,
            shift_reference_date: user.shiftReferenceDate
        };

        if (mobileFull) updateData.mobile_full = mobileFull;
        if (mobileMask) updateData.mobile_mask = mobileMask;
        if (mobileWhatsapp) updateData.mobile_whatsapp = mobileWhatsapp;

        if (user.statusId !== undefined) {
            updateData.status_id = user.statusId;
        }

        if (user.isTeamLeader !== undefined) {
            updateData.is_team_leader = user.isTeamLeader;
        }

        if (user.companyJobId !== undefined) {
            updateData.company_job_id = user.companyJobId ? parseInt(user.companyJobId) : null;
        }

        const { error: updateError } = await supabase
            .from('users')
            .update(updateData)
            .eq('uuid', userUuid);

        if (updateError) throw updateError;

        if (user.email) {
            const { data: { user: authUser } } = await supabase.auth.getUser();
            if (authUser && authUser.id === userUuid) {
                const { error: emailError } = await supabase.auth.updateUser({ email: user.email });
                if (emailError) throw emailError;
            } else {
                const { error: dbEmailError } = await supabase
                    .from('users')
                    .update({ email: user.email })
                    .eq('uuid', userUuid);
                if (dbEmailError) throw dbEmailError;
            }
        }

        if (user.avatarUrl && user.avatarUrl.startsWith('data:')) {
            try {
                const { data: dbUser, error: fetchError } = await supabase
                    .from('users')
                    .select('id, img_file_path, img_file_name')
                    .eq('uuid', userUuid)
                    .single();

                if (fetchError || !dbUser) throw new Error("Usuário não encontrado para upload de imagem");

                const userId = dbUser.id;
                const oldPath = dbUser.img_file_path;
                const oldName = dbUser.img_file_name;
                const oldFullFile = (oldPath && oldName) ? `${oldPath}/${oldName}` : null;

                const res = await fetch(user.avatarUrl);
                const blob = await res.blob();

                const { path, filename } = await usersService.uploadUserAvatar(userId, blob, onProgress);

                const { data: updatedRows, error: dbUpdateError } = await supabase
                    .from('users')
                    .update({
                        img_file_path: path,
                        img_file_name: filename,
                        // Marcação da etapa 3: sem ela o gatilho zera para "não verificada".
                        ...(user.avatarFaceVerified === true ? {
                            img_face_verified: true,
                            img_face_verified_at: new Date().toISOString(),
                            img_face_reason: 'ok',
                        } : {}),
                    })
                    .eq('id', userId)
                    .select('id');

                if (dbUpdateError) throw dbUpdateError;
                // UPDATE que não casa nenhuma linha (política de acesso/RLS) não dá erro no
                // Supabase: a foto subia, a tela dizia "sucesso" e o avatar continuava o antigo.
                if (!updatedRows || updatedRows.length === 0) {
                    throw new Error('A foto foi enviada, mas o cadastro do usuário não foi atualizado (sem permissão para gravar).');
                }

                if (oldFullFile && !oldFullFile.includes('settings/images')) {
                    try {
                        const { r2Service } = await import('../media/r2Service');
                        await r2Service.deleteFile(oldFullFile);
                    } catch (delError) {
                        console.warn("Could not delete old avatar from R2:", delError);
                    }
                }
            } catch (err) {
                console.error("Failed to process profile image update", err);
                throw err;
            }
        }

        if (user.signatureImageDataUrl && user.signatureImageDataUrl.startsWith('data:')) {
            try {
                const { data: dbUser, error: fetchError } = await supabase
                    .from('users')
                    .select('id, signature_image_path, signature_image_name')
                    .eq('uuid', userUuid)
                    .single();

                if (fetchError || !dbUser) throw new Error("Usuário não encontrado para upload de assinatura");

                const userId = dbUser.id;
                const oldPath = dbUser.signature_image_path;
                const oldName = dbUser.signature_image_name;
                const oldFullFile = (oldPath && oldName) ? `${oldPath}/${oldName}` : null;

                const res = await fetch(user.signatureImageDataUrl);
                const blob = await res.blob();

                const { path, filename } = await usersService.uploadUserSignature(userId, blob, onProgress);

                const { error: dbUpdateError } = await supabase
                    .from('users')
                    .update({
                        signature_image_path: path,
                        signature_image_name: filename
                    })
                    .eq('id', userId);

                if (dbUpdateError) throw dbUpdateError;

                if (oldFullFile) {
                    try {
                        await r2Service.deleteFile(oldFullFile);
                    } catch (delError) {
                        console.warn("Could not delete old signature from R2:", delError);
                    }
                }
            } catch (err) {
                console.error("Failed to process signature image update", err);
                throw err;
            }
        }
    },

    async updatePhoneNumber(userUuid: string, mobile: string, phone?: string): Promise<void> {
        const mobileClean = mobile.replace(/\D/g, '') || '';
        const updateData: Record<string, any> = {
            mobile: mobileClean,
            phone: phone || mobile,
        };

        if (mobileClean.length >= 10 && mobileClean.length <= 11) {
            const mobileFull = '55' + mobileClean;
            updateData.mobile_full = mobileFull;
            updateData.mobile_mask = phone || mobile;
            updateData.mobile_whatsapp = mobileFull.slice(0, 4) + mobileFull.slice(5) + '@s.whatsapp.net';
        }

        const { error } = await supabase
            .from('users')
            .update(updateData)
            .eq('uuid', userUuid);

        if (error) throw error;
    },

    async updateUserStatus(userId: string, statusId: number): Promise<string> {
        const { error } = await supabase
            .from('users')
            .update({ status_id: statusId })
            .eq('id', userId);

        if (error) {
            console.error('Error updating user status:', error);
            throw error;
        }

        const { data: statusData } = await supabase
            .from('cfg_users_statuses')
            .select('description')
            .eq('id', statusId)
            .single();

        return statusData?.description || 'Desconhecido';
    },

    async getUserStatuses(): Promise<UserStatus[]> {
        const { data, error } = await supabase
            .from('cfg_users_statuses')
            .select('*')
            .order('description');
            
        if (error) {
            console.error('Error fetching user statuses:', error);
            throw error;
        }
        
        return data as UserStatus[];
    },

    async updateUserAvailability(userId: string, isAvailable: boolean, ovIdInProgress: string | null | undefined): Promise<void> {
        const parsedOvId = ovIdInProgress ? Number(ovIdInProgress) : null;
        const payload: { is_available: boolean; ov_id_in_progress: number | null } = {
            is_available: isAvailable,
            ov_id_in_progress: Number.isInteger(parsedOvId) && parsedOvId! > 0 ? parsedOvId : null
        };

        const { error } = await supabase
            .from('users')
            .update(payload)
            .eq('id', userId);

        if (error) {
            console.error('Error updating user availability:', error);
            throw error;
        }
    },
    
    async getTeamLeader(teamId: string): Promise<User | null> {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('team_id', teamId)
            .eq('is_team_leader', true)
            .limit(1)
            .maybeSingle();
            
        if (error) {
            console.error('Error fetching team leader:', error);
            return null;
        }
        
        if (!data) return null;
        
        return {
            id: data.id.toString(),
            uuid: data.uuid,
            nameFull: data.name_full,
            email: data.email
        } as User;
    },

    async setTeamLeader(userId: string, isLeader: boolean): Promise<void> {
        const { error } = await supabase
            .from('users')
            .update({ is_team_leader: isLeader })
            .eq('id', userId);

        if (error) {
            console.error('Error updating team leader status:', error);
            throw error;
        }
    },

    /** Resultado da revisão da foto de perfil (Ajustes → Usuários → Revisar fotos). */
    async recordProfileFaceCheck(userId: string, verified: boolean, reason: string): Promise<void> {
        const { error } = await supabase
            .from('users')
            .update({
                img_face_verified: verified,
                img_face_verified_at: new Date().toISOString(),
                img_face_reason: reason,
            })
            .eq('id', parseInt(userId, 10));
        if (error) throw error;
    },

    async uploadUserAvatar(userId: string, file: File | Blob, onProgress?: (progress: number) => void): Promise<{ path: string, filename: string }> {
        const fileName = `avatar_${Date.now()}.webp`;
        const folderPath = `users/${userId}/avatar`;
        const fullPath = `${folderPath}/${fileName}`;

        try {
            const result = await r2Service.uploadImageWithVariants(file, fullPath, onProgress, {
                maxDimension: 512,
                quality: 0.80,
            });
            return { path: folderPath, filename: result.filename };
        } catch (uploadError) {
            console.error('❌ Error uploading user avatar to R2:', uploadError);
            throw uploadError;
        }
    },

    async uploadUserSignature(userId: string, file: File | Blob, onProgress?: (progress: number) => void): Promise<{ path: string, filename: string }> {
        // Assinaturas são PNGs com fundo TRANSPARENTE. Converter para JPEG/WebP
        // com perda de alpha pinta o fundo de preto e o perfil exibe um
        // retângulo sólido (preto no tema claro / branco no tema escuro).
        const compressed = await compressPng(file, 1200);
        const uploadFile = compressed instanceof File
            ? compressed
            : new File([compressed], `signature_${Date.now()}.png`, { type: 'image/png' });
        const fileName = `signature_${Date.now()}.png`;
        const folderPath = `users/${userId}/signature`;
        const fullPath = `${folderPath}/${fileName}`;

        try {
            await r2Service.uploadFile(uploadFile as any, fullPath, onProgress);
            return { path: folderPath, filename: fileName };
        } catch (uploadError) {
            console.error('❌ Error uploading user signature to R2:', uploadError);
            throw uploadError;
        }
    },

    async updateUserSignature(userUuid: string, signatureImagePath: string, signatureImageName: string): Promise<void> {
        const { error } = await supabase
            .from('users')
            .update({
                signature_image_path: signatureImagePath,
                signature_image_name: signatureImageName
            })
            .eq('uuid', userUuid);

        if (error) throw error;
    },

    async deleteUserSignature(userUuid: string): Promise<void> {
        const { data: dbUser, error: fetchError } = await supabase
            .from('users')
            .select('id, signature_image_path, signature_image_name')
            .eq('uuid', userUuid)
            .single();

        if (fetchError || !dbUser) throw new Error("Usuário não encontrado");

        const oldPath = dbUser.signature_image_path;
        const oldName = dbUser.signature_image_name;
        const oldFullFile = (oldPath && oldName) ? `${oldPath}/${oldName}` : null;

        const { data: updateData, error } = await supabase
            .from('users')
            .update({
                signature_image_path: null,
                signature_image_name: null
            })
            .eq('uuid', userUuid)
            .select('id');

        if (error) throw error;
        if (!updateData || updateData.length === 0) throw new Error("Nenhum registro foi atualizado. Verifique as permissões de acesso.");

        if (oldFullFile) {
            try {
                await r2Service.deleteFile(oldFullFile);
            } catch (delError) {
                console.warn("Could not delete old signature from R2:", delError);
            }
        }
    },

    /** Quem está com o app aberto: o app avisa a cada 3 min (updateLastOnline), então 7 min toleram um aviso perdido. */
    async getOnlineUserIds(): Promise<string[]> {
        // last_online_at é hora local de São Paulo, sem fuso.
        const since = getBrazilDateTimeInputValue(new Date(Date.now() - 7 * 60_000));
        const { data, error } = await supabase
            .from('users_tracker')
            .select('user_id')
            .gte('last_online_at', since);
        if (error) throw error;
        return (data || []).map((row: { user_id: number }) => String(row.user_id));
    },

    async updateLastOnline(userId: string): Promise<void> {
        try {
            // Grava em users_tracker (fora do Realtime) via RPC; antes era UPDATE em
            // users, que disparava evento para todos os inscritos (migration 20261240).
            // A função identifica o usuário pela sessão; userId fica por compatibilidade.
            void userId;
            const { error } = await supabase.rpc('fn_users_report_online');
            if (error) console.warn('Error updating last_online:', error.message);
        } catch (error) {
            console.error('Error updating last_online:', error);
        }
    },

    async updateUserLocation(
        userId: string,
        latitude: number,
        longitude: number,
        accuracy: number | null = null
    ): Promise<void> {
        try {
            // users_tracker via RPC (não dispara o Realtime de users).
            await reportSessionLocation(userId, latitude, longitude, accuracy);
        } catch (error) {
            console.error('[usersService] Exception updating user location:', error);
        }
    },

    async signIn(email: string, password: string): Promise<void> {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        // Clear is_logged_out_with_visit flag on login
        if (data.user) {
            await supabase
                .from('users')
                .update({ is_logged_out_with_visit: false })
                .eq('uuid', data.user.id);

            try {
                const { data: existingUser } = await supabase
                    .from('users')
                    .select('uuid, mobile')
                    .eq('email', email)
                    .single();

                if (existingUser && existingUser.uuid !== data.user.id) {
                    const { error: updateError } = await supabase
                        .from('users')
                        .update({ uuid: data.user.id })
                        .eq('email', email);

                    if (updateError) {
                        console.error('Error syncing UUID:', updateError);
                    }
                }
            } catch (syncError) {
                console.error('Failed to sync user UUID:', syncError);
            }
        }
    },

    /**
     * Entra na conta de um usuário (super admin apenas). O banco confere quem chama
     * e gera uma senha temporária; o login é feito em um cliente à parte e a senha
     * original volta em seguida, antes de trocar de sessão. Assim ela não depende
     * de como o admin sai depois (botão, "Sair" ou fechando o app).
     * @param targetUserId ID do usuário a ser impersonado
     */
    async impersonateUser(targetUserId: string): Promise<void> {
        // Carregado antes: nada pode falhar entre gerar a senha e o bloco que a restaura.
        const { createClient } = await import('@supabase/supabase-js');

        const { data, error } = await supabase.rpc('generate_impersonation_link', {
            p_target_user_id: Number(targetUserId),
        });

        if (error) {
            console.error('[usersService] Error impersonating user:', error);
            throw new Error(error.message);
        }

        if (!data?.uuid) {
            throw new Error('Resposta inválida do servidor de impersonação');
        }

        let session: { access_token: string; refresh_token: string } | null = null;
        let restoreError: { message: string } | null = null;
        try {
            if (!data.email || !data.password) {
                throw new Error('Resposta inválida do servidor de impersonação');
            }
            const tempSupabase = createClient(
                import.meta.env.VITE_SUPABASE_URL,
                import.meta.env.VITE_SUPABASE_ANON_KEY,
                {
                    auth: {
                        persistSession: false,
                        autoRefreshToken: false,
                        detectSessionInUrl: false,
                        storageKey: 'siges-impersonation'
                    }
                }
            );
            const { data: signInData, error: signInError } = await tempSupabase.auth.signInWithPassword({
                email: data.email,
                password: data.password,
            });
            if (signInError) {
                throw new Error('Falha ao entrar na conta: ' + signInError.message);
            }
            session = signInData.session;
        } finally {
            // Ainda na sessão do admin: a função exige super admin.
            ({ error: restoreError } = await supabase.rpc('restore_original_password', {
                p_user_uuid: data.uuid,
            }));
            if (restoreError) {
                console.error('[usersService] Error restoring password:', restoreError);
            }
        }

        if (restoreError) {
            throw new Error('A senha original não foi restaurada. Tente entrar novamente neste usuário.');
        }
        if (!session) {
            throw new Error('Falha ao entrar na conta');
        }

        const { error: sessionError } = await supabase.auth.setSession({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
        });
        if (sessionError) {
            throw new Error('Falha ao entrar na conta: ' + sessionError.message);
        }
        invalidateCurrentUserCache();
    },

    /**
     * Sai de uma sessão impersonada e volta para a sessão do super admin.
     * @param adminAccessToken Token JWT do super admin (salvo antes da impersonação)
     * @param adminRefreshToken Token de refresh do super admin
     */
    async exitImpersonation(adminAccessToken: string, adminRefreshToken: string): Promise<void> {
        const { error } = await supabase.auth.setSession({
            access_token: adminAccessToken,
            refresh_token: adminRefreshToken,
        });

        if (error) {
            console.error('[usersService] Error restoring admin session:', error);
            throw new Error('Erro ao restaurar sessão do admin');
        }

        invalidateCurrentUserCache();
    },

    subscribeToAuthChanges(callback: (event: string, session: any) => void) {
        return supabase.auth.onAuthStateChange((event, session) => {
            callback(event, session);
        });
    },

    async signOut(userUuid?: string, hasActiveVisit?: boolean): Promise<void> {
        try {
            if (userUuid) {
                const updatePayload: Record<string, any> = {};

                // Only set unavailable if user has no active visit
                if (!hasActiveVisit) {
                    updatePayload.is_available = false;
                }

                // Flag user as logged out with active visit for WhatsApp reminder
                if (hasActiveVisit) {
                    updatePayload.is_logged_out_with_visit = true;
                }

                if (Object.keys(updatePayload).length > 0) {
                    const { error: updateError } = await supabase
                        .from('users')
                        .update(updatePayload)
                        .eq('uuid', userUuid);
                    if (updateError) console.warn('Warning: could not update user state on sign out:', updateError);
                }
            }

            const { error } = await supabase.auth.signOut();
            if (error) console.error('Error signing out from Supabase:', error);
        } catch (e) {
            console.error('Unexpected error during sign out:', e);
        } finally {
            // Modo offline: perfil, cache e pacotes de campo não ficam no aparelho.
            await clearOfflineData();
            const savedCompanyId = localStorage.getItem('last_company_id');
            // O tema é preferência do dispositivo, não da sessão — preserva na limpeza
            const savedTheme = localStorage.getItem('app_theme');
            localStorage.clear();
            if (savedCompanyId) {
                localStorage.setItem('last_company_id', savedCompanyId);
            }
            if (savedTheme) {
                localStorage.setItem('app_theme', savedTheme);
            }
            // Raiz: no navegador é a landing (página inicial do site); no app e no desktop, o login.
            window.location.href = '/';
        }
    },

    async resetPassword(email: string): Promise<void> {
        // On native (Capacitor), redirect to a web page that redirects to siges:// deep link.
        // On web, redirect to the app itself.
        const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
        const redirectBase = import.meta.env.VITE_DEEP_LINK_REDIRECT_URL || `${window.location.origin}`;
        const redirectTo = isNative
            ? `${redirectBase}/deep-link-redirect.html`
            : `${window.location.origin}/`;
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo,
        });
        if (error) throw error;
    },

    async updatePassword(password: string): Promise<void> {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
    },

    async getActiveUsers(): Promise<User[]> {
        const { data, error } = await supabase
            .from('users')
            .select('id, name_short, is_available, is_ov_in_progress, img_file_path, img_file_name, team_id, ov_id_in_progress')
            .eq('is_ov_in_progress', true)
            .order('name_short');

        if (error) {
            console.error('Error fetching active users:', error);
            return [];
        }

        return data.map((item: any) => ({
            id: item.id.toString(),
            nameShort: item.name_short,
            isAvailable: item.is_available,
            isOvInProgress: item.is_ov_in_progress,
            ovIdInProgress: item.ov_id_in_progress,
            teamId: item.team_id?.toString(),
            avatarUrl: item.img_file_name
                ? getPublicImageUrl(item.img_file_path, item.img_file_name, { width: 100, height: 100, resize: 'cover' })
                : undefined,
        })) as User[];
    },

    async getUserPermissions(userId: string): Promise<Permission[]> {
        const { data, error } = await supabase
            .rpc('fc_get_user_permissions', { p_user_id: parseInt(userId) });

        if (error) {
            console.error('Error fetching user permissions:', error);
            return [];
        }

        return data.map((item: any) => ({
            id: '0',
            profileId: '0',
            routeId: item.route_id.toString(),
            routeKey: item.route_key,
            routePath: item.route_path,
            routeDescription: item.route_description,
            canView: !!item.can_view,
            canCreate: !!item.can_create,
            canEdit: !!item.can_edit,
            canDelete: !!item.can_delete,
            canSearch: !!item.can_search
        })) as Permission[];
    },

    async getProfilePermissions(profileId: string): Promise<Permission[]> {
        const { data, error } = await supabase
            .rpc('fc_get_profile_permissions', { p_profile_id: parseInt(profileId) });

        if (error) {
            console.error('Error fetching profile permissions:', error);
            return [];
        }

        return data.map((item: any) => ({
            id: item.permission_id?.toString() || '0',
            profileId: profileId,
            routeId: item.route_id.toString(),
            routeKey: item.route_key,
            routePath: item.route_path,
            routeDescription: item.route_description,
            canView: !!item.can_view,
            canCreate: !!item.can_create,
            canEdit: !!item.can_edit,
            canDelete: !!item.can_delete,
            canSearch: item.can_search !== undefined ? !!item.can_search : true
        })) as Permission[];
    },

    async updateProfilePermissions(profileId: string, permissions: any[]): Promise<void> {
        const routesJson = permissions.map(p => ({
            route_id: parseInt(p.routeId),
            can_view: !!p.canView,
            can_create: !!p.canCreate,
            can_edit: !!p.canEdit,
            can_delete: !!p.canDelete,
            can_search: p.canSearch !== undefined ? !!p.canSearch : true
        }));

        const { error } = await supabase
            .rpc('fc_update_profile_routes', {
                p_profile_id: parseInt(profileId),
                p_routes: routesJson
            });

        if (error) {
            console.error('Error updating profile permissions:', error);
            throw error;
        }
    },

    async copyProfilePermissions(sourceProfileId: string, targetProfileId: string): Promise<Permission[]> {
        const sourcePermissions = await usersService.getProfilePermissions(sourceProfileId);

        const remapped = sourcePermissions.map(p => ({
            ...p,
            id: '0',
            profileId: targetProfileId
        }));

        await usersService.updateProfilePermissions(targetProfileId, remapped);

        return remapped;
    },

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
    }
};

// Gravações que mudam o usuário logado (ou podem mudar): invalida o cache de
// getCurrentUser antes e depois. updateLastOnline/updateUserLocation ficam de
// fora (frequentes e não alteram os campos usados pelo app).
for (const method of [
    'addUserToTeam', 'removeUserFromTeam', 'createUser', 'deleteUserSignature',
    'setTeamLeader', 'signIn', 'signOut', 'updatePhoneNumber', 'updateProfile',
    'updateUserAvailability', 'updateUserSignature', 'updateUserStatus',
    'updateUserTeam', 'updateUserVehicle',
] as const) {
    const original = (usersService as any)[method];
    if (typeof original !== 'function') continue;
    (usersService as any)[method] = async function (this: unknown, ...args: unknown[]) {
        invalidateCurrentUserCache();
        try {
            return await original.apply(this, args);
        } finally {
            invalidateCurrentUserCache();
        }
    };
}
