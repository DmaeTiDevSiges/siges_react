import { supabase } from '../core/supabase';
import { isOnline } from '../offline/offlineConfig';

/** Motivos aceitos pelo banco (migration 20261304). */
export const CONTENT_REPORT_REASONS = [
    { id: 'OFFENSIVE', label: 'Ofensivo ou assédio' },
    { id: 'SEXUAL', label: 'Sexual' },
    { id: 'VIOLENCE', label: 'Violência ou ameaça' },
    { id: 'FALSE_INFO', label: 'Informação falsa ou perigosa' },
    { id: 'OTHER', label: 'Outro' },
] as const;

export type ContentReportReason = typeof CONTENT_REPORT_REASONS[number]['id'];

const send = async (fn: string, args: Record<string, unknown>): Promise<boolean> => {
    if (!isOnline()) throw new Error('Sem conexão. Conecte-se à internet para enviar a denúncia.');
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data === true;
};

export const contentReportService = {
    /** true = registrada; false = a pessoa já tinha denunciado. O banco copia o texto e o autor. */
    reportChatMessage(chatId: string, reason: ContentReportReason, comments?: string): Promise<boolean> {
        return send('fn_content_report_chat', {
            p_chat_id: Number(chatId), p_reason: reason, p_comments: comments?.trim() || null,
        });
    },

    /** A resposta da IA não é gravada no banco: o texto vai junto. */
    reportAiAnswer(visitId: string, content: string, reason: ContentReportReason, comments?: string): Promise<boolean> {
        return send('fn_content_report_ai', {
            p_ov_id: Number(visitId), p_content: content, p_reason: reason, p_comments: comments?.trim() || null,
        });
    },
};
