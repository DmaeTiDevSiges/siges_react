/**
 * Informes cuja mensagem de WhatsApp já saiu deste aparelho. Um reenvio (rede
 * instável) grava uma vez só no banco, mas não pode repetir a mensagem.
 */
const KEY = 'siges_availability_notices_v1';
const LIMIT = 200;
const memory = new Set<string>();

const stored = (): string[] => {
    try {
        const list = JSON.parse(globalThis.localStorage?.getItem(KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};

export const noticeAlreadySent = (uuid: string): boolean => memory.has(uuid) || stored().includes(uuid);

export const markNoticeSent = (uuid: string): void => {
    memory.add(uuid);
    try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify([...stored().filter(x => x !== uuid), uuid].slice(-LIMIT)));
    } catch {
        /* sem armazenamento: vale a memória */
    }
};
