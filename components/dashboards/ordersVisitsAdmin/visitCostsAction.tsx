import React from 'react';
import type { OrderVisit } from '../../../types';
import { RevertFinancialApprovalButton } from '../../ordersVisits/RevertFinancialApprovalButton';
import { SubmitCostsButton } from '../../ordersVisits/SubmitCostsButton';
import { FinancialDecisionMenu } from '../../ordersVisits/FinancialDecisionMenu';

export interface VisitCostsActionProps {
    /** Usuário pode estornar a aprovação financeira desta visita (gestor do contrato ou admin super). */
    canRevertFinancial?: boolean;
    /** Chamado depois de um estorno bem-sucedido (a tela recarrega a lista). */
    onFinancialReverted?: () => void;
    /** Usuário pode aprovar ou rejeitar os custos em análise desta visita (gestor do contrato ou admin super). */
    canDecideFinancial?: boolean;
    /** Chamado depois de aprovar ou rejeitar pelo menu do total (a tela recarrega a lista). */
    onFinancialDecided?: () => void;
    /** Usuário pode enviar os custos desta visita para análise (permissão de custos). */
    canSubmitCosts?: boolean;
    /** Chamado depois do envio para análise (a tela recarrega a lista). */
    onCostsSubmitted?: () => void;
    /** Usuário logado (registrado no envio, na aprovação ou na rejeição). */
    currentUserId?: string;
}

/** Ação do total da visita, conforme a situação dos custos e a permissão: estornar, decidir ou enviar. */
export const visitCostsAction = (visit: OrderVisit, {
    canRevertFinancial, onFinancialReverted, canDecideFinancial, onFinancialDecided, canSubmitCosts, onCostsSubmitted, currentUserId,
}: VisitCostsActionProps): React.ReactElement | undefined => {
    if (visit.isFiled) return undefined;
    if (canRevertFinancial && visit.ovCostsStatus === 'approved') {
        return <RevertFinancialApprovalButton visitId={visit.id} onReverted={() => onFinancialReverted?.()} />;
    }
    if (!currentUserId) return undefined;
    if (canDecideFinancial && visit.ovCostsStatus === 'waiting') {
        return <FinancialDecisionMenu visit={visit} userId={currentUserId} onDone={() => onFinancialDecided?.()} />;
    }
    if (canSubmitCosts && visit.ovProcessingId === 5 && (visit.ovCostsStatus ?? 'pending') === 'pending') {
        return <SubmitCostsButton visit={visit} userId={currentUserId} onSubmitted={() => onCostsSubmitted?.()} />;
    }
    return undefined;
};
