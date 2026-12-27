import { supabase } from '../core/supabase';
import { apiN8nService } from '../core/apiN8nService';
import { invalidateCurrentUserCache } from './usersService';

/**
 * Verificação do celular por código no WhatsApp (migration 20261291).
 * O código nasce no banco a pedido do n8n e nunca passa pelo app: aqui só circula
 * o identificador do pedido.
 */

const SEND_WEBHOOK = 'webhook/siges-mobile-verification';
const SEND_TIMEOUT_MS = 30000;

export type MobileCodeSendStatus = 'SENT' | 'NO_WHATSAPP' | 'FAILED';
export type MobileCodeResult = 'OK' | 'WRONG' | 'EXPIRED' | 'LOCKED';

export interface MobileVerificationStatus {
    isVerified: boolean;
    verifiedAt: string | null;
    /** A própria pessoa digitou o código (false = um administrador). */
    isSelf: boolean;
    /** Quem mais tem este número verificado; só vem para administradores. */
    sharedWith: string[];
    pendingRequestId: string | null;
    /** Número que recebeu o código pendente (só dígitos). */
    pendingMobile: string | null;
}

export const mobileVerificationService = {
    async getStatus(userId: string): Promise<MobileVerificationStatus> {
        const { data, error } = await supabase.rpc('fn_mobile_verification_status', { p_user_id: Number(userId) });
        if (error) throw new Error(error.message);
        const row = (data || [])[0];
        return {
            isVerified: row?.is_verified === true,
            verifiedAt: row?.verified_at ?? null,
            isSelf: row?.is_self === true,
            sharedWith: row?.shared_with ?? [],
            pendingRequestId: row?.pending_request_id ?? null,
            pendingMobile: row?.pending_mobile ?? null,
        };
    },

    /** Erros do banco (permissão, limite, número inválido) são lançados com a mensagem pronta. */
    async requestCode(userId: string, mobile: string): Promise<{ requestId: string; status: MobileCodeSendStatus }> {
        const { data, error } = await supabase.rpc('fn_mobile_verification_request', {
            p_user_id: Number(userId),
            p_mobile: mobile.replace(/\D/g, ''),
        });
        if (error) throw new Error(error.message);

        const requestId = String(data);
        try {
            const reply = await apiN8nService.triggerWebhook(SEND_WEBHOOK, { request_id: requestId }, SEND_TIMEOUT_MS);
            const status = reply?.status;
            return { requestId, status: status === 'SENT' || status === 'NO_WHATSAPP' ? status : 'FAILED' };
        } catch {
            return { requestId, status: 'FAILED' };
        }
    },

    async confirmCode(requestId: string, code: string): Promise<MobileCodeResult> {
        const { data, error } = await supabase.rpc('fn_mobile_verification_confirm', {
            p_request_id: requestId,
            p_code: code.replace(/\D/g, ''),
        });
        if (error) throw new Error(error.message);
        // O banco gravou o número novo: o cadastro em cache traria o antigo de volta à tela.
        if (data === 'OK') invalidateCurrentUserCache();
        return data as MobileCodeResult;
    },
};
