/**
 * O banco recusa inativar quem está em visita (trg_users_access_guard_visit):
 * mostra o motivo. Qualquer outro erro mantém a mensagem geral da tela.
 */
export const userStatusErrorMessage = (e: unknown, fallback: string): string => {
    const { code, message } = (e ?? {}) as { code?: string; message?: string };
    return code === '23514' && message?.includes('visita em andamento') ? message : fallback;
};
