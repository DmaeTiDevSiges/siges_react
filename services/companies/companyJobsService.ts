import { supabase } from '../core/supabase';
import type { CompanyJob, VisitApprovalJobs } from '../../types';

const TABLE = 'cfg_companies_jobs';
/** Limite de linhas por resposta do Supabase. */
const PAGE = 1000;

const normalizeCode = (code: string) => code.trim().toUpperCase();
const asId = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

/** Erro do Supabase vira Error: as telas mostram `error.message`. */
const toError = (error: { code?: string; message: string }): Error =>
    new Error(error.code === '23505' ? 'Já existe um cargo com este código nesta empresa.' : error.message);

export const companyJobsService = {
    /** Todas as empresas, inclusive inativos (o histórico das visitas precisa deles). */
    async getCompanyJobs(): Promise<CompanyJob[]> {
        const { data, error } = await supabase
            .from(TABLE)
            .select('id, company_id, code, description, is_available, is_deleted')
            .order('code');
        if (error) throw toError(error);

        return (data || []).map((item: any) => ({
            id: String(item.id),
            companyId: String(item.company_id),
            code: item.code,
            description: item.description,
            isAvailable: !!item.is_available && !item.is_deleted,
        }));
    },

    async createCompanyJob(job: Omit<CompanyJob, 'id'>): Promise<void> {
        const { error } = await supabase.from(TABLE).insert({
            company_id: Number(job.companyId),
            code: normalizeCode(job.code),
            description: job.description.trim(),
            is_available: job.isAvailable,
        });
        if (error) throw toError(error);
    },

    async updateCompanyJob(id: string, patch: Partial<Pick<CompanyJob, 'code' | 'description' | 'isAvailable'>>): Promise<void> {
        const dbData: { code?: string; description?: string; is_available?: boolean } = {};
        if (patch.code !== undefined) dbData.code = normalizeCode(patch.code);
        if (patch.description !== undefined) dbData.description = patch.description.trim();
        if (patch.isAvailable !== undefined) dbData.is_available = patch.isAvailable;

        const { error } = await supabase.from(TABLE).update(dbData).eq('id', id);
        if (error) throw toError(error);
    },

    /** userId → jobId do cargo atual. */
    async getUserCompanyJobs(): Promise<Record<string, string>> {
        const result: Record<string, string> = {};
        for (let from = 0; ; from += PAGE) {
            const { data, error } = await supabase
                .from('users')
                .select('id, company_job_id')
                .not('company_job_id', 'is', null)
                .order('id')
                .range(from, from + PAGE - 1);
            if (error) throw toError(error);
            for (const row of (data || []) as any[]) result[String(row.id)] = String(row.company_job_id);
            if (!data || data.length < PAGE) return result;
        }
    },

    /** Cargos da época registrados em cada etapa do quadro de aprovações. */
    async getOrderVisitApprovalJobs(visitId: string): Promise<VisitApprovalJobs> {
        const { data, error } = await supabase
            .from('orders_visits')
            .select('ov_reported_company_job_id, ov_revised_company_job_id, ov_disapproved_company_job_id, ov_approved_company_job_id, ov_approved_filed_company_job_id')
            .eq('id', visitId)
            .single();
        if (error) throw toError(error);

        const row = (data || {}) as Record<string, unknown>;
        return {
            reported: asId(row.ov_reported_company_job_id),
            revised: asId(row.ov_revised_company_job_id),
            disapproved: asId(row.ov_disapproved_company_job_id),
            approved: asId(row.ov_approved_company_job_id),
            approvedFiled: asId(row.ov_approved_filed_company_job_id),
        };
    },
};
