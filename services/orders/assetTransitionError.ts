/**
 * Erro devolvido pela RPC flow_order_visit_asset_transition_v1 (success: false).
 * Fica num arquivo sem dependências para a tela poder testar `instanceof`
 * sem carregar o visitsService (Supabase, R2...).
 * code: 'conflict'/'stale' = o relatório mudou de etapa (recarregar);
 * undefined = erro técnico do servidor.
 */
export class AssetTransitionError extends Error {
    code: 'conflict' | 'forbidden' | 'invalid' | 'stale' | undefined;
    constructor(message: string, code?: 'conflict' | 'forbidden' | 'invalid' | 'stale') {
        super(message);
        this.name = 'AssetTransitionError';
        this.code = code;
    }
}
