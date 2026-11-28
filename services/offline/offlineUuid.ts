/**
 * Leitura do UUID offline das operações guardadas na fila (sem dependências —
 * usado também nos testes). Coluna no banco: offline_uuid (migration 20261125;
 * antes client_uuid).
 */

/**
 * UUID de uma operação guardada na fila. APKs anteriores gravavam a chave
 * `clientUuid`; os novos, `offlineUuid` — a fila do aparelho pode ter os dois.
 */
export const offlineUuidOf = (opts: unknown): string | undefined => {
    const o = (opts || {}) as { offlineUuid?: unknown; clientUuid?: unknown };
    const v = o.offlineUuid ?? o.clientUuid;
    return typeof v === 'string' && v ? v : undefined;
};

/** Idem para o veículo do líder no "Iniciar visita". */
export const vehicleOfflineUuidOf = (opts: unknown): string | undefined => {
    const o = (opts || {}) as { vehicleOfflineUuid?: unknown; vehicleClientUuid?: unknown };
    const v = o.vehicleOfflineUuid ?? o.vehicleClientUuid;
    return typeof v === 'string' && v ? v : undefined;
};

/** UUID v4 de um registro criado no aparelho. */
export const newOfflineUuid = (): string => {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch {
        /* segue */
    }
    // v4 simples (Math.random) — só se crypto.randomUUID não existir.
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
};
