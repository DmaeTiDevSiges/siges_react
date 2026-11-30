import { allowedActions, nextProcessing, AssetReportFlowContext } from './assetReportFlow';

const base: AssetReportFlowContext = {
    processingId: 1,
    visitProcessingId: 1,
    isVisitFiled: false,
    isVisitApproved: false,
    isAssetFiled: false,
    isAdminSuper: false,
    isTeamLeader: false,
    isContractManager: false,
    canReview: false,
    canDisapprove: false,
};
const ctx = (p: Partial<AssetReportFlowContext>): AssetReportFlowContext => ({ ...base, ...p });

describe('allowedActions', () => {
    it('rascunho, admin -> só report', () => {
        expect(allowedActions(ctx({ processingId: 1, isAdminSuper: true }))).toEqual(['report']);
    });
    it('rejeitado, sem papéis -> report', () => {
        expect(allowedActions(ctx({ processingId: 4 }))).toEqual(['report']);
    });
    it('revisado, não-admin, sem papéis -> nada', () => {
        expect(allowedActions(ctx({ processingId: 3 }))).toEqual([]);
    });
    it('reportado, líder: reverter só com visita em rascunho', () => {
        expect(allowedActions(ctx({ processingId: 2, isTeamLeader: true, visitProcessingId: 1 }))).toContain('revert_draft');
        expect(allowedActions(ctx({ processingId: 2, isTeamLeader: true, visitProcessingId: 2 }))).not.toContain('revert_draft');
    });
    it('reportado, canReview e canDisapprove', () => {
        expect(allowedActions(ctx({ processingId: 2, canReview: true }))).toContain('review');
        expect(allowedActions(ctx({ processingId: 2, canDisapprove: true }))).toContain('reject');
        expect(allowedActions(ctx({ processingId: 2 }))).toEqual([]);
    });
    it('reportado, gestor -> aprovar sem exigir revisão', () => {
        expect(allowedActions(ctx({ processingId: 2, isContractManager: true }))).toContain('approve');
    });
    it('aprovado, gestor -> reabrir; visita aprovada bloqueia', () => {
        expect(allowedActions(ctx({ processingId: 5, isContractManager: true }))).toEqual(['reopen']);
        expect(allowedActions(ctx({ processingId: 5, isContractManager: true, isVisitApproved: true }))).toEqual([]);
    });
    it.each([1, 2, 3, 4, 5])('visita ou ativo arquivado -> nada (status %i)', (processingId) => {
        const all = { isAdminSuper: true, isTeamLeader: true, isContractManager: true, canReview: true, canDisapprove: true };
        expect(allowedActions(ctx({ processingId, ...all, isVisitFiled: true }))).toEqual([]);
        expect(allowedActions(ctx({ processingId, ...all, isAssetFiled: true }))).toEqual([]);
    });
    it('visita aprovada bloqueia todas as ações', () => {
        const all = { isAdminSuper: true, isTeamLeader: true, isContractManager: true, canReview: true, canDisapprove: true };
        expect(allowedActions(ctx({ processingId: 2, ...all, isVisitApproved: true }))).toEqual([]);
    });
    it('isAdminSuper em Reportado', () => {
        expect(allowedActions(ctx({ processingId: 2, isAdminSuper: true, visitProcessingId: 1 })))
            .toEqual(['revert_draft', 'review', 'reject', 'approve']);
        expect(allowedActions(ctx({ processingId: 2, isAdminSuper: true, visitProcessingId: 2 })))
            .toEqual(['review', 'reject', 'approve']);
    });
});

describe('nextProcessing', () => {
    it('mapeia cada ação para o status destino', () => {
        expect(nextProcessing('report')).toBe(2);
        expect(nextProcessing('revert_draft')).toBe(1);
        expect(nextProcessing('review')).toBe(3);
        expect(nextProcessing('reject')).toBe(4);
        expect(nextProcessing('approve')).toBe(5);
        expect(nextProcessing('reopen')).toBe(2);
    });
});
