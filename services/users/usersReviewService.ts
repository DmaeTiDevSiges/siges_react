import { supabase } from '../core/supabase';
import { getPublicImageUrl } from '../media/imageUtils';
import type { WorkRegime } from '../../types';

/**
 * Revisão da equipe pelo administrador (migrations 20261292 e 20261293). As regras (empresa, visita em
 * andamento, o que falta para confirmar) ficam no banco; os erros já vêm com a mensagem pronta.
 */

export type ReviewMissing = 'TEAM' | 'REGIME' | 'REFERENCE' | 'SHIFT' | 'MOBILE' | 'VEHICLE';

export interface ReviewTeam {
    id: string;
    code: string;
    name: string;
    isAvailable: boolean;
}

export interface ReviewPerson {
    id: string;
    uuid: string;
    name: string;
    avatarUrl?: string;
    /** 1 = em análise, 2 = ativo, 3 = inativo. */
    statusId: number;
    isTeamLeader: boolean;
    isAdmin: boolean;
    isSelf: boolean;
    inVisit: boolean;
    teamId: string | null;
    /** Equipe de origem de quem está emprestado. */
    homeTeamId: string | null;
    homeTeamName: string | null;
    vehicleId: string | null;
    vehicleLabel: string | null;
    vehicleSharedWith: string[];
    hasNoVehicle: boolean;
    /** Dispensado da verificação do celular (nunca o líder). */
    hasNoMobile: boolean;
    mobile: string;
    workRegime: WorkRegime | null;
    shiftReferenceDate: string | null;
    shiftStart: string | null;
    shiftEnd: string | null;
    missing: ReviewMissing[];
    isConfirmed: boolean;
    confirmedAt: string | null;
    confirmedByName: string | null;
    /** Marca dos dados mostrados: o banco recusa a gravação se algo mudou desde então. Vazia = mudança sendo gravada. */
    version: string;
}

export interface ReviewBoard {
    teams: ReviewTeam[];
    people: ReviewPerson[];
}

export interface ReviewPersonInput {
    teamId: string;
    vehicleId: string | null;
    hasNoVehicle: boolean;
    hasNoMobile: boolean;
    workRegime: WorkRegime | null;
    shiftReferenceDate: string | null;
    shiftStart: string;
    shiftEnd: string;
}

export interface ReviewConfirmResult {
    userId: string;
    isConfirmed: boolean;
    missing: ReviewMissing[];
}

const call = async (fn: string, args: Record<string, unknown>): Promise<any> => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data;
};

const idOrNull = (value: number | null | undefined): string | null => value?.toString() ?? null;

export const usersReviewService = {
    async getBoard(companyId?: string): Promise<ReviewBoard> {
        const args = { p_company_id: companyId ? Number(companyId) : null };
        const [teams, people] = await Promise.all([call('fn_users_review_teams', args), call('fn_users_review_board', args)]);
        return {
            teams: (teams || []).map((t: any) => ({ id: String(t.team_id), code: t.code, name: t.name, isAvailable: t.is_available })),
            people: (people || []).map((p: any): ReviewPerson => ({
                id: String(p.user_id),
                uuid: p.user_uuid,
                name: p.name,
                avatarUrl: getPublicImageUrl(p.img_file_path, p.img_file_name || 'noImageUser.png', { width: 70, height: 70, resize: 'cover' }),
                statusId: p.status_id,
                isTeamLeader: p.is_team_leader,
                isAdmin: p.is_admin,
                isSelf: p.is_self,
                inVisit: p.in_visit,
                teamId: idOrNull(p.team_id),
                homeTeamId: idOrNull(p.home_team_id),
                homeTeamName: p.home_team_name,
                vehicleId: idOrNull(p.vehicle_id),
                vehicleLabel: p.vehicle_label || null,
                vehicleSharedWith: p.vehicle_shared_with || [],
                hasNoVehicle: p.has_no_vehicle,
                hasNoMobile: p.has_no_mobile,
                mobile: p.mobile || '',
                workRegime: p.work_regime,
                shiftReferenceDate: p.shift_reference_date,
                shiftStart: p.shift_start,
                shiftEnd: p.shift_end,
                missing: p.missing || [],
                isConfirmed: p.is_confirmed,
                confirmedAt: p.confirmed_at,
                confirmedByName: p.confirmed_by_name,
                version: p.version,
            })),
        };
    },

    /** Transferência definitiva. Para a equipe atual, torna definitivo um empréstimo. Devolve a versão nova. */
    async move(userId: string, teamId: string, version: string): Promise<string> {
        return call('fn_users_review_move', { p_user_id: Number(userId), p_team_id: Number(teamId), p_version: version });
    },

    /** Devolve a versão nova. */
    async save(userId: string, input: ReviewPersonInput, version: string): Promise<string> {
        return call('fn_users_review_save', {
            p_user_id: Number(userId),
            p_team_id: Number(input.teamId),
            p_vehicle_id: input.vehicleId ? Number(input.vehicleId) : null,
            p_has_no_vehicle: input.hasNoVehicle,
            p_work_regime: input.workRegime,
            p_shift_reference_date: input.shiftReferenceDate,
            p_shift_start: input.shiftStart || null,
            p_shift_end: input.shiftEnd || null,
            p_has_no_mobile: input.hasNoMobile,
            p_version: version,
        });
    },

    /** Confirma quem está completo; os demais voltam com o que falta. */
    async confirm(userIds: string[]): Promise<ReviewConfirmResult[]> {
        const rows = await call('fn_users_review_confirm', { p_user_ids: userIds.map(Number) });
        return (rows || []).map((r: any) => ({ userId: String(r.user_id), isConfirmed: r.is_confirmed, missing: r.missing || [] }));
    },

    /** Vazio = ativado e confirmado. Senão, o que falta, e nada mudou. */
    async activate(userId: string): Promise<ReviewMissing[]> {
        return (await call('fn_users_review_activate', { p_user_id: Number(userId) })) || [];
    },

    async inactivate(userId: string): Promise<void> {
        await call('fn_users_review_inactivate', { p_user_id: Number(userId) });
    },
};
