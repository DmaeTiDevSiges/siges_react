/**
 * Tabela de transições do relatório do ativo (orders_visits_assets.processing_id).
 * Espelha a RPC do servidor: serve só para decidir quais botões mostrar.
 * O servidor continua sendo a fonte da verdade.
 */

// Valores de OVA_PROCESSING (assetReportShared.tsx). Literais aqui para manter
// utils/ livre de dependências de React.
const DRAFT = 1;
const REPORTED = 2;
const REVIEWED = 3;
const REJECTED = 4;
const APPROVED = 5;

export type AssetReportAction = 'report' | 'revert_draft' | 'review' | 'reject' | 'approve' | 'reopen';

export interface AssetReportFlowContext {
    processingId: number;          // OVA_PROCESSING
    visitProcessingId: number;     // orders_visits.ov_processing_id
    isVisitFiled: boolean;
    isVisitApproved: boolean;
    isAssetFiled: boolean;
    isAdminSuper: boolean;
    isTeamLeader: boolean;
    isContractManager: boolean;
    canReview: boolean;            // canView('orders_visits_processing_review')
    canDisapprove: boolean;        // canView('orders_visits_processing_disapprove')
}

interface Rule {
    from: number[];
    to: number;
    /** Papel exigido (is_admin_super sempre passa) e condição extra. */
    allowed: (ctx: AssetReportFlowContext) => boolean;
}

// A ordem das chaves é a ordem do retorno de allowedActions.
const RULES: Record<AssetReportAction, Rule> = {
    report: { from: [DRAFT, REJECTED], to: REPORTED, allowed: () => true },
    revert_draft: {
        from: [REPORTED],
        to: DRAFT,
        allowed: (c) => (c.isAdminSuper || c.isTeamLeader) && c.visitProcessingId === DRAFT,
    },
    review: { from: [REPORTED, REVIEWED], to: REVIEWED, allowed: (c) => c.isAdminSuper || c.canReview },
    reject: { from: [REPORTED, REVIEWED], to: REJECTED, allowed: (c) => c.isAdminSuper || c.canDisapprove },
    approve: { from: [REPORTED, REVIEWED], to: APPROVED, allowed: (c) => c.isAdminSuper || c.isContractManager },
    reopen: { from: [APPROVED], to: REPORTED, allowed: (c) => c.isAdminSuper || c.isContractManager },
};

const ACTIONS = Object.keys(RULES) as AssetReportAction[];

export function nextProcessing(action: AssetReportAction): number {
    return RULES[action].to;
}

export function allowedActions(ctx: AssetReportFlowContext): AssetReportAction[] {
    // Visita arquivada/aprovada ou ativo arquivado recusam qualquer ação.
    if (ctx.isVisitFiled || ctx.isVisitApproved || ctx.isAssetFiled) return [];
    return ACTIONS.filter((a) => RULES[a].from.includes(ctx.processingId) && RULES[a].allowed(ctx));
}
