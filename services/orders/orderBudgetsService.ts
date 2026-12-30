import type { OrderBudget, OrderBudgetFields, OrderBudgetFinalSource, OrderBudgetOverview, OrderBudgetValues } from '../../types';
import { titleFromFileName } from '../../utils/unitDocuments';
import { supabase } from '../core/supabase';
import { r2Service } from '../media/r2Service';

/**
 * Orçamentos da OS. O app só grava rascunho; empresa, situação e valores finais
 * são definidos no banco (gatilhos e funções fn_order_budget_*).
 * Spec: docs/superpowers/specs/2026-12-17-orcamentos-os-design.md
 */

const BUDGETS = 'orders_budgets';
const DOCUMENTS = 'orders_budgets_documents';

/** O que o envio de anexo precisa saber do orçamento. */
export type OrderBudgetRef = Pick<OrderBudget, 'id' | 'orderId' | 'companyId'>;

/** Decisão de aprovar. Com `source: 'initial'` os valores finais são os iniciais (o banco garante). */
/** Orçamento final incluído/editado durante a análise. */
export interface OrderBudgetFinalProposal {
    final: OrderBudgetValues;
    /** Documentos novos. */
    files: File[];
    /** Anexos 'final' a remover. */
    removeDocumentIds: string[];
}

export interface OrderBudgetApproval {
    source: OrderBudgetFinalSource;
    final: OrderBudgetValues;
    comments: string;
    /** Documentos do novo orçamento (obrigatório com `source: 'new'`). */
    files: File[];
}

const SELECT = `*, cfg_companies(description), ${DOCUMENTS}(*), `
    + `submitted:users!${BUDGETS}_submitted_user_id_fkey(name_short), `
    + `decided:users!${BUDGETS}_decided_user_id_fkey(name_short), `
    + `cancelled:users!${BUDGETS}_cancelled_user_id_fkey(name_short)`;

const columns = (fields: OrderBudgetFields) => ({
    description: fields.description.trim(),
    number: fields.number.trim() || null,
    budget_date: fields.budgetDate,
    expires_at: fields.expiresAt || null,
    notes: fields.notes.trim() || null,
    initial_services: fields.initial.services,
    initial_materials: fields.initial.materials,
    initial_vehicles: fields.initial.vehicles,
});

const toBudget = (row: any): OrderBudget => ({
    id: String(row.id),
    orderId: String(row.order_id),
    companyId: String(row.company_id),
    companyDescription: row.cfg_companies?.description ?? '',
    description: row.description,
    number: row.number ?? '',
    budgetDate: row.budget_date,
    expiresAt: row.expires_at,
    notes: row.notes ?? '',
    status: row.status,
    initial: {
        services: Number(row.initial_services),
        materials: Number(row.initial_materials),
        vehicles: Number(row.initial_vehicles),
    },
    // Em análise, o final pode já ter sido proposto (fn_order_budget_propose_final).
    final: row.final_services != null ? {
        services: Number(row.final_services),
        materials: Number(row.final_materials),
        vehicles: Number(row.final_vehicles),
    } : null,
    finalSource: row.status === 'approved' ? (row.final_source ?? 'initial') : null,
    finalProposedAt: row.final_proposed_at ?? undefined,
    finalNotifiedAt: row.final_notified_at ?? undefined,
    decisionComments: row.decision_comments ?? '',
    submittedAt: row.submitted_at ?? undefined,
    submittedBy: row.submitted?.name_short ?? undefined,
    decidedAt: row.decided_at ?? undefined,
    decidedBy: row.decided?.name_short ?? undefined,
    cancelComments: row.cancel_comments ?? '',
    cancelledAt: row.cancelled_at ?? undefined,
    cancelledBy: row.cancelled?.name_short ?? undefined,
    documents: (row[DOCUMENTS] ?? []).filter((doc: any) => !doc.is_deleted).map((doc: any) => ({
        id: String(doc.id),
        title: doc.title,
        filePath: doc.file_path,
        fileName: doc.file_name,
        originalFileName: doc.original_file_name,
        fileSizeBytes: Number(doc.file_size_bytes),
        stage: doc.stage === 'final' ? 'final' : 'initial',
    })),
});

/** UPDATE barrado pela RLS volta sem erro e sem linhas: precisa virar erro. */
const updateRow = async (table: string, id: string, values: Record<string, unknown>): Promise<void> => {
    const { data, error } = await supabase.from(table).update(values).eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Nada foi alterado: o orçamento já foi enviado ou você não tem permissão.');
};

/** Envia o arquivo ao R2, na pasta do orçamento. O registro é gravado por quem chama. */
const uploadBudgetFile = async (budget: OrderBudgetRef, file: File, onProgress?: (progress: number) => void) => {
    const folder = `companies/${budget.companyId}/orders/${budget.orderId}/budgets/${budget.id}`;
    const extension = file.name.split('.').pop()!.toLowerCase();
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}.${extension}`;
    await r2Service.uploadFile(file, `${folder}/${fileName}`, onProgress);
    return {
        title: titleFromFileName(file.name) || file.name.slice(0, 200),
        file_path: folder,
        file_name: fileName,
        original_file_name: file.name,
        file_size_bytes: file.size,
    };
};

const callFunction = async (name: string, args: Record<string, unknown>): Promise<void> => {
    const { error } = await supabase.rpc(name, args);
    if (error) throw error;
};

export const orderBudgetsService = {
    async getOrderBudgets(orderId: string): Promise<OrderBudget[]> {
        const { data, error } = await supabase.from(BUDGETS).select(SELECT)
            .eq('order_id', orderId)
            .eq('is_deleted', false)
            .order('id', { ascending: false });
        if (error) throw error;
        return (data ?? []).map(toBudget);
    },

    /**
     * Enviados de todas as OSs que a RLS libera (aba Orçamentos de Gestão).
     * Contrato em consulta à parte: orders não tem FK para contracts.
     */
    async getOrderBudgetsOverview(): Promise<OrderBudgetOverview[]> {
        const { data, error } = await supabase.from(BUDGETS)
            .select(`${SELECT}, orders(id, order_mask, contract_id)`)
            .eq('is_deleted', false)
            .order('id', { ascending: false });
        if (error) throw error;
        const rows = data ?? [];
        const contractIds = [...new Set(rows.map((row: any) => row.orders?.contract_id).filter(Boolean))];
        const contracts = new Map<string, string>();
        if (contractIds.length) {
            // Sem acesso ao contrato a tela mostra só o número: não é motivo para falhar.
            const { data: list } = await supabase.from('contracts').select('id, description, code').in('id', contractIds);
            for (const c of list ?? []) contracts.set(String(c.id), c.description || c.code || '');
        }
        // Códigos do selo da OS (tipo, subtipo, finalidade, prioridade); sem acesso, o selo sai só com o número.
        const orderIds = [...new Set(rows.map((row: any) => row.order_id).filter(Boolean))];
        const seals = new Map<string, any>();
        if (orderIds.length) {
            const { data: list } = await supabase.from('v_orders')
                .select('id, type_code, type_sub_code, object_code, priority_code').in('id', orderIds);
            for (const o of list ?? []) seals.set(String(o.id), o);
        }
        return rows.map((row: any) => {
            const contractId = row.orders?.contract_id ? String(row.orders.contract_id) : null;
            const seal = seals.get(String(row.order_id));
            return {
                ...toBudget(row),
                orderTypeCode: seal?.type_code ?? '',
                orderTypeSubCode: seal?.type_sub_code ?? '',
                orderObjectCode: seal?.object_code ?? '',
                orderPriorityCode: seal?.priority_code ?? '',
                orderMask: row.orders?.order_mask ?? '',
                contractId,
                contractDescription: contractId ? contracts.get(contractId) || `Contrato ${contractId}` : 'Sem contrato',
            };
        });
    },

    /**
     * Empresa que o banco gravará no orçamento: a prestadora da OS.
     * `null` quando a OS ainda não tem prestadora (o banco recusa o orçamento).
     */
    async getOrderBudgetCompany(orderId: string): Promise<{ id: string; name: string } | null> {
        const { data, error } = await supabase.from('orders').select('provider_company_id').eq('id', orderId).single();
        if (error) throw error;
        const companyId = data?.provider_company_id;
        if (!companyId) return null;
        const { data: company, error: companyError } = await supabase.from('cfg_companies')
            .select('description').eq('id', companyId).single();
        if (companyError) throw companyError;
        return { id: String(companyId), name: company?.description ?? '' };
    },

    async createOrderBudget(orderId: string, fields: OrderBudgetFields): Promise<OrderBudgetRef> {
        const { data, error } = await supabase.from(BUDGETS)
            .insert({ order_id: Number(orderId), ...columns(fields) })
            .select('id, order_id, company_id')
            .single();
        if (error) throw error;
        return { id: String(data.id), orderId: String(data.order_id), companyId: String(data.company_id) };
    },

    async updateOrderBudget(id: string, fields: OrderBudgetFields): Promise<void> {
        await updateRow(BUDGETS, id, columns(fields));
    },

    /**
     * Exclui o orçamento e move os anexos dele para a lixeira do R2 (o worker só
     * aceita depois que o orçamento está excluído: migration 20261282). Se a
     * lixeira falhar, a exclusão vale do mesmo jeito; os arquivos ficam no bucket.
     */
    async deleteOrderBudget(id: string): Promise<void> {
        // Caminhos lidos antes: excluído, o orçamento (e seus anexos) some da leitura.
        const { data: documents, error: documentsError } = await supabase
            .from(DOCUMENTS).select('file_path, file_name').eq('budget_id', id);
        if (documentsError) console.error('[OrderBudgets] Falha ao ler os anexos antes de excluir', documentsError);

        await updateRow(BUDGETS, id, { is_deleted: true });

        const paths = ((documents ?? []) as { file_path: string; file_name: string }[]).map(doc => `${doc.file_path}/${doc.file_name}`);
        if (paths.length === 0) return;
        try {
            await r2Service.trashFiles(paths);
        } catch (trashError) {
            console.error('[OrderBudgets] Orçamento excluído, mas os anexos não foram para a lixeira', trashError);
        }
    },

    /**
     * Envia o arquivo e grava o registro. Se a gravação falhar, o arquivo fica
     * no armazenamento: anexos de orçamento não podem ser apagados.
     */
    async uploadOrderBudgetDocument(budget: OrderBudgetRef, file: File, onProgress?: (progress: number) => void): Promise<void> {
        const uploaded = await uploadBudgetFile(budget, file, onProgress);
        const { error } = await supabase.from(DOCUMENTS).insert({ budget_id: Number(budget.id), ...uploaded });
        if (error) throw error;
    },

    async deleteOrderBudgetDocument(id: string): Promise<void> {
        await updateRow(DOCUMENTS, id, { is_deleted: true });
    },

    /** Rascunho → em análise. Trava valores, dados e anexos. */
    async submitOrderBudget(id: string): Promise<void> {
        await callFunction('fn_order_budget_submit', { p_budget_id: Number(id) });
    },

    /**
     * Com novo orçamento, envia os arquivos ao R2 e a função grava os registros e a
     * decisão juntos. Se a função falhar, os arquivos ficam no R2 sem registro.
     */
    async approveOrderBudget(
        budget: OrderBudgetRef,
        approval: OrderBudgetApproval,
        onProgress?: (done: number, total: number, percent: number) => void,
    ): Promise<void> {
        const files = approval.source === 'new' ? approval.files : [];
        const documents = [];
        for (const [index, file] of files.entries()) {
            const { file_path: _folder, ...doc } = await uploadBudgetFile(budget, file,
                percent => onProgress?.(index, files.length, percent));
            documents.push(doc);
        }
        await callFunction('fn_order_budget_approve', {
            p_budget_id: Number(budget.id),
            p_source: approval.source,
            p_services: approval.final.services,
            p_materials: approval.final.materials,
            p_vehicles: approval.final.vehicles,
            p_comments: approval.comments,
            p_documents: documents,
        });
    },

    /** Em análise ou rejeitado: inclui ou edita o orçamento final (valores e documentos), sem decidir. */
    async proposeOrderBudgetFinal(
        budget: OrderBudgetRef,
        proposal: OrderBudgetFinalProposal,
        onProgress?: (done: number, total: number, percent: number) => void,
    ): Promise<void> {
        const documents = [];
        for (const [index, file] of proposal.files.entries()) {
            const { file_path: _folder, ...doc } = await uploadBudgetFile(budget, file,
                percent => onProgress?.(index, proposal.files.length, percent));
            documents.push(doc);
        }
        await callFunction('fn_order_budget_propose_final', {
            p_budget_id: Number(budget.id),
            p_services: proposal.final.services,
            p_materials: proposal.final.materials,
            p_vehicles: proposal.final.vehicles,
            p_documents: documents,
            p_remove_document_ids: proposal.removeDocumentIds.map(Number),
        });
    },

    /** Rejeitado com o orçamento final já corrigido → em análise. Notifica os gestores. */
    async resubmitOrderBudget(id: string): Promise<void> {
        await callFunction('fn_order_budget_resubmit', { p_budget_id: Number(id) });
    },

    /** Rejeitado → cancelado: definitivo. Notifica os gestores e quem criou. */
    async cancelOrderBudget(id: string, comments: string): Promise<void> {
        await callFunction('fn_order_budget_cancel', { p_budget_id: Number(id), p_comments: comments });
    },

    /** Avisa os gestores do contrato que o orçamento final foi incluído/alterado. Devolve quantos receberam. */
    async notifyOrderBudgetFinalChange(id: string): Promise<number> {
        const { data, error } = await supabase.rpc('fn_order_budget_notify_final_change', { p_budget_id: Number(id) });
        if (error) throw error;
        return Number(data ?? 0);
    },

    async rejectOrderBudget(id: string, comments: string): Promise<void> {
        await callFunction('fn_order_budget_reject', { p_budget_id: Number(id), p_comments: comments });
    },
};
